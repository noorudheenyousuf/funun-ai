#!/usr/bin/env python3
"""
Funun AI (فنون AI) — Modular Shamela 4/5 SQLite Importer CLI
============================================================
Reads local Shamela catalog (master.db) and book databases (book/**/*.db),
defaults to D:\\shamela5 (override with SHAMELA_ROOT env var), and syncs
metadata, authors, categories, editions, volumes, pages, and sections to
Supabase PostgreSQL via the Service Role REST API.

Zero external pip dependencies required (uses Python 3 standard library).

Usage:
  python workers/importer/shamela_importer.py scan
  python workers/importer/shamela_importer.py import --book-id 9059
  python workers/importer/shamela_importer.py import --book-id 9059 --dry-run
"""

from __future__ import annotations

import argparse
import hashlib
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

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

# Prefer IPv4 to avoid 30-60s Windows IPv6 fallback stalls against Cloudflare/Supabase
_orig_getaddrinfo = socket.getaddrinfo


def _ipv4_first_getaddrinfo(host, port, family=0, type=0, proto=0, flags=0):
    res = _orig_getaddrinfo(host, port, family, type, proto, flags)
    ipv4 = [r for r in res if r[0] == socket.AF_INET]
    return ipv4 if ipv4 else res


socket.getaddrinfo = _ipv4_first_getaddrinfo


# ---------------------------------------------------------------------------
# Environment loader (.env.local)
# ---------------------------------------------------------------------------
def load_env_file(env_path: Path) -> None:
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = val


# ---------------------------------------------------------------------------
# Category & Madhhab mapping (Shamela Arabic category -> Funun root slug)
# ---------------------------------------------------------------------------
def infer_category_and_madhhab(category_name_ar: str) -> Tuple[str, str]:
    name = (category_name_ar or "").strip()
    if "شافعي" in name or "الشافعي" in name:
        return ("fiqh", "Shafii")
    if "حنفي" in name or "الحنفي" in name:
        return ("fiqh", "Hanafi")
    if "مالكي" in name or "المالكي" in name:
        return ("fiqh", "Maliki")
    if "حنبلي" in name or "الحنبلي" in name:
        return ("fiqh", "Hanbali")
    if "فقه" in name and "أصول" not in name:
        return ("fiqh", "General")
    if "أصول الفقه" in name or "القواعد" in name:
        return ("usul-al-fiqh", "General")
    if "تفسير" in name or "قرآن" in name or "القرآن" in name:
        return ("tafsir", "General")
    if "حديث" in name or "الحديث" in name or "شروح" in name:
        return ("hadith", "General")
    if "عقيدة" in name or "العقيدة" in name or "فرق" in name:
        return ("aqeedah", "General")
    if "نحو" in name or "صرف" in name or "لغة" in name:
        return ("arabic-grammar", "General")
    if "أدب" in name or "بلاغة" in name or "شعر" in name:
        return ("arabic-literature", "General")
    if "رقائق" in name or "تصوف" in name or "آداب" in name or "أخلاق" in name:
        return ("tasawwuf", "General")
    if "تاريخ" in name or "تراجم" in name or "سيرة" in name or "أنساب" in name:
        return ("islamic-history", "General")
    return ("other-sciences", "General")


# ---------------------------------------------------------------------------
# Minimal Supabase REST Client (Service Role — zero external packages)
# ---------------------------------------------------------------------------
class SupabaseRestClient:
    def __init__(self, base_url: str, service_key: str) -> None:
        self.base_url = base_url.rstrip("/")
        self.service_key = service_key

    def request(
        self,
        method: str,
        path: str,
        payload: Optional[Any] = None,
        extra_headers: Optional[Dict[str, str]] = None,
    ) -> Any:
        url = f"{self.base_url}/rest/v1/{path.lstrip('/')}"
        headers = {
            "apikey": self.service_key,
            "Content-Type": "application/json",
            "Prefer": "return=representation",
            "User-Agent": "funun-ai-importer/1.0",
        }
        if not self.service_key.startswith("sb_secret_"):
            headers["Authorization"] = f"Bearer {self.service_key}"
        if extra_headers:
            headers.update(extra_headers)

        data = json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else None
        last_err: Optional[Exception] = None
        for attempt in range(1, 6):
            req = urllib.request.Request(url, data=data, headers=headers, method=method)
            try:
                with urllib.request.urlopen(req, timeout=90) as resp:
                    raw = resp.read().decode("utf-8")
                    return json.loads(raw) if raw else None
            except urllib.error.HTTPError as e:
                err_body = e.read().decode("utf-8", errors="replace")
                if e.code in (429, 500, 502, 503, 504) and attempt < 5:
                    time.sleep(attempt * 2)
                    last_err = RuntimeError(f"Supabase REST {method} {path} failed ({e.code}): {err_body}")
                    continue
                raise RuntimeError(f"Supabase REST {method} {path} failed ({e.code}): {err_body}") from e
            except (urllib.error.URLError, ConnectionResetError, TimeoutError, OSError) as e:
                last_err = e
                if attempt < 5:
                    time.sleep(attempt * 2)
                    continue
                raise
        raise last_err if last_err else RuntimeError(f"Supabase REST {method} {path} failed")

    def select(self, table: str, query: str) -> List[Dict[str, Any]]:
        return self.request("GET", f"{table}?{query}") or []

    def upsert(self, table: str, rows: Any, on_conflict: str) -> List[Dict[str, Any]]:
        return (
            self.request(
                "POST",
                f"{table}?on_conflict={urllib.parse.quote(on_conflict)}",
                payload=rows,
                extra_headers={"Prefer": "resolution=merge-duplicates,return=representation"},
            )
            or []
        )

    def insert(self, table: str, rows: Any) -> List[Dict[str, Any]]:
        return self.request("POST", table, payload=rows) or []

    def patch(self, table: str, query: str, values: Dict[str, Any]) -> Any:
        return self.request("PATCH", f"{table}?{query}", payload=values)


# ---------------------------------------------------------------------------
# Shamela 4/5 SQLite Reader
# ---------------------------------------------------------------------------
class ShamelaSQLiteAdapter:
    def __init__(self, shamela_root: Path) -> None:
        self.root = shamela_root
        self.db_dir = shamela_root / "database"
        self.master_db = self.db_dir / "master.db"
        self.book_dir = self.db_dir / "book"

        if not self.master_db.exists():
            raise FileNotFoundError(f"Shamela master.db not found at {self.master_db}")

    def list_local_book_files(self) -> Dict[int, Path]:
        found: Dict[int, Path] = {}
        if not self.book_dir.exists():
            return found
        for db_file in self.book_dir.rglob("*.db"):
            stem = db_file.stem
            if stem.isdigit():
                found[int(stem)] = db_file
        return found

    def read_book_catalog_entry(self, book_id: int) -> Dict[str, Any]:
        conn = sqlite3.connect(str(self.master_db))
        conn.row_factory = sqlite3.Row
        cur = conn.cursor()

        cur.execute("SELECT * FROM book WHERE book_id = ?", (book_id,))
        book_row = cur.fetchone()
        if not book_row:
            conn.close()
            raise ValueError(f"Book ID {book_id} not found in master.db")

        cat_name = ""
        if book_row["book_category"] is not None:
            cur.execute(
                "SELECT category_name FROM category WHERE category_id = ?",
                (book_row["book_category"],),
            )
            c = cur.fetchone()
            if c:
                cat_name = c["category_name"] or ""

        authors: List[Dict[str, Any]] = []
        author_ids: List[int] = []
        if book_row["main_author"]:
            author_ids.append(int(book_row["main_author"]))
        cur.execute("SELECT author_id FROM author_book WHERE book_id = ?", (book_id,))
        for r in cur.fetchall():
            if int(r["author_id"]) not in author_ids:
                author_ids.append(int(r["author_id"]))

        for idx, aid in enumerate(author_ids):
            cur.execute("SELECT * FROM author WHERE author_id = ?", (aid,))
            ar = cur.fetchone()
            if ar:
                death_num = ar["death_number"]
                if death_num is not None and int(death_num) >= 99999:
                    death_num = None
                authors.append(
                    {
                        "external_source_id": str(aid),
                        "name_ar": (ar["author_name"] or "").strip(),
                        "death_year_hijri": death_num,
                        "death_text": ar["death_text"] or "",
                        "order": idx + 1,
                    }
                )

        conn.close()
        return {
            "book_id": book_id,
            "title_ar": (book_row["book_name"] or "").strip(),
            "category_id_shamela": book_row["book_category"],
            "category_name_ar": cat_name,
            "authors": authors,
            "meta_data": json.loads(book_row["meta_data"]) if book_row["meta_data"] else {},
        }

    def inspect_book_sqlite(self, book_db_path: Path) -> Dict[str, Any]:
        """Dynamically inspects page/b<id> and title/t<id> tables."""
        conn = sqlite3.connect(str(book_db_path))
        conn.row_factory = sqlite3.Row
        cur = conn.cursor()

        cur.execute("SELECT name FROM sqlite_master WHERE type='table'")
        tables = [r["name"] for r in cur.fetchall()]

        page_table = next((t for t in tables if t == "page" or re.fullmatch(r"b\d+", t)), None)
        title_table = next((t for t in tables if t == "title" or re.fullmatch(r"t\d+", t)), None)

        pages: List[Dict[str, Any]] = []
        if page_table:
            cur.execute(f"PRAGMA table_info([{page_table}])")
            cols = {r["name"] for r in cur.fetchall()}
            cur.execute(f"SELECT * FROM [{page_table}] ORDER BY id ASC")
            for row in cur.fetchall():
                d = dict(row)
                part_raw = str(d.get("part") or "1").strip() or "1"
                printed_page = d.get("page")
                text_val = d.get("nass") or d.get("text") or d.get("content") or None
                pages.append(
                    {
                        "external_page_id": int(d["id"]),
                        "volume_label": part_raw,
                        "printed_page_number": int(printed_page) if printed_page is not None else None,
                        "original_text": text_val,
                    }
                )

        titles: List[Dict[str, Any]] = []
        if title_table:
            cur.execute(f"SELECT * FROM [{title_table}] ORDER BY id ASC")
            for row in cur.fetchall():
                d = dict(row)
                titles.append(
                    {
                        "external_section_id": int(d["id"]),
                        "page_ref": int(d["page"]) if d.get("page") is not None else 1,
                        "parent_ref": int(d["parent"]) if d.get("parent") is not None else 0,
                        "title_ar": (d.get("tit") or d.get("title") or f"القسم {d['id']}").strip(),
                    }
                )

        conn.close()
        return {
            "tables": tables,
            "page_table": page_table,
            "title_table": title_table,
            "pages": pages,
            "titles": titles,
        }


# ---------------------------------------------------------------------------
# Commands: scan & import
# ---------------------------------------------------------------------------
def cmd_scan(adapter: ShamelaSQLiteAdapter) -> None:
    local_files = adapter.list_local_book_files()
    print(f"Shamela root: {adapter.root}")
    print(f"Local book .db files found: {len(local_files)}")
    for bid, path in sorted(local_files.items()):
        entry = adapter.read_book_catalog_entry(bid)
        struct = adapter.inspect_book_sqlite(path)
        cat_slug, madhhab = infer_category_and_madhhab(entry["category_name_ar"])
        has_inline_text = any(p["original_text"] for p in struct["pages"][:20])
        print(
            f"  - [{bid}] {entry['title_ar']}\n"
            f"    File: {path}\n"
            f"    Category: {entry['category_name_ar']} -> Funun '{cat_slug}' (Madhhab: {madhhab})\n"
            f"    Authors: {', '.join(a['name_ar'] for a in entry['authors']) or 'Unknown'}\n"
            f"    Pages: {len(struct['pages'])}, Titles: {len(struct['titles'])}, Inline SQLite Text: {has_inline_text}"
        )


def cmd_import(
    adapter: ShamelaSQLiteAdapter,
    book_id: int,
    dry_run: bool = False,
) -> None:
    local_files = adapter.list_local_book_files()
    if book_id not in local_files:
        raise FileNotFoundError(f"Book {book_id}.db not found under {adapter.book_dir}")

    entry = adapter.read_book_catalog_entry(book_id)
    struct = adapter.inspect_book_sqlite(local_files[book_id])
    cat_slug, madhhab = infer_category_and_madhhab(entry["category_name_ar"])

    # Map distinct volume_label values in encounter order -> sequential volume_number
    vol_map: Dict[str, int] = {}
    for p in struct["pages"]:
        lbl = p["volume_label"]
        if lbl not in vol_map:
            vol_map[lbl] = len(vol_map) + 1

    print(f"Preparing pilot import for [{book_id}] {entry['title_ar']}")
    print(f"  Category: {cat_slug} | Madhhab: {madhhab} | Volumes: {len(vol_map)} | Pages: {len(struct['pages'])}")

    if dry_run:
        print("  [DRY-RUN] No writes sent to Supabase.")
        return

    sb_url = os.environ.get("NEXT_PUBLIC_SUPABASE_URL", "")
    sb_secret = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not sb_url or not sb_secret:
        raise RuntimeError("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local")

    sb = SupabaseRestClient(sb_url, sb_secret)

    # Duplicate check
    existing = sb.select(
        "books",
        f"original_source=eq.shamela&external_source_id=eq.{book_id}&select=id,slug,title_ar",
    )
    if existing:
        print(f"  [SKIPPED_DUPLICATE] Book {book_id} already exists as {existing[0]['id']} ({existing[0]['slug']}).")
        return

    # 1. Create import_jobs tracking record
    job = sb.insert(
        "import_jobs",
        {
            "source_type": "shamela",
            "source_name": f"{book_id}: {entry['title_ar']}",
            "external_source_id": str(book_id),
            "source_path": str(local_files[book_id]),
            "status": "running",
            "stage": "metadata",
            "total_items": len(struct["pages"]),
            "processed_items": 0,
        },
    )[0]
    job_id = job["id"]

    try:
        # 2. Resolve Funun root category
        cat_rows = sb.select("categories", f"slug=eq.{cat_slug}&select=id")
        if not cat_rows:
            raise RuntimeError(f"Funun category '{cat_slug}' missing. Run supabase/apply_all_migrations.sql first.")
        category_id = cat_rows[0]["id"]

        # 3. Select or insert authors (avoids partial-index ON CONFLICT issues)
        author_records: List[Tuple[str, int]] = []
        for a in entry["authors"]:
            existing_author = sb.select(
                "authors",
                f"external_source=eq.shamela&external_source_id=eq.{a['external_source_id']}&select=id",
            )
            if existing_author:
                author_records.append((existing_author[0]["id"], a["order"]))
            else:
                res = sb.insert(
                    "authors",
                    {
                        "external_source": "shamela",
                        "external_source_id": a["external_source_id"],
                        "name_ar": a["name_ar"],
                        "death_year_hijri": a["death_year_hijri"],
                        "death_text": a["death_text"],
                        "madhhab": madhhab,
                    },
                )
                author_records.append((res[0]["id"], a["order"]))
        print(f"  Synced {len(author_records)} author(s).", flush=True)

        # 4. Insert book as DRAFT for admin review
        slug = f"shamela-{book_id}"
        book = sb.insert(
            "books",
            {
                "slug": slug,
                "title_ar": entry["title_ar"],
                "category_id": category_id,
                "madhhab": madhhab,
                "language": "ar",
                "original_source": "shamela",
                "external_source_id": str(book_id),
                "copyright_status": "public_domain",
                "publication_status": "draft",
                "total_volumes": max(1, len(vol_map)),
                "source_metadata": entry["meta_data"],
            },
        )[0]
        target_book_id = book["id"]

        for aid, order in author_records:
            sb.upsert(
                "book_authors",
                {
                    "book_id": target_book_id,
                    "author_id": aid,
                    "contribution_role": "author",
                    "author_order": order,
                },
                on_conflict="book_id,author_id,contribution_role",
            )

        # 5. Create default edition & volumes
        sb.patch("import_jobs", f"id=eq.{job_id}", {"stage": "structure", "target_book_id": target_book_id})
        edition = sb.insert(
            "book_editions",
            {
                "book_id": target_book_id,
                "edition_name_ar": "نسخة الشاملة المعتمدة",
                "edition_name_en": "Shamela Edition",
                "is_default": True,
                "total_volumes": max(1, len(vol_map)),
                "source_file_path": str(local_files[book_id]),
            },
        )[0]
        edition_id = edition["id"]

        volume_id_by_num: Dict[int, str] = {}
        for lbl, vnum in vol_map.items():
            vol_pages = [p for p in struct["pages"] if p["volume_label"] == lbl]
            vrow = sb.insert(
                "volumes",
                {
                    "book_id": target_book_id,
                    "edition_id": edition_id,
                    "volume_number": vnum,
                    "volume_label": lbl,
                    "title_ar": f"الجزء {lbl}",
                    "start_page": vol_pages[0]["external_page_id"] if vol_pages else 1,
                    "end_page": vol_pages[-1]["external_page_id"] if vol_pages else 1,
                    "total_pages": len(vol_pages),
                },
            )[0]
            volume_id_by_num[vnum] = vrow["id"]

        # 6. Batch insert pages (500 per batch) + inline text_blocks if present
        sb.patch("import_jobs", f"id=eq.{job_id}", {"stage": "text"})
        batch_size = 500
        processed = 0
        for i in range(0, len(struct["pages"]), batch_size):
            chunk = struct["pages"][i : i + batch_size]
            page_payload = []
            for p in chunk:
                vnum = vol_map[p["volume_label"]]
                text_hash = (
                    hashlib.sha256(p["original_text"].encode("utf-8")).hexdigest()
                    if p["original_text"]
                    else None
                )
                page_payload.append(
                    {
                        "book_id": target_book_id,
                        "edition_id": edition_id,
                        "volume_id": volume_id_by_num[vnum],
                        "volume_number": vnum,
                        "volume_label": p["volume_label"],
                        "page_number": p["external_page_id"],
                        "printed_page_number": p["printed_page_number"],
                        "external_page_id": p["external_page_id"],
                        "source_text_sha256": text_hash,
                        "processing_status": "verified" if p["original_text"] else "raw_import",
                    }
                )

            inserted_pages = sb.insert("pages", page_payload)
            blocks_payload = []
            for p_src, p_db in zip(chunk, inserted_pages):
                if p_src["original_text"]:
                    blocks_payload.append(
                        {
                            "book_id": target_book_id,
                            "edition_id": edition_id,
                            "volume_id": p_db["volume_id"],
                            "page_id": p_db["id"],
                            "volume_number": p_db["volume_number"],
                            "page_number": p_db["page_number"],
                            "block_position": 1,
                            "original_text": p_src["original_text"],
                            "block_type": "body",
                            "processing_status": "verified",
                        }
                    )
            if blocks_payload:
                sb.insert("text_blocks", blocks_payload)

            processed += len(chunk)
            sb.patch(
                "import_jobs",
                f"id=eq.{job_id}",
                {"processed_items": processed, "checkpoint": {"last_page_id": chunk[-1]["external_page_id"]}},
            )
            print(f"  Imported {processed}/{len(struct['pages'])} pages...")

        sb.patch(
            "import_jobs",
            f"id=eq.{job_id}",
            {"status": "completed", "stage": "done"},
        )
        print(f"SUCCESS: Imported [{book_id}] as draft (slug='{slug}'). Review & publish in /admin/books.")
    except Exception as exc:
        sb.patch(
            "import_jobs",
            f"id=eq.{job_id}",
            {"status": "failed", "last_error": str(exc)},
        )
        raise


def main() -> None:
    repo_root = Path(__file__).resolve().parents[2]
    load_env_file(repo_root / ".env.local")

    parser = argparse.ArgumentParser(description="Funun AI Shamela 4/5 SQLite Importer")
    parser.add_argument(
        "--shamela-root",
        default=os.environ.get("SHAMELA_ROOT", r"D:\shamela5"),
        help="Path to Shamela directory (default: D:\\shamela5)",
    )
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("scan", help="Scan master.db and book/**/*.db")

    imp = sub.add_parser("import", help="Import a specific Shamela book ID as draft")
    imp.add_argument("--book-id", type=int, required=True, help="Shamela book_id (e.g. 9059)")
    imp.add_argument("--dry-run", action="store_true", help="Inspect without writing to Supabase")

    args = parser.parse_args()
    adapter = ShamelaSQLiteAdapter(Path(args.shamela_root))

    if args.command == "scan":
        cmd_scan(adapter)
    elif args.command == "import":
        cmd_import(adapter, args.book_id, dry_run=args.dry_run)


if __name__ == "__main__":
    main()
