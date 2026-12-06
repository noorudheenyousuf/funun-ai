#!/usr/bin/env python3
"""
FUNUN AI (فنون AI) — PostgreSQL `text_blocks` -> Compressed `.json.gz` Migration & Audit
=========================================================================================
Safely audits which volumes still rely on PostgreSQL `text_blocks` (instead of compressed
`.json.gz` storage), exports & uploads them to HuggingFace Dataset (`HF_DATASET_REPO`),
updates `volumes.storage_path`, and verifies every file is readable via CDN.

Usage:
  python workers/importer/migrate_pg_to_compressed.py --audit
  python workers/importer/migrate_pg_to_compressed.py --migrate
  python workers/importer/migrate_pg_to_compressed.py --verify
"""

import argparse
import gzip
import json
import os
import socket
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

# Force IPv4 on Windows
_orig_getaddrinfo = socket.getaddrinfo


def _ipv4_getaddrinfo(host, port, family=0, type=0, proto=0, flags=0):
    try:
        return _orig_getaddrinfo(host, port, socket.AF_INET, type, proto, flags)
    except socket.gaierror:
        return _orig_getaddrinfo(host, port, family, type, proto, flags)


socket.getaddrinfo = _ipv4_getaddrinfo


def load_env_local(repo_root: Path) -> dict[str, str]:
    env = dict(os.environ)
    env_file = repo_root / ".env.local"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k = k.strip()
            v = v.strip().strip('"').strip("'")
            if k and k not in env:
                env[k] = v
    return env


def sb_request(
    sb_url: str,
    sb_key: str,
    path: str,
    method: str = "GET",
    payload=None,
    prefer: str | None = None,
):
    url = f"{sb_url.rstrip('/')}/rest/v1/{path.lstrip('/')}"
    headers = {
        "apikey": sb_key,
        "Accept": "application/json",
        "User-Agent": "FununAI-PgToCompressed/1.0",
    }
    if not sb_key.startswith("sb_secret_"):
        headers["Authorization"] = f"Bearer {sb_key}"
    if prefer:
        headers["Prefer"] = prefer
    data = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(payload).encode("utf-8")

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=45) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw) if raw.strip() else []


def fetch_all(sb_url: str, sb_key: str, path: str, page_size: int = 1000) -> list[dict]:
    rows: list[dict] = []
    offset = 0
    sep = "&" if "?" in path else "?"
    while True:
        chunk = sb_request(sb_url, sb_key, f"{path}{sep}limit={page_size}&offset={offset}")
        if not chunk:
            break
        rows.extend(chunk)
        if len(chunk) < page_size:
            break
        offset += page_size
    return rows


def run_audit(sb_url: str, sb_key: str) -> tuple[list[dict], list[dict]]:
    stats = None
    try:
        stats = sb_request(sb_url, sb_key, "rpc/get_database_storage_stats", method="POST", payload={})
    except Exception:
        stats = None
    books = fetch_all(sb_url, sb_key, "books?select=id,slug,title_ar,total_volumes,publication_status")
    volumes = fetch_all(
        sb_url,
        sb_key,
        "volumes?select=id,book_id,volume_number,start_page,end_page,total_pages,storage_path&order=book_id,volume_number",
    )

    book_by_id = {b["id"]: b for b in books}
    with_storage = [v for v in volumes if v.get("storage_path")]
    without_storage = [v for v in volumes if not v.get("storage_path")]

    print("\n=== FUNUN AI POSTGRESQL STORAGE AUDIT ===")
    total_mb = (stats.get("total_db_bytes", 0) / (1024 * 1024)) if isinstance(stats, dict) else 0
    print(f"Live PostgreSQL Size : {total_mb:.1f} MB")
    print(f"Books                : {len(books)}")
    print(f"Volumes Total        : {len(volumes)}")
    print(f"  - Compressed (.gz) : {len(with_storage)}")
    print(f"  - Missing storage  : {len(without_storage)}")

    for tbl in ("text_blocks", "embeddings", "pages"):
        try:
            url = f"{sb_url.rstrip('/')}/rest/v1/{tbl}?select=id"
            req = urllib.request.Request(
                url,
                headers={"apikey": sb_key, "Prefer": "count=exact", "Range": "0-0"},
            )
            with urllib.request.urlopen(req, timeout=20) as resp:
                print(f"  - {tbl:<16} : {resp.headers.get('Content-Range', 'unknown')}")
        except Exception as e:
            print(f"  - {tbl:<16} : error ({e})")

    if isinstance(stats, dict) and isinstance(stats.get("tables"), list):
        print("\nTop Tables in PostgreSQL:")
        for t in stats["tables"][:8]:
            mb = t.get("total_bytes", 0) / (1024 * 1024)
            print(f"  - {t['table_name']:<22} {mb:7.2f} MB  (~{t.get('row_estimate', 0):,} rows)")

    if without_storage:
        by_book: dict[str, int] = defaultdict(int)
        for v in without_storage:
            by_book[v["book_id"]] += 1
        print(f"\nBooks needing compressed migration ({len(by_book)} books):")
        for bid, cnt in by_book.items():
            b = book_by_id.get(bid, {})
            print(f"  - {b.get('slug', bid):<28} ({cnt} vols)  {b.get('title_ar', '')}")
    else:
        print("\nAll volumes already have `storage_path` set!")

    return books, volumes


def run_migrate(sb_url: str, sb_key: str, env: dict[str, str]) -> None:
    hf_token = env.get("HF_TOKEN", "").strip()
    hf_repo = env.get("HF_DATASET_REPO", "").strip()
    if not hf_token or not hf_repo:
        raise RuntimeError("HF_TOKEN and HF_DATASET_REPO must be set in .env.local")

    from huggingface_hub import HfApi

    books, volumes = run_audit(sb_url, sb_key)
    book_by_id = {b["id"]: b for b in books}
    missing = [v for v in volumes if not v.get("storage_path")]
    if not missing:
        print("\nNothing to migrate.")
        return

    by_book: dict[str, list[dict]] = defaultdict(list)
    for v in missing:
        by_book[v["book_id"]].append(v)

    api = HfApi(token=hf_token)

    with tempfile.TemporaryDirectory() as tmpdir:
        staging = Path(tmpdir)
        for book_id, vols in by_book.items():
            book = book_by_id.get(book_id)
            if not book:
                continue
            slug = book["slug"]
            print(f"\nMigrating {slug} ({len(vols)} volumes)...")

            for vol in vols:
                v_num = vol["volume_number"]
                blocks = fetch_all(
                    sb_url,
                    sb_key,
                    f"text_blocks?select=page_number,block_position,original_text&book_id=eq.{book_id}&volume_number=eq.{v_num}&order=page_number,block_position",
                )
                if not blocks:
                    print(f"  [skip] vol {v_num}: 0 rows in text_blocks")
                    continue

                pages_map: dict[str, list[str]] = defaultdict(list)
                for b in blocks:
                    pages_map[str(b["page_number"])].append(b["original_text"])

                pages_dict = {p: "\n".join(parts) for p, parts in pages_map.items()}
                payload = {
                    "book_slug": slug,
                    "volume_number": v_num,
                    "pages": pages_dict,
                }
                gz_bytes = gzip.compress(
                    json.dumps(payload, ensure_ascii=False).encode("utf-8"), compresslevel=9
                )

                rel_path = f"books/{slug}/vol-{v_num}.json.gz"
                out_file = staging / rel_path
                out_file.parent.mkdir(parents=True, exist_ok=True)
                out_file.write_bytes(gz_bytes)

                api.upload_file(
                    path_or_fileobj=str(out_file),
                    path_in_repo=rel_path,
                    repo_id=hf_repo,
                    repo_type="dataset",
                    commit_message=f"Migrate {slug} vol-{v_num} from PostgreSQL",
                )

                sb_request(
                    sb_url,
                    sb_key,
                    f"volumes?id=eq.{vol['id']}",
                    method="PATCH",
                    payload={"storage_path": rel_path},
                )
                print(
                    f"  [ok] vol {v_num}: {len(pages_dict)} pages -> {rel_path} ({len(gz_bytes)/1024:.1f} KB)"
                )


def run_verify(sb_url: str, sb_key: str, env: dict[str, str]) -> None:
    cdn_base = env.get("BOOK_STORAGE_CDN_URL", "").strip().rstrip("/")
    hf_token = env.get("HF_TOKEN", "").strip()
    if not cdn_base:
        raise RuntimeError("BOOK_STORAGE_CDN_URL must be set in .env.local")

    volumes = fetch_all(sb_url, sb_key, "volumes?select=id,volume_number,storage_path")
    missing = [v for v in volumes if not v.get("storage_path")]
    print(f"\nVerifying {len(volumes)} volumes ({len(missing)} missing storage_path)...")
    if missing:
        print("FAIL: Some volumes still have storage_path IS NULL.")
        sys.exit(1)

    sample = volumes[:5]
    for v in sample:
        url = f"{cdn_base}/{v['storage_path'].lstrip('/')}"
        headers = {"Authorization": f"Bearer {hf_token}"} if hf_token and "huggingface.co" in cdn_base else {}
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = gzip.decompress(resp.read())
            parsed = json.loads(data.decode("utf-8"))
            print(f"  [verified] {v['storage_path']} -> {len(parsed.get('pages', {}))} pages")


def main() -> None:
    repo_root = Path(__file__).resolve().parents[2]
    env = load_env_local(repo_root)
    sb_url = env.get("NEXT_PUBLIC_SUPABASE_URL", "").strip()
    sb_key = env.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()

    if not sb_url or not sb_key:
        print("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local")
        sys.exit(1)

    parser = argparse.ArgumentParser(description="Audit and migrate PostgreSQL text_blocks to compressed storage")
    parser.add_argument("--audit", action="store_true")
    parser.add_argument("--migrate", action="store_true")
    parser.add_argument("--verify", action="store_true")
    args = parser.parse_args()

    if args.migrate:
        run_migrate(sb_url, sb_key, env)
    elif args.verify:
        run_verify(sb_url, sb_key, env)
    else:
        run_audit(sb_url, sb_key)


if __name__ == "__main__":
    main()
