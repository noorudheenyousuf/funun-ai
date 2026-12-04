#!/usr/bin/env python3
"""
Funun AI (فنون AI) — Shamela 4/5 Lucene 10.4 Text & TOC Extractor
=================================================================
Reads verbatim Arabic page text (with full Harakat preserved) and chapter
titles directly from Shamela's Lucene 10.4 stores (store/page & store/title)
using Shamela's own bundled OpenJDK 25 JVM + Lucene jars via JPype1.

Uploads text_blocks and book_sections to Supabase PostgreSQL (where database
triggers automatically compute normalized_text, search_vector, and SHA-256
integrity hashes without ever altering original_text).

Usage:
  python -u workers/importer/lucene_text_importer.py --book-id 9059
"""

from __future__ import annotations

import argparse
import glob
import html
import os
import re
import sqlite3
import sys
from pathlib import Path
from typing import Any, Dict, List, Tuple

import jpype

# Reuse fast IPv4 + sb_secret REST client and env loader from shamela_importer
sys.path.insert(0, str(Path(__file__).resolve().parent))
from shamela_importer import SupabaseRestClient, load_env_file  # noqa: E402

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")


TAG_RE = re.compile(r"<[^>]+>")
FOOTNOTE_SPLIT_RE = re.compile(r"\n\s*_{4,}\s*\n")


def clean_shamela_markup(raw: str) -> str:
    """Removes Shamela HTML markup tags while strictly preserving all Arabic text & Harakat."""
    if not raw:
        return ""
    text = raw.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"<br\s*/?>", "\n", text, flags=re.IGNORECASE)
    text = re.sub(r"</p\s*>", "\n", text, flags=re.IGNORECASE)
    text = TAG_RE.sub("", text)
    text = html.unescape(text)
    # Collapse excessive blank lines only; never touch Arabic letters or Harakat
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    return text


def split_page_into_blocks(page_text: str) -> List[Tuple[str, str]]:
    """Splits a page into (block_type, original_text) tuples without losing any characters."""
    cleaned = clean_shamela_markup(page_text)
    if not cleaned:
        return []

    parts = FOOTNOTE_SPLIT_RE.split(cleaned, maxsplit=1)
    body = parts[0].strip()
    footnote = parts[1].strip() if len(parts) > 1 else ""

    blocks: List[Tuple[str, str]] = []
    if body:
        blocks.append(("body", body))
    if footnote:
        blocks.append(("footnote", footnote))
    return blocks


def find_jvm_and_jars(shamela_root: Path) -> Tuple[str, List[str]]:
    candidates = [
        shamela_root / "app" / "win" / "64" / "jre" / "3" / "bin" / "server" / "jvm.dll",
        shamela_root / "app" / "win" / "64" / "jre" / "2" / "bin" / "server" / "jvm.dll",
    ]
    jvm_path = next((str(p) for p in candidates if p.exists()), None)
    if not jvm_path:
        raise FileNotFoundError(f"Could not locate bundled 64-bit jvm.dll under {shamela_root}\\app")

    jars = glob.glob(str(shamela_root / "app" / "lucene" / "2" / "*.jar"))
    if not jars:
        raise FileNotFoundError(f"Could not locate Lucene jars under {shamela_root}\\app\\lucene\\2")
    return jvm_path, jars


def extract_lucene_docs(shamela_root: Path, book_id: int) -> Tuple[Dict[int, str], Dict[int, str]]:
    """Returns (pages_by_external_id, titles_by_external_id) for the given book_id."""
    jvm_path, jars = find_jvm_and_jars(shamela_root)
    if not jpype.isJVMStarted():
        jpype.startJVM(jvm_path, classpath=jars, convertStrings=True)

    Paths = jpype.JClass("java.nio.file.Paths")
    FSDirectory = jpype.JClass("org.apache.lucene.store.FSDirectory")
    DirectoryReader = jpype.JClass("org.apache.lucene.index.DirectoryReader")

    prefix = f"{book_id}-"
    page_texts: Dict[int, str] = {}
    title_texts: Dict[int, str] = {}

    for store_name, target_map in [("page", page_texts), ("title", title_texts)]:
        store_dir = shamela_root / "database" / "store" / store_name
        d = FSDirectory.open(Paths.get(str(store_dir)))
        reader = DirectoryReader.open(d)
        stored = reader.storedFields()
        max_doc = reader.maxDoc()
        for doc_id in range(max_doc):
            doc = stored.document(doc_id)
            doc_key = doc.get("id")
            if doc_key and doc_key.startswith(prefix):
                try:
                    item_id = int(doc_key[len(prefix) :])
                except ValueError:
                    continue
                body = doc.get("body") or ""
                target_map[item_id] = body
        reader.close()
        d.close()

    return page_texts, title_texts


def fetch_all_pages(sb: SupabaseRestClient, edition_id: str) -> Dict[int, Dict[str, Any]]:
    """Fetches all page rows for an edition paginated by 1000."""
    pages_map: Dict[int, Dict[str, Any]] = {}
    offset = 0
    page_size = 1000
    while True:
        rows = sb.select(
            "pages",
            f"edition_id=eq.{edition_id}&select=id,volume_id,volume_number,page_number,external_page_id&order=page_number.asc&limit={page_size}&offset={offset}",
        )
        if not rows:
            break
        for r in rows:
            ext_id = r.get("external_page_id") or r.get("page_number")
            pages_map[int(ext_id)] = r
        if len(rows) < page_size:
            break
        offset += page_size
    return pages_map


def fetch_existing_text_page_ids(sb: SupabaseRestClient, edition_id: str) -> set[str]:
    """Returns page_ids that already have text_blocks so the script is safely resumable."""
    done: set[str] = set()
    offset = 0
    page_size = 1000
    while True:
        rows = sb.select(
            "text_blocks",
            f"edition_id=eq.{edition_id}&select=page_id&limit={page_size}&offset={offset}",
        )
        if not rows:
            break
        for r in rows:
            done.add(r["page_id"])
        if len(rows) < page_size:
            break
        offset += page_size
    return done


def read_title_structure(shamela_root: Path, book_id: int) -> List[Dict[str, Any]]:
    matches = list((shamela_root / "database" / "book").rglob(f"{book_id}.db"))
    if not matches:
        return []
    conn = sqlite3.connect(str(matches[0]))
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()
    cur.execute("SELECT id, page, parent FROM title ORDER BY id ASC")
    rows = [dict(r) for r in cur.fetchall()]
    conn.close()
    return rows


def main() -> None:
    repo_root = Path(__file__).resolve().parents[2]
    load_env_file(repo_root / ".env.local")

    parser = argparse.ArgumentParser(description="Extract Shamela Lucene text & TOC into Supabase")
    parser.add_argument("--book-id", type=int, required=True, help="Shamela book_id (e.g. 9059)")
    parser.add_argument(
        "--shamela-root",
        default=os.environ.get("SHAMELA_ROOT", r"D:\shamela5"),
        help="Path to Shamela directory (default: D:\\shamela5)",
    )
    args = parser.parse_args()

    sb_url = os.environ.get("NEXT_PUBLIC_SUPABASE_URL", "")
    sb_secret = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not sb_url or not sb_secret:
        raise RuntimeError("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local")

    shamela_root = Path(args.shamela_root)
    sb = SupabaseRestClient(sb_url, sb_secret)

    # 1. Resolve book & default edition in Supabase
    books = sb.select(
        "books",
        f"original_source=eq.shamela&external_source_id=eq.{args.book_id}&select=id,slug,title_ar",
    )
    if not books:
        raise RuntimeError(f"Book {args.book_id} not found in Supabase. Run shamela_importer.py import first.")
    book = books[0]
    book_uuid = book["id"]

    editions = sb.select("book_editions", f"book_id=eq.{book_uuid}&select=id&limit=1")
    if not editions:
        raise RuntimeError(f"No edition found for book {args.book_id}.")
    edition_id = editions[0]["id"]

    print(f"Book: {book['title_ar']} ({book['slug']})", flush=True)

    # 2. Extract verbatim Arabic pages & titles from Lucene 10.4
    print("Extracting verbatim Arabic text & TOC from Shamela Lucene stores...", flush=True)
    page_texts, title_texts = extract_lucene_docs(shamela_root, args.book_id)
    print(f"  Lucene extracted: {len(page_texts)} pages, {len(title_texts)} chapter titles.", flush=True)

    # 3. Fetch existing page rows & already-uploaded text_blocks
    pages_map = fetch_all_pages(sb, edition_id)
    already_done = fetch_existing_text_page_ids(sb, edition_id)
    print(f"  Supabase pages: {len(pages_map)} | Already have text_blocks: {len(already_done)}", flush=True)

    # 4. Upload text_blocks in batches of 75 (avoids PostgREST 8s statement timeout on long pages)
    batch: List[Dict[str, Any]] = []
    uploaded_pages = 0
    uploaded_blocks = 0
    batch_limit = 75

    for ext_page_id in sorted(page_texts.keys()):
        p_row = pages_map.get(ext_page_id)
        if not p_row or p_row["id"] in already_done:
            continue
        blocks = split_page_into_blocks(page_texts[ext_page_id])
        if not blocks:
            continue
        for pos, (btype, orig_text) in enumerate(blocks, start=1):
            batch.append(
                {
                    "book_id": book_uuid,
                    "edition_id": edition_id,
                    "volume_id": p_row["volume_id"],
                    "page_id": p_row["id"],
                    "volume_number": p_row["volume_number"],
                    "page_number": p_row["page_number"],
                    "block_position": pos,
                    "original_text": orig_text,
                    "block_type": btype,
                    "processing_status": "verified",
                }
            )
        uploaded_pages += 1

        if len(batch) >= batch_limit:
            sb.insert("text_blocks", batch)
            uploaded_blocks += len(batch)
            batch.clear()
            print(f"  Uploaded {uploaded_pages} pages ({uploaded_blocks} text_blocks)...", flush=True)

    if batch:
        sb.insert("text_blocks", batch)
        uploaded_blocks += len(batch)
        batch.clear()

    print(f"  DONE text_blocks: {uploaded_pages} new pages ({uploaded_blocks} blocks).", flush=True)

    # 5. Upload Table of Contents (book_sections)
    existing_sections = sb.select("book_sections", f"edition_id=eq.{edition_id}&select=id&limit=1")
    if existing_sections:
        print("  book_sections already populated for this edition; skipping.", flush=True)
    else:
        title_rows = read_title_structure(shamela_root, args.book_id)
        sections_payload: List[Dict[str, Any]] = []
        for idx, tr in enumerate(title_rows, start=1):
            tid = int(tr["id"])
            title_ar = clean_shamela_markup(title_texts.get(tid, f"قسم {tid}"))
            page_ref = int(tr["page"]) if tr.get("page") else 1
            p_row = pages_map.get(page_ref)
            sections_payload.append(
                {
                    "book_id": book_uuid,
                    "edition_id": edition_id,
                    "volume_id": p_row["volume_id"] if p_row else None,
                    "title_ar": title_ar,
                    "section_level": 1 if int(tr.get("parent") or 0) == 0 else 2,
                    "sort_order": idx,
                    "start_page_number": p_row["page_number"] if p_row else page_ref,
                    "external_section_id": tid,
                    "start_page_id": p_row["id"] if p_row else None,
                }
            )

        for i in range(0, len(sections_payload), 200):
            sb.insert("book_sections", sections_payload[i : i + 200])
        print(f"  DONE book_sections: {len(sections_payload)} chapter headings uploaded.", flush=True)

    print(f"SUCCESS: Book [{args.book_id}] is now fully readable and searchable!", flush=True)


if __name__ == "__main__":
    main()
