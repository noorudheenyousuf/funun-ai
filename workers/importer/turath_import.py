#!/usr/bin/env python3
"""
Imports a Shamela book from turath.io, for books that are not downloaded in the local Shamela program.
The book ids are the same as Shamela's, so the slug is shamela-<id> as with add_book.py.

  python workers/importer/turath_import.py 23193            import (Hugging Face + Supabase)
  python workers/importer/turath_import.py 23193 --dry-run  download and build the files only

Each book goes to the category and madhhab turath.io lists it under (--category overrides).
Nothing goes to Qdrant. To index later: python workers/importer/add_book.py 23193
The whole book is one file on files.turath.io, so a book costs only three requests (asking page
by page gets blocked with 429). Downloads are cached in workers/importer/turath_cache/.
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
from category_map import map_shamela_category

HERE = Path(__file__).resolve().parent
API = "https://api.turath.io"
FILES = "https://files.turath.io/books-v3"


def get_json(url: str) -> dict:
    for attempt in range(1, 7):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "book-importer/1.0"})
            with urllib.request.urlopen(req, timeout=300) as res:
                return json.loads(res.read().decode("utf-8"))
        except Exception as error:
            if attempt == 6:
                raise
            # 429 = asked too often; wait minutes, not seconds.
            limited = isinstance(error, urllib.error.HTTPError) and error.code == 429
            wait = (120 if limited else 5) * attempt
            print(f"  turath.io did not answer ({error}) - trying again in {wait} s...")
            time.sleep(wait)
    return {}


def download(book_id: int):
    """(title, author, headings, pages): pages[i] is (volume label, text) of turath page i + 1."""
    book = get_json(f"{API}/book?id={book_id}&include=indexes&ver=3")
    if not book.get("meta") or not book.get("indexes", {}).get("page_map"):
        raise RuntimeError(f"turath.io has no book {book_id}")
    title = book["meta"]["name"]
    total = len(book["indexes"]["page_map"])
    first = get_json(f"{API}/page?book_id={book_id}&pg=1&ver=3")
    author = str(json.loads(first.get("meta") or "{}").get("author_name") or "").strip()

    cache = HERE / "turath_cache" / f"book-{book_id}.json"
    cache.parent.mkdir(parents=True, exist_ok=True)
    if cache.exists():
        data = json.loads(cache.read_text(encoding="utf-8"))
    else:
        print(f"[turath] {title}: downloading {total} pages in one file...")
        data = get_json(f"{FILES}/{book_id}.json")
        cache.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    if len(data.get("pages") or []) != total:
        cache.unlink()
        raise RuntimeError(f"the file of book {book_id} does not have {total} pages")

    # Shamela's local text uses \r between lines; keep imported books alike.
    pages = [(str(p.get("vol") or "1"), str(p.get("text") or "").replace("\n", "\r")) for p in data["pages"]]
    print(f"[turath] {title}: {total} pages")
    return title, author, book["indexes"].get("headings") or [], pages


def category_of(catalog: dict, book_id: int) -> tuple[str, str]:
    """(category slug, madhhab) from turath.io's book list, whose category names are Shamela's."""
    book = catalog["books"].get(str(book_id)) or {}
    name = (catalog["cats"].get(str(book.get("cat_id"))) or {}).get("name")
    return map_shamela_category(name)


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
    ap.add_argument("--category", help="category slug for all the ids (default: turath.io's own)")
    ap.add_argument("--dry-run", action="store_true", help="build the files only, change nothing online")
    args = ap.parse_args()

    env = load_env_local(HERE.parents[1])
    sb_url, sb_key = env.get("NEXT_PUBLIC_SUPABASE_URL", ""), env.get("SUPABASE_SERVICE_ROLE_KEY", "")
    hf_repo, hf_token = env.get("HF_DATASET_REPO", ""), env.get("HF_TOKEN", "")
    category_ids = {}
    if not args.dry_run:
        if not (sb_url and sb_key and hf_repo and hf_token):
            sys.exit("ERROR: Supabase keys, HF_DATASET_REPO and HF_TOKEN are needed in .env.local")
        category_ids = {c["slug"]: c["id"] for c in sb_request(sb_url, sb_key, "categories?select=id,slug")}
        if args.category and args.category not in category_ids:
            sys.exit(f"ERROR: no category '{args.category}'")
    catalog = get_json("https://files.turath.io/data-v3.json")

    def import_book(book_id: int):
        slug = f"shamela-{book_id}"
        if not args.dry_run:
            existing = sb_request(sb_url, sb_key, f"books?select=id,volumes(storage_path)&slug=eq.{slug}")
            if existing and any(v.get("storage_path") for v in existing[0].get("volumes") or []):
                print(f"{slug} is already in the library - skipped.")
                return

        title, author, headings, pages = download(book_id)
        # One folder per book, so only this book is uploaded.
        staging = HERE / "turath_cache" / f"staging-{book_id}"
        volumes = build_volumes(slug, pages, staging)
        size = sum(v["compressed_bytes"] for v in volumes) / 1024
        print(f"[Files] {slug}: {len(volumes)} volume(s), {size:.0f} KB in {staging}")
        category, madhhab = category_of(catalog, book_id)
        category = args.category or category
        print(f"[Category] {category} ({madhhab})")
        if args.dry_run:
            return

        # Files first: the book must not show up in the library before its text is there.
        if not upload_staging_to_hf(staging, hf_repo, hf_token):
            raise RuntimeError("Hugging Face upload is not available")
        category_id = category_ids.get(category) or category_ids.get("needs-review")
        book_uuid = upsert_book_metadata_only(sb_url, sb_key, book_id, title, category_id, madhhab, volumes)
        upsert_author_and_link(sb_url, sb_key, book_uuid, book_id, author, None, madhhab, {})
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

    failed = []
    for book_id in args.ids:
        try:
            import_book(book_id)
        except Exception as error:
            failed.append(book_id)
            print(f"[FAILED] {book_id}: {error}")
    if failed:
        sys.exit("Not imported - run again with: " + " ".join(map(str, failed)))
    print(f"All {len(args.ids)} books are done.")


if __name__ == "__main__":
    main()
