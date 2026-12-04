#!/usr/bin/env python3
"""
Funun AI (فنون AI) — Shamela 4/5 Lucene 10.4 Text & TOC Importer
================================================================
Extracts verbatim Arabic text (preserving full Harakat / diacritics) from
Shamela's Lucene `store/page` and chapter titles from `store/title` using
Shamela's own bundled OpenJDK JVM + Lucene jars via jpype1, then uploads
`text_blocks` and `book_sections` to Supabase PostgreSQL.

Usage:
  python -u workers/importer/lucene_text_importer.py --book-id 9059
"""

from __future__ import annotations

import argparse
import glob
import json
import os
import re
import socket
import sqlite3
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import jpype

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

# Prefer IPv4 to avoid Windows IPv6 DNS fallback delays against Supabase
_orig_getaddrinfo = socket.getaddrinfo


def _ipv4_first(host, port, family=0, type=0, proto=0, flags=0):
    res = _orig_getaddrinfo(host, port, family, type, proto, flags)
    ipv4 = [r for r in res if r[0] == socket.AF_INET]
    return ipv4 if ipv4 else res


socket.getaddrinfo = _ipv4_first

FOOTNOTE_SPLIT_RE = re.compile(r"\r?\n\s*_{4,}\s*\r?\n")


def load_env_file(env_path: Path) -> None:
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k = k.strip()
        v = v.strip().strip('"').strip("'")
        if k and k not in os.environ:
            os.environ[k] = v


class SupabaseRest:
    def __init__(self, url: str, secret_key: str) -> None:
        self.url = url.rstrip("/")
        self.secret_key = secret_key

    def req(self, method: str, path: str, payload: Optional[Any] = None, extra_headers: Optional[Dict[str, str]] = None) -> Any:
        headers = {
            "apikey": self.secret_key,
            "Content-Type": "application/json",
            "User-Agent": "funun-ai-lucene-importer/1.0",
        }
        if not self.secret_key.startswith("sb_secret_"):
            headers["Authorization"] = f"Bearer {self.secret_key}"
        if extra_headers:
            headers.update(extra_headers)
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else None

        last_err: Optional[Exception] = None
        for attempt in range(1, 6):
            r = urllib.request.Request(f"{self.url}/rest/v1/{path.lstrip('/')}", data=data, headers=headers, method=method)
            try:
                with urllib.request.urlopen(r, timeout=90) as resp:
                    raw = resp.read().decode("utf-8")
                    return json.loads(raw) if raw else None
            except urllib.error.HTTPError as e:
                body = e.read().decode("utf-8", errors="replace")
                if e.code in (429, 500, 502, 503, 504) and attempt < 5:
                    time.sleep(attempt * 2)
                    last_err = RuntimeError(f"Supabase {method} {path} failed ({e.code}): {body}")
                    continue
                raise RuntimeError(f"Supabase {method} {path} failed ({e.code}): {body}") from e
            except (urllib.error.URLError, ConnectionResetError, TimeoutError, OSError) as e:
                last_err = e
                if attempt < 5:
                    time.sleep(attempt * 2)
                    continue
                raise
        raise last_err if last_err else RuntimeError(f"Supabase {method} {path} failed")

    def select_all_pages(self, edition_id: str) -> Dict[int, Dict[str, Any]]:
        """Fetches all pages for an edition in paginated chunks of 1000."""
        pages: Dict[int, Dict[str, Any]] = {}
        offset = 0
        limit = 1000
        while True:
            rows = self.req(
                "GET",
                f"pages?edition_id=eq.{edition_id}&select=id,volume_id,volume_number,page_number,external_page_id&order=page_number.asc&limit={limit}&offset={offset}",
            ) or []
            for row in rows:
                ext_id = row.get("external_page_id") or row["page_number"]
                pages[int(ext_id)] = row
            if len(rows) < limit:
                break
            offset += limit
        return pages


def find_shamela_jvm(shamela_root: Path) -> str:
    candidates = sorted(
        shamela_root.glob("app/win/64/jre/*/bin/server/jvm.dll"),
        reverse=True,
    )
    if not candidates:
        raise FileNotFoundError(f"No 64-bit jvm.dll found under {shamela_root / 'app'}")
    return str(candidates[0])


def read_lucene_store_for_book(shamela_root: Path, book_id: int) -> Tuple[Dict[int, str], Dict[int, str]]:
    jvm_dll = find_shamela_jvm(shamela_root)
    lucene_dirs = sorted(
        [d for d in (shamela_root / "app" / "lucene").iterdir() if d.is_dir() and list(d.glob("*.jar"))],
        key=lambda p: p.name,
        reverse=True,
    )
    if not lucene_dirs:
        raise FileNotFoundError(f"No Lucene jar folder found under {shamela_root / 'app' / 'lucene'}")
    jars = [str(p) for p in lucene_dirs[0].glob("*.jar")]

    if not jpype.isJVMStarted():
        jpype.startJVM(jvm_dll, classpath=jars)

    Paths = jpype.JClass("java.nio.file.Paths")
    FSDirectory = jpype.JClass("org.apache.lucene.store.FSDirectory")
    DirectoryReader = jpype.JClass("org.apache.lucene.index.DirectoryReader")

    prefix = f"{book_id}-"
    page_texts: Dict[int, str] = {}
    title_texts: Dict[int, str] = {}

    # 1. Read page texts
    page_dir = FSDirectory.open(Paths.get(str(shamela_root / "database" / "store" / "page")))
    page_reader = DirectoryReader.open(page_dir)
    sf = page_reader.storedFields()
    for i in range(page_reader.maxDoc()):
        doc = sf.document(i)
        doc_id = doc.get("id")
        if doc_id and str(doc_id).startswith(prefix):
            pid_str = str(doc_id)[len(prefix):]
            if pid_str.isdigit():
                body = doc.get("body")
                if body is not None:
                    page_texts[int(pid_str)] = str(body)
    page_reader.close()
    page_dir.close()

    # 2. Read title texts
    title_dir = FSDirectory.open(Paths.get(str(shamela_root / "database" / "store" / "title")))
    title_reader = DirectoryReader.open(title_dir)
    tsf = title_reader.storedFields()
    for i in range(title_reader.maxDoc()):
        doc = tsf.document(i)
        doc_id = doc.get("id")
        if doc_id and str(doc_id).startswith(prefix):
            tid_str = str(doc_id)[len(prefix):]
            if tid_str.isdigit():
                body = doc.get("body")
                if body is not None:
                    title_texts[int(tid_str)] = str(body).strip()
    title_reader.close()
    title_dir.close()

    return page_texts, title_texts


def read_title_hierarchy(shamela_root: Path, book_id: int) -> List[Dict[str, int]]:
    matches = list((shamela_root / "database" / "book").rglob(f"{book_id}.db"))
    if not matches:
        return []
    conn = sqlite3.connect(str(matches[0]))
    cur = conn.cursor()
    cur.execute("SELECT id, page, parent FROM title ORDER BY id ASC")
    rows = [{"id": int(r[0]), "page": int(r[1] or 1), "parent": int(r[2] or 0)} for r in cur.fetchall()]
    conn.close()
    return rows


def split_page_into_blocks(raw_body: str) -> List[Tuple[str, str]]:
    """
    Splits a Shamela page into verbatim body and footnote blocks without
    ever altering Arabic letters or Harakat (diacritics).
    """
    parts = FOOTNOTE_SPLIT_RE.split(raw_body, maxsplit=1)
    blocks: List[Tuple[str, str]] = []
    main_text = parts[0].strip()
    if main_text:
        blocks.append(("body", main_text))
    if len(parts) > 1 and parts[1].strip():
        blocks.append(("footnote", parts[1].strip()))
    if not blocks and raw_body:
        blocks.append(("body", raw_body))
    return blocks


def main() -> None:
    repo_root = Path(__file__).resolve().parents[2]
    load_env_file(repo_root / ".env.local")

    parser = argparse.ArgumentParser(description="Import Shamela Lucene text & TOC into Supabase")
    parser.add_argument("--book-id", type=int, required=True, help="Shamela book ID (e.g. 9059)")
    parser.add_argument("--shamela-root", default=os.environ.get("SHAMELA_ROOT", r"D:\shamela5"))
    parser.add_argument("--resume", action="store_true", help="Keep existing sections/blocks and upload only missing pages")
    parser.add_argument("--batch-size", type=int, default=20, help="Text blocks per POST batch (default: 20)")
    args = parser.parse_args()

    shamela_root = Path(args.shamela_root)
    sb = SupabaseRest(os.environ["NEXT_PUBLIC_SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"])

    print(f"1. Extracting Lucene text & titles for book {args.book_id} from {shamela_root}...", flush=True)
    page_texts, title_texts = read_lucene_store_for_book(shamela_root, args.book_id)
    title_rows = read_title_hierarchy(shamela_root, args.book_id)
    print(f"   Extracted {len(page_texts)} pages and {len(title_texts)} chapter titles.", flush=True)

    # Lookup book & default edition in Supabase
    books = sb.req("GET", f"books?slug=eq.shamela-{args.book_id}&select=id,slug,title_ar")
    if not books:
        raise RuntimeError(f"Book slug 'shamela-{args.book_id}' not found. Run shamela_importer.py first.")
    book = books[0]
    book_id_uuid = book["id"]

    editions = sb.req("GET", f"book_editions?book_id=eq.{book_id_uuid}&select=id&limit=1")
    edition_id = editions[0]["id"]

    print(f"2. Loading page map from Supabase for {book['title_ar']}...", flush=True)
    pages_map = sb.select_all_pages(edition_id)
    print(f"   Loaded {len(pages_map)} page records.", flush=True)

    existing_page_ids: set[str] = set()
    if args.resume:
        offset = 0
        while True:
            rows = sb.req(
                "GET",
                f"text_blocks?book_id=eq.{book_id_uuid}&select=page_id&limit=1000&offset={offset}",
            ) or []
            for r in rows:
                existing_page_ids.add(r["page_id"])
            if len(rows) < 1000:
                break
            offset += 1000
        print(f"   Resume mode: {len(existing_page_ids)} pages already have text_blocks; skipping them.", flush=True)
    else:
        # Check existing sections/blocks before deleting (avoids empty-scan timeout)
        existing_blocks = sb.req("GET", f"text_blocks?book_id=eq.{book_id_uuid}&select=id&limit=1") or []
        if existing_blocks:
            sb.req("DELETE", f"text_blocks?book_id=eq.{book_id_uuid}")
        existing_sections = sb.req("GET", f"book_sections?book_id=eq.{book_id_uuid}&select=id&limit=1") or []
        if existing_sections:
            sb.req("DELETE", f"book_sections?book_id=eq.{book_id_uuid}")

    # 3. Upload Table of Contents (book_sections)
    sections_payload = []
    if not args.resume:
        print(f"3. Uploading {len(title_rows)} chapter sections (TOC)...", flush=True)
        for idx, tr in enumerate(title_rows):
            tid = tr["id"]
            title_ar = title_texts.get(tid, f"قسم {tid}")
            page_meta = pages_map.get(tr["page"])
            sections_payload.append(
                {
                    "book_id": book_id_uuid,
                    "edition_id": edition_id,
                    "volume_id": page_meta["volume_id"] if page_meta else None,
                    "title_ar": title_ar,
                    "section_level": 1 if tr["parent"] == 0 else 2,
                    "sort_order": idx + 1,
                    "start_page_number": tr["page"],
                    "start_page_id": page_meta["id"] if page_meta else None,
                    "external_section_id": tid,
                }
            )

        for i in range(0, len(sections_payload), 200):
            sb.req("POST", "book_sections", payload=sections_payload[i : i + 200])
        print(f"   Uploaded {len(sections_payload)} chapter sections.", flush=True)

    # 4. Upload verbatim text_blocks in resilient batches
    print(f"4. Uploading verbatim Arabic text_blocks (batch_size={args.batch_size})...", flush=True)
    blocks_buffer: List[Dict[str, Any]] = []
    total_blocks = 0
    batch_size = max(5, args.batch_size)

    for ext_pid in sorted(page_texts.keys()):
        page_meta = pages_map.get(ext_pid)
        if not page_meta or page_meta["id"] in existing_page_ids:
            continue
        raw_body = page_texts[ext_pid]
        for pos, (btype, btext) in enumerate(split_page_into_blocks(raw_body), start=1):
            blocks_buffer.append(
                {
                    "book_id": book_id_uuid,
                    "edition_id": edition_id,
                    "volume_id": page_meta["volume_id"],
                    "page_id": page_meta["id"],
                    "volume_number": page_meta["volume_number"],
                    "page_number": page_meta["page_number"],
                    "block_position": pos,
                    "original_text": btext,
                    "block_type": btype,
                    "processing_status": "verified",
                }
            )
        if len(blocks_buffer) >= batch_size:
            sb.req("POST", "text_blocks", payload=blocks_buffer)
            total_blocks += len(blocks_buffer)
            blocks_buffer = []
            if total_blocks % 900 < batch_size:
                print(f"   Uploaded {total_blocks} text blocks...", flush=True)

    if blocks_buffer:
        sb.req("POST", "text_blocks", payload=blocks_buffer)
        total_blocks += len(blocks_buffer)

    # Mark pages as verified
    sb.req("PATCH", f"pages?edition_id=eq.{edition_id}", payload={"processing_status": "verified"})

    print(f"SUCCESS: Uploaded {total_blocks} verbatim Arabic text_blocks and {len(sections_payload)} TOC sections for [{args.book_id}]!", flush=True)


if __name__ == "__main__":
    main()
