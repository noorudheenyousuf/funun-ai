#!/usr/bin/env python3
"""
Imports a Shamela book from turath.io, for books that are not downloaded in the local Shamela program.
The book ids are the same as Shamela's, so the slug is shamela-<id> as with add_book.py.

  python workers/importer/turath_import.py 23193            import (Hugging Face + Supabase)
  python workers/importer/turath_import.py 23193 --dry-run  download and build the files only

Nothing goes to Qdrant. To index later: python workers/importer/add_book.py 23193
Downloaded pages are cached in workers/importer/turath_cache/api-<id>/, so a stopped run goes on.
"""

import argparse
import gzip
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from bulk_shamela_to_hf import (
    load_env_local,
    sb_request,
    upload_staging_to_hf,
    upsert_author_and_link,
    upsert_book_metadata_only,
)

HERE = Path(__file__).resolve().parent
API = "https://api.turath.io"


# turath.io answers 429 when asked too fast: one request at a time, with a gap that grows after a 429.
gap = 0.4


def get_json(url: str) -> dict:
    global gap
    failures = limited = 0
    while True:
        time.sleep(gap)
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "book-importer/1.0"})
            with urllib.request.urlopen(req, timeout=60) as res:
                return json.loads(res.read().decode("utf-8"))
        except urllib.error.HTTPError as error:
            if error.code == 429 and limited < 20:
                limited += 1
                gap = min(gap * 1.5, 3.0)
                after = error.headers.get("Retry-After", "")
                wait = int(after) if after.isdigit() else min(60 * limited, 600)
                print(f"  turath.io asks to slow down - waiting {wait} s...")
                time.sleep(wait)
                continue
            failures += 1
            if failures >= 5:
                raise
        except Exception:
            failures += 1
            if failures >= 5:
                raise
        time.sleep(3 * failures)


def fetch_page(book_id: int, page: int, cache: Path) -> dict:
    file = cache / f"{page}.json"
    if file.exists():
        return json.loads(file.read_text(encoding="utf-8"))
    data = get_json(f"{API}/page?book_id={book_id}&pg={page}&ver=3")
    if "text" not in data:
        raise RuntimeError(f"turath.io has no text for page {page}")
    file.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    return data


def download(book_id: int):
    """(title, author, headings, pages): pages[i] is (volume label, text) of turath page i + 1."""
    book = get_json(f"{API}/book?id={book_id}&include=indexes&ver=3")
    if not book.get("meta") or not book.get("indexes", {}).get("page_map"):
        raise RuntimeError(f"turath.io has no book {book_id}")
    title = book["meta"]["name"]
    total = len(book["indexes"]["page_map"])
    cache = HERE / "turath_cache" / f"api-{book_id}"
    cache.mkdir(parents=True, exist_ok=True)
    print(f"[turath] {title}: {total} pages")

    pages, author = [], ""
    for number in range(1, total + 1):
        data = fetch_page(book_id, number, cache)
        meta = json.loads(data.get("meta") or "{}")
        author = author or str(meta.get("author_name") or "").strip()
        # Shamela's local text uses \r between lines; keep imported books alike.
        pages.append((str(meta.get("vol") or "1"), data["text"].replace("\n", "\r")))
        if len(pages) % 250 == 0 or len(pages) == total:
            print(f"  {len(pages)}/{total} pages")
    return title, author, book["indexes"].get("headings") or [], pages


def build_volumes(slug: str, pages: list, staging: Path) -> list[dict]:
    volumes: dict[str, dict[str, str]] = {}
    for number, (label, text) in enumerate(pages, start=1):
        if text.strip():
            volumes.setdefault(label, {})[str(number)] = text

    book_dir = staging / "books" / slug
    book_dir.mkdir(parents=True, exist_ok=True)
    out = []
    for index, (label, entries) in enumerate(volumes.items(), start=1):
        payload = {"book_slug": slug, "volume_number": index, "pages": entries}
        data = gzip.compress(json.dumps(payload, ensure_ascii=False).encode("utf-8"), compresslevel=9)
        (book_dir / f"vol-{index}.json.gz").write_bytes(data)
        numbers = [int(n) for n in entries]
        out.append(
            {
                "volume_number": index,
                "volume_label": label,
                "title_ar": f"الجزء {label}",
                "start_page": min(numbers),
                "end_page": max(numbers),
                "total_pages": len(entries),
                "storage_path": f"books/{slug}/vol-{index}.json.gz",
                "compressed_bytes": len(data),
            }
        )
    return out


def chapters(headings: list) -> list[dict]:
    """Same limit as the Shamela importer: a very long list keeps only its top level."""
    if len(headings) > 600:
        top = [h for h in headings if h.get("level") == 1]
        headings = top if len(top) >= 5 else [h for h in headings if h.get("level", 1) <= 2]
    return headings[:600]


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser(description="Import Shamela books from turath.io")
    ap.add_argument("ids", type=int, nargs="+", help="Shamela book ids")
    ap.add_argument("--category", default="gharib-maajim", help="category slug (default gharib-maajim)")
    ap.add_argument("--dry-run", action="store_true", help="build the files only, change nothing online")
    args = ap.parse_args()

    env = load_env_local(HERE.parents[1])
    sb_url, sb_key = env.get("NEXT_PUBLIC_SUPABASE_URL", ""), env.get("SUPABASE_SERVICE_ROLE_KEY", "")
    hf_repo, hf_token = env.get("HF_DATASET_REPO", ""), env.get("HF_TOKEN", "")
    category_id = None
    if not args.dry_run:
        if not (sb_url and sb_key and hf_repo and hf_token):
            sys.exit("ERROR: Supabase keys, HF_DATASET_REPO and HF_TOKEN are needed in .env.local")
        rows = sb_request(sb_url, sb_key, f"categories?select=id&slug=eq.{args.category}")
        if not rows:
            sys.exit(f"ERROR: no category '{args.category}'")
        category_id = rows[0]["id"]

    for book_id in args.ids:
        slug = f"shamela-{book_id}"
        if not args.dry_run:
            existing = sb_request(sb_url, sb_key, f"books?select=id,volumes(storage_path)&slug=eq.{slug}")
            if existing and any(v.get("storage_path") for v in existing[0].get("volumes") or []):
                print(f"{slug} is already in the library - skipped.")
                continue

        title, author, headings, pages = download(book_id)
        # One folder per book, so only this book is uploaded.
        staging = HERE / "turath_cache" / f"staging-{book_id}"
        volumes = build_volumes(slug, pages, staging)
        size = sum(v["compressed_bytes"] for v in volumes) / 1024
        print(f"[Files] {slug}: {len(volumes)} volume(s), {size:.0f} KB in {staging}")
        if args.dry_run:
            continue

        # Files first: the book must not show up in the library before its text is there.
        if not upload_staging_to_hf(staging, hf_repo, hf_token):
            sys.exit(1)
        book_uuid = upsert_book_metadata_only(sb_url, sb_key, book_id, title, category_id, "General", volumes)
        upsert_author_and_link(sb_url, sb_key, book_uuid, book_id, author, None, "General", {})
        edition = sb_request(sb_url, sb_key, f"book_editions?select=id&book_id=eq.{book_uuid}&limit=1")[0]["id"]
        if not sb_request(sb_url, sb_key, f"book_sections?select=id&edition_id=eq.{edition}&limit=1"):
            rows = [
                {
                    "book_id": book_uuid,
                    "edition_id": edition,
                    "title_ar": str(h["title"])[:300],
                    "title_en": "",
                    "section_level": 1 if h.get("level", 1) == 1 else 2,
                    "sort_order": order,
                    "start_page_number": int(h.get("page") or 1),
                }
                for order, h in enumerate(chapters(headings), start=1)
            ]
            for start in range(0, len(rows), 100):
                sb_request(sb_url, sb_key, "book_sections", method="POST", payload=rows[start : start + 100])
        print(f"[Done] {title} ({slug}) is in the library.")


if __name__ == "__main__":
    main()
