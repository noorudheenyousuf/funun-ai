#!/usr/bin/env python3
"""
FUNUN AI (فنون AI) — Bulk Shamela 5 -> HuggingFace Free Storage Uploader
Hosts up to 20,000+ classical Arabic books at ₹0 cost:
  - Supabase PostgreSQL stores ONLY lightweight metadata (books + editions + volumes: ~1 KB/book!)
  - HuggingFace Dataset stores gzip-compressed (.json.gz) volume files (80%+ smaller, 100+ GB Free CDN)
  - Zero rows added to Supabase `pages` or `text_blocks`!

Usage:
  python workers/importer/bulk_shamela_to_hf.py --limit 20 --resume
  python workers/importer/bulk_shamela_to_hf.py --book-ids 100 200 300 --resume
  python workers/importer/bulk_shamela_to_hf.py --all --resume
"""

import argparse
import gzip
import json
import os
import socket
import sqlite3
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

# Force IPv4 on Windows to prevent 45s IPv6 DNS stalls
_orig_getaddrinfo = socket.getaddrinfo


def _ipv4_getaddrinfo(host, port, family=0, type=0, proto=0, flags=0):
    try:
        return _orig_getaddrinfo(host, port, socket.AF_INET, type, proto, flags)
    except socket.gaierror:
        return _orig_getaddrinfo(host, port, family, type, proto, flags)


socket.getaddrinfo = _ipv4_getaddrinfo


def load_env_local(repo_root: Path) -> dict:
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


def sb_request(sb_url: str, sb_key: str, path: str, method: str = "GET", payload=None, prefer: str = None):
    url = f"{sb_url.rstrip('/')}/rest/v1/{path.lstrip('/')}"
    headers = {
        "apikey": sb_key,
        "Accept": "application/json",
        "User-Agent": "FununAI-HFBulkUploader/1.0",
    }
    if not sb_key.startswith("sb_secret_"):
        headers["Authorization"] = f"Bearer {sb_key}"
    if prefer:
        headers["Prefer"] = prefer
    data = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(payload).encode("utf-8")

    last_err = None
    for attempt in range(1, 6):
        try:
            req = urllib.request.Request(url, data=data, headers=headers, method=method)
            with urllib.request.urlopen(req, timeout=45) as resp:
                raw = resp.read().decode("utf-8")
                return json.loads(raw) if raw.strip() else []
        except Exception as e:
            last_err = e
            time.sleep(2 * attempt)
    raise last_err


def find_shamela_book_db(shamela_root: Path, book_id: int) -> Path | None:
    bucket = str(book_id % 1000).zfill(3)
    candidates = [
        shamela_root / "database" / "book" / bucket / f"{book_id}.db",
        shamela_root / "database" / "book" / str(book_id % 1000) / f"{book_id}.db",
    ]
    for c in candidates:
        if c.exists():
            return c
    matches = list((shamela_root / "database" / "book").glob(f"*/{book_id}.db"))
    return matches[0] if matches else None


def start_lucene_reader(shamela_root: Path):
    import jpype

    jre_root = shamela_root / "app" / "win" / "64" / "jre"
    jvm_candidates = sorted(jre_root.glob("*/bin/server/jvm.dll"), reverse=True)
    if not jvm_candidates:
        raise RuntimeError(f"Could not find bundled jvm.dll under {jre_root}")

    lucene_root = shamela_root / "app" / "lucene"
    lucene_dirs = sorted(
        [d for d in lucene_root.iterdir() if d.is_dir() and list(d.glob("*.jar"))],
        key=lambda p: p.name,
        reverse=True,
    )
    if not lucene_dirs:
        raise RuntimeError(f"No Lucene jars found under {lucene_root}")

    jars = [str(j) for j in lucene_dirs[0].glob("*.jar")]
    if not jpype.isJVMStarted():
        jpype.startJVM(str(jvm_candidates[0]), classpath=jars)

    Paths = jpype.JClass("java.nio.file.Paths")
    FSDirectory = jpype.JClass("org.apache.lucene.store.FSDirectory")
    DirectoryReader = jpype.JClass("org.apache.lucene.index.DirectoryReader")
    IndexSearcher = jpype.JClass("org.apache.lucene.search.IndexSearcher")
    Term = jpype.JClass("org.apache.lucene.index.Term")
    TermQuery = jpype.JClass("org.apache.lucene.search.TermQuery")

    page_store = shamela_root / "database" / "store" / "page"
    directory = FSDirectory.open(Paths.get(str(page_store)))
    reader = DirectoryReader.open(directory)
    searcher = IndexSearcher(reader)

    def fetch_page_body(book_id: int, page_id: int) -> str:
        q = TermQuery(Term("id", f"{book_id}-{page_id}"))
        top = searcher.search(q, 1)
        if top.scoreDocs and len(top.scoreDocs) > 0:
            doc = searcher.storedFields().document(top.scoreDocs[0].doc)
            val = doc.get("body")
            return str(val) if val else ""
        return ""

    return fetch_page_body


def extract_book_volumes_to_gzip(
    shamela_root: Path,
    book_id: int,
    slug: str,
    fetch_page_body,
    staging_dir: Path,
) -> list[dict]:
    db_path = find_shamela_book_db(shamela_root, book_id)
    if not db_path:
        return []

    conn = sqlite3.connect(str(db_path))
    cur = conn.cursor()
    rows = cur.execute("SELECT id, part, page FROM page ORDER BY id ASC").fetchall()
    conn.close()
    if not rows:
        return []

    # Group pages by volume (part)
    vol_order: list[str] = []
    vol_pages: dict[str, list[tuple[int, int, str]]] = {}
    seq_page = 0
    for pid, part_raw, printed_page in rows:
        seq_page += 1
        part_label = str(part_raw or "1").strip() or "1"
        if part_label not in vol_pages:
            vol_order.append(part_label)
            vol_pages[part_label] = []
        body = fetch_page_body(book_id, pid)
        if body:
            vol_pages[part_label].append((seq_page, int(printed_page or seq_page), body))

    book_dir = staging_dir / "books" / slug
    book_dir.mkdir(parents=True, exist_ok=True)

    volume_meta = []
    for v_idx, part_label in enumerate(vol_order, start=1):
        entries = vol_pages[part_label]
        if not entries:
            continue
        start_p = entries[0][0]
        end_p = entries[-1][0]
        pages_dict = {str(p_num): text for (p_num, _printed, text) in entries}

        payload = {
            "book_slug": slug,
            "volume_number": v_idx,
            "pages": pages_dict,
        }
        gz_bytes = gzip.compress(
            json.dumps(payload, ensure_ascii=False).encode("utf-8"), compresslevel=9
        )
        rel_path = f"books/{slug}/vol-{v_idx}.json.gz"
        out_file = staging_dir / rel_path
        out_file.write_bytes(gz_bytes)

        volume_meta.append(
            {
                "volume_number": v_idx,
                "volume_label": part_label,
                "title_ar": f"الجزء {part_label}",
                "start_page": start_p,
                "end_page": end_p,
                "total_pages": len(entries),
                "storage_path": rel_path,
                "compressed_bytes": len(gz_bytes),
            }
        )

    return volume_meta


def upsert_book_metadata_only(
    sb_url: str,
    sb_key: str,
    book_id: int,
    title_ar: str,
    category_id: str | None,
    volumes_meta: list[dict],
):
    slug = f"shamela-{book_id}"
    total_vols = len(volumes_meta)
    total_pages = sum(v["total_pages"] for v in volumes_meta)

    existing = sb_request(sb_url, sb_key, f"books?select=id&slug=eq.{slug}")
    if existing:
        book_uuid = existing[0]["id"]
        sb_request(
            sb_url,
            sb_key,
            f"books?id=eq.{book_uuid}",
            method="PATCH",
            payload={
                "total_volumes": total_vols,
                "publication_status": "published",
            },
        )
    else:
        created = sb_request(
            sb_url,
            sb_key,
            "books",
            method="POST",
            prefer="return=representation",
            payload={
                "slug": slug,
                "title_ar": title_ar,
                "title_en": title_ar,
                "category_id": category_id,
                "language": "ar",
                "original_source": "shamela",
                "external_source_id": str(book_id),
                "copyright_status": "open_waqf",
                "publication_status": "published",
                "total_volumes": total_vols,
            },
        )
        book_uuid = created[0]["id"]

    # Upsert default edition
    editions = sb_request(sb_url, sb_key, f"book_editions?select=id&book_id=eq.{book_uuid}&limit=1")
    if editions:
        edition_uuid = editions[0]["id"]
    else:
        ed = sb_request(
            sb_url,
            sb_key,
            "book_editions",
            method="POST",
            prefer="return=representation",
            payload={
                "book_id": book_uuid,
                "edition_name_ar": "نسخة الشاملة",
                "is_default": True,
                "total_volumes": total_vols,
            },
        )
        edition_uuid = ed[0]["id"]

    # Upsert volumes with storage_path pointing to HuggingFace .json.gz
    for v in volumes_meta:
        sb_request(
            sb_url,
            sb_key,
            "volumes?on_conflict=edition_id,volume_number",
            method="POST",
            prefer="resolution=merge-duplicates",
            payload={
                "book_id": book_uuid,
                "edition_id": edition_uuid,
                "volume_number": v["volume_number"],
                "volume_label": v["volume_label"],
                "title_ar": v["title_ar"],
                "start_page": v["start_page"],
                "end_page": v["end_page"],
                "total_pages": v["total_pages"],
                "storage_path": v["storage_path"],
                "compressed_bytes": v["compressed_bytes"],
            },
        )


def upload_staging_to_hf(staging_dir: Path, repo_id: str, hf_token: str):
    try:
        from huggingface_hub import HfApi
    except ImportError:
        print(
            "\n[Note] 'huggingface_hub' is not installed yet.\n"
            "Install it once with:  pip install huggingface_hub\n"
            f"Or upload manually:    hf upload {repo_id} {staging_dir} . --repo-type dataset"
        )
        return False

    api = HfApi(token=hf_token)
    print(f"[HuggingFace] Uploading compressed books folder to dataset '{repo_id}'...")
    api.upload_folder(
        folder_path=str(staging_dir),
        repo_id=repo_id,
        repo_type="dataset",
        commit_message="Upload compressed Funun AI library books (.json.gz)",
    )
    print("[HuggingFace] Upload complete!")
    return True


def main():
    parser = argparse.ArgumentParser(description="Bulk Shamela 5 -> HuggingFace Free Storage Uploader")
    parser.add_argument("--book-ids", type=int, nargs="*", default=None, help="Specific Shamela book IDs")
    parser.add_argument("--limit", type=int, default=20, help="Number of books to process in this batch (default 20)")
    parser.add_argument("--all", action="store_true", help="Process all Shamela books")
    parser.add_argument("--resume", action="store_true", help="Skip already-uploaded books")
    parser.add_argument("--stage-only", action="store_true", help="Compress & update DB without HF upload")
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parents[2]
    env = load_env_local(repo_root)

    shamela_root = Path(env.get("SHAMELA_ROOT", r"D:\shamela5"))
    sb_url = env.get("NEXT_PUBLIC_SUPABASE_URL", "").strip()
    sb_key = env.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    hf_repo = env.get("HF_DATASET_REPO", "").strip()
    hf_token = env.get("HF_TOKEN", "").strip()

    if not sb_url or not sb_key:
        print("ERROR: NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required in .env.local")
        sys.exit(1)

    master_db = shamela_root / "database" / "master.db"
    if not master_db.exists():
        print(f"ERROR: Shamela master.db not found at {master_db}")
        sys.exit(1)

    # Fetch default fallback category_id from Supabase
    cats = sb_request(sb_url, sb_key, "categories?select=id&limit=1")
    default_cat_id = cats[0]["id"] if cats else None

    conn = sqlite3.connect(str(master_db))
    cur = conn.cursor()
    if args.book_ids:
        placeholders = ",".join("?" for _ in args.book_ids)
        rows = cur.execute(
            f"SELECT book_id, book_name FROM book WHERE book_id IN ({placeholders})",
            args.book_ids,
        ).fetchall()
    else:
        # Automatically discover all books actually downloaded on disk in database/book/*/*.db
        local_dbs = sorted((shamela_root / "database" / "book").glob("*/*.db"))
        local_ids = []
        for p in local_dbs:
            if p.stem.isdigit():
                local_ids.append(int(p.stem))
        if not args.all:
            local_ids = local_ids[: int(args.limit)]

        if not local_ids:
            rows = []
        else:
            name_map = {}
            for chunk_start in range(0, len(local_ids), 500):
                chunk = local_ids[chunk_start : chunk_start + 500]
                placeholders = ",".join("?" for _ in chunk)
                for bid, bname in cur.execute(
                    f"SELECT book_id, book_name FROM book WHERE book_id IN ({placeholders})",
                    chunk,
                ).fetchall():
                    name_map[int(bid)] = bname
            rows = [(bid, name_map.get(bid, f"shamela-{bid}")) for bid in local_ids]
    conn.close()

    checkpoint_path = repo_root / "workers" / "importer" / ".hf_uploaded_books.json"
    done_ids: set[int] = set()
    if args.resume and checkpoint_path.exists():
        try:
            done_ids = set(json.loads(checkpoint_path.read_text(encoding="utf-8")))
        except Exception:
            done_ids = set()

    staging_dir = repo_root / "workers" / "importer" / "hf_staging"
    staging_dir.mkdir(parents=True, exist_ok=True)

    fetch_page_body = start_lucene_reader(shamela_root)
    processed = 0

    for bid, title_ar in rows:
        if bid in done_ids:
            continue
        slug = f"shamela-{bid}"
        vols = extract_book_volumes_to_gzip(shamela_root, bid, slug, fetch_page_body, staging_dir)
        if not vols:
            continue

        upsert_book_metadata_only(sb_url, sb_key, bid, str(title_ar or slug), default_cat_id, vols)
        done_ids.add(bid)
        processed += 1
        total_kb = sum(v["compressed_bytes"] for v in vols) / 1024.0
        print(f"  [{processed}] {slug} ({len(vols)} vols, {total_kb:.1f} KB gzip) — ready!")

        if processed % 25 == 0:
            checkpoint_path.write_text(json.dumps(sorted(done_ids)), encoding="utf-8")

    checkpoint_path.write_text(json.dumps(sorted(done_ids)), encoding="utf-8")
    print(f"\nStaged {processed} books cleanly in {staging_dir}")

    if not args.stage_only and hf_repo and hf_token:
        upload_staging_to_hf(staging_dir, hf_repo, hf_token)
    elif not args.stage_only:
        print(
            "\nAdd HF_DATASET_REPO (e.g. your-username/funun-library) and HF_TOKEN to .env.local "
            "to upload automatically to HuggingFace!"
        )


if __name__ == "__main__":
    main()
