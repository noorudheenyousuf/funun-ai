#!/usr/bin/env python3
"""
Funun AI (فنون AI) — Gzip Compressed Volume Storage Uploader (.json.gz)
=======================================================================
Extracts verbatim Arabic page text from Shamela 5 Lucene stores, groups pages
by volume, compresses each volume with Gzip (level 9 — ~90-95% smaller!), and
uploads to Supabase Storage bucket `book-texts/<slug>/vol-<n>.json.gz`.

Allows hosting 400-500 large classical books in Supabase's 1 GB Free Storage
(or 4,000-5,000+ books in Cloudflare R2 10 GB Free) with ZERO text loss.

Usage:
  python -u workers/importer/storage_book_uploader.py --book-id 9059 --dry-run
  python -u workers/importer/storage_book_uploader.py --book-id 9059
"""

from __future__ import annotations

import argparse
import gzip
import json
import os
import socket
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, List

# Reuse our verified Shamela Lucene reader & env loader
sys.path.insert(0, str(Path(__file__).resolve().parent))
from lucene_text_importer import (  # noqa: E402
    SupabaseRest,
    load_env_file,
    read_lucene_store_for_book,
)

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

_orig_getaddrinfo = socket.getaddrinfo


def _ipv4_first(host, port, family=0, type=0, proto=0, flags=0):
    res = _orig_getaddrinfo(host, port, family, type, proto, flags)
    ipv4 = [r for r in res if r[0] == socket.AF_INET]
    return ipv4 if ipv4 else res


socket.getaddrinfo = _ipv4_first


def upload_gzip_to_supabase_storage(
    supabase_url: str,
    service_key: str,
    bucket: str,
    object_path: str,
    gz_bytes: bytes,
) -> None:
    url = f"{supabase_url.rstrip('/')}/storage/v1/object/{bucket}/{object_path.lstrip('/')}"
    headers = {
        "apikey": service_key,
        "Content-Type": "application/gzip",
        "x-upsert": "true",
        "User-Agent": "funun-ai-storage-uploader/1.0",
    }
    if not service_key.startswith("sb_secret_"):
        headers["Authorization"] = f"Bearer {service_key}"

    req = urllib.request.Request(url, data=gz_bytes, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=90) as resp:
            resp.read()
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Storage upload {object_path} failed ({e.code}): {body}") from e


def main() -> None:
    repo_root = Path(__file__).resolve().parents[2]
    load_env_file(repo_root / ".env.local")

    parser = argparse.ArgumentParser(description="Compress & upload Shamela book volumes as .json.gz")
    parser.add_argument("--book-id", type=int, required=True, help="Shamela book ID (e.g. 9059)")
    parser.add_argument("--shamela-root", default=os.environ.get("SHAMELA_ROOT", r"D:\shamela5"))
    parser.add_argument("--bucket", default="book-texts", help="Supabase Storage bucket name")
    parser.add_argument("--dry-run", action="store_true", help="Measure gzip sizes without uploading")
    args = parser.parse_args()

    shamela_root = Path(args.shamela_root)
    sb_url = os.environ["NEXT_PUBLIC_SUPABASE_URL"]
    sb_key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    sb = SupabaseRest(sb_url, sb_key)

    slug = f"shamela-{args.book_id}"
    print(f"1. Reading verbatim Arabic text for [{args.book_id}] from {shamela_root}...", flush=True)
    page_texts, _ = read_lucene_store_for_book(shamela_root, args.book_id)
    print(f"   Extracted {len(page_texts)} pages.", flush=True)

    books = sb.req("GET", f"books?slug=eq.{slug}&select=id,title_ar")
    if not books:
        raise RuntimeError(f"Book '{slug}' not found in Supabase. Run shamela_importer.py first.")
    book = books[0]
    editions = sb.req("GET", f"book_editions?book_id=eq.{book['id']}&select=id&limit=1")
    edition_id = editions[0]["id"]

    volumes = sb.req(
        "GET",
        f"volumes?edition_id=eq.{edition_id}&select=id,volume_number,volume_label&order=volume_number.asc",
    ) or []
    pages_map = sb.select_all_pages(edition_id)

    # Group verbatim page texts by volume_id
    pages_by_vol: Dict[str, Dict[str, str]] = {}
    for ext_pid, text in page_texts.items():
        pmeta = pages_map.get(ext_pid)
        if not pmeta:
            continue
        vid = pmeta["volume_id"]
        pages_by_vol.setdefault(vid, {})[str(pmeta["page_number"])] = text

    total_raw_bytes = 0
    total_gz_bytes = 0

    print(f"2. Compressing {len(volumes)} volume(s) for {book['title_ar']}...", flush=True)
    for vol in volumes:
        vid = vol["id"]
        vnum = vol["volume_number"]
        vpages = pages_by_vol.get(vid, {})
        payload = {
            "book_slug": slug,
            "volume_number": vnum,
            "pages": vpages,
        }
        raw_bytes = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        gz_bytes = gzip.compress(raw_bytes, compresslevel=9)
        total_raw_bytes += len(raw_bytes)
        total_gz_bytes += len(gz_bytes)

        object_path = f"{slug}/vol-{vnum}.json.gz"
        ratio = (1 - (len(gz_bytes) / max(1, len(raw_bytes)))) * 100
        print(
            f"   Vol {vnum} ({len(vpages)} pages): {len(raw_bytes)/1024:.0f} KB raw -> {len(gz_bytes)/1024:.0f} KB .json.gz ({ratio:.1f}% saved)",
            flush=True,
        )

        if not args.dry_run:
            upload_gzip_to_supabase_storage(sb_url, sb_key, args.bucket, object_path, gz_bytes)
            sb.req(
                "PATCH",
                f"volumes?id=eq.{vid}",
                payload={"storage_path": object_path, "compressed_bytes": len(gz_bytes)},
            )

    print(
        f"DONE [{slug}]: Total Raw = {total_raw_bytes / (1024*1024):.2f} MB -> Gzip = {total_gz_bytes / (1024*1024):.2f} MB "
        f"({(1 - total_gz_bytes / max(1, total_raw_bytes)) * 100:.1f}% smaller!)",
        flush=True,
    )


if __name__ == "__main__":
    main()
