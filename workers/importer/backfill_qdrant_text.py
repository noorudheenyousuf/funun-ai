#!/usr/bin/env python3
"""
FUNUN AI (فنون AI) — Zero-LLM Qdrant Full-Text Payload Backfill & Indexer

1. Ensures `text` (multilingual full-text) and `madhhab` (keyword) payload indexes
   exist on the Qdrant collection.
2. Scrolls all existing Qdrant points and enriches their payloads with:
   - `text`: diacritic-free, alif-normalized Arabic text for Qdrant `match: { text }`
   - `original_text`: cleaned Shamela text preserving original harakat
   - `book_title_ar`, `author_name_ar`, `volume_label`, `printed_page_number`,
     `section_title_ar`, `madhhab`
   fetched from Supabase `text_blocks`, `books`, and `authors` (zero Gemini/LLM calls).

Usage:
  python workers/importer/backfill_qdrant_text.py
"""

import json
import os
import re
import socket
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

# Force IPv4 on Windows to prevent IPv6 DNS stalls
_orig_getaddrinfo = socket.getaddrinfo


def _ipv4_getaddrinfo(host, port, family=0, type=0, proto=0, flags=0):
    try:
        return _orig_getaddrinfo(host, port, socket.AF_INET, type, proto, flags)
    except socket.gaierror:
        return _orig_getaddrinfo(host, port, family, type, proto, flags)


socket.getaddrinfo = _ipv4_getaddrinfo

HTML_TAG_RE = re.compile(r"<[^>]+>")
WHITESPACE_RE = re.compile(r"\s+")
HARAKAT_RE = re.compile(r"[\u064B-\u065F\u0670\u06D6-\u06ED]")
TATWEEL_RE = re.compile(r"\u0640")


def clean_shamela_text(raw: str) -> str:
    if not raw:
        return ""
    text = HTML_TAG_RE.sub(" ", raw)
    return WHITESPACE_RE.sub(" ", text).strip()


def normalize_arabic_for_qdrant(raw: str) -> str:
    if not raw:
        return ""
    text = clean_shamela_text(raw)
    text = HARAKAT_RE.sub("", text)
    text = TATWEEL_RE.sub("", text)
    text = re.sub(r"[أإآٱ]", "ا", text)
    return WHITESPACE_RE.sub(" ", text).strip()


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


def http_json(url: str, method: str = "GET", headers: dict = None, payload=None, timeout: int = 45):
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req_headers = {"User-Agent": "FununAI-QdrantBackfill/1.0"}
    if headers:
        req_headers.update(headers)
    if data is not None and "Content-Type" not in req_headers:
        req_headers["Content-Type"] = "application/json"

    last_err = None
    for attempt in range(1, 5):
        try:
            req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read().decode("utf-8")
                return resp.status, json.loads(raw) if raw.strip() else {}
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", errors="ignore")
            if e.code in (429, 500, 502, 503, 504):
                wait = 2 * attempt
                print(f"  [HTTP {e.code}] Retrying in {wait}s...")
                time.sleep(wait)
                last_err = RuntimeError(f"HTTP {e.code}: {body[:250]}")
                continue
            raise RuntimeError(f"HTTP {e.code} for {url}: {body[:300]}")
        except Exception as e:
            last_err = e
            wait = 2 * attempt
            print(f"  [Network retry {attempt}/4] {e}")
            time.sleep(wait)
    raise last_err or RuntimeError(f"Request failed for {url}")


def sb_headers(service_key: str) -> dict:
    h = {"apikey": service_key, "Accept": "application/json"}
    if not service_key.startswith("sb_secret_"):
        h["Authorization"] = f"Bearer {service_key}"
    return h


def ensure_indexes(qdrant_url: str, qdrant_key: str, collection: str):
    base = qdrant_url.rstrip("/")
    headers = {"api-key": qdrant_key}

    print(f"[Qdrant] Ensuring multilingual full-text index on '{collection}.text'...")
    http_json(
        f"{base}/collections/{collection}/index?wait=true",
        "PUT",
        headers=headers,
        payload={
            "field_name": "text",
            "field_schema": {
                "type": "text",
                "tokenizer": "multilingual",
                "lowercase": True,
            },
        },
    )

    for kw_field in ("book_id", "category_id", "madhhab"):
        try:
            http_json(
                f"{base}/collections/{collection}/index?wait=true",
                "PUT",
                headers=headers,
                payload={"field_name": kw_field, "field_schema": "keyword"},
            )
        except Exception:
            pass


def fetch_books_map(sb_url: str, sb_key: str) -> dict:
    base = sb_url.rstrip("/")
    url = f"{base}/rest/v1/books?select=id,slug,title_ar,madhhab,book_authors(authors(name_ar))"
    _, rows = http_json(url, "GET", headers=sb_headers(sb_key))
    out = {}
    if isinstance(rows, list):
        for r in rows:
            ba_list = r.get("book_authors") or []
            author_name = ""
            if isinstance(ba_list, list) and ba_list:
                author_obj = (ba_list[0] or {}).get("authors")
                if isinstance(author_obj, dict):
                    author_name = author_obj.get("name_ar") or ""
            out[r["id"]] = {
                "slug": r.get("slug") or "",
                "title_ar": r.get("title_ar") or "",
                "madhhab": r.get("madhhab") or "",
                "author_name_ar": author_name,
            }
    return out


def fetch_text_blocks_by_ids(sb_url: str, sb_key: str, ids: list[str]) -> dict:
    if not ids:
        return {}
    base = sb_url.rstrip("/")
    in_list = ",".join(ids)
    url = (
        f"{base}/rest/v1/text_blocks"
        f"?select=id,book_id,volume_number,page_number,original_text"
        f"&id=in.({in_list})"
    )
    _, rows = http_json(url, "GET", headers=sb_headers(sb_key))
    out = {}
    if isinstance(rows, list):
        for r in rows:
            out[r["id"]] = r
    return out


def main():
    repo_root = Path(__file__).resolve().parents[2]
    env = load_env_local(repo_root)

    sb_url = env.get("NEXT_PUBLIC_SUPABASE_URL", "").strip()
    sb_key = env.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    qdrant_url = env.get("QDRANT_URL", "").strip()
    qdrant_key = env.get("QDRANT_API_KEY", "").strip()
    collection = env.get("QDRANT_COLLECTION", "funun_pages").strip()

    if not all([sb_url, sb_key, qdrant_url, qdrant_key]):
        print("ERROR: Missing NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, QDRANT_URL, or QDRANT_API_KEY")
        sys.exit(1)

    ensure_indexes(qdrant_url, qdrant_key, collection)
    books_map = fetch_books_map(sb_url, sb_key)
    print(f"[Supabase] Loaded metadata for {len(books_map)} books.")

    base = qdrant_url.rstrip("/")
    headers = {"api-key": qdrant_key}
    offset = None
    updated = 0
    batch_num = 0

    while True:
        scroll_body = {
            "limit": 50,
            "with_payload": True,
            "with_vector": False,
        }
        if offset is not None:
            scroll_body["offset"] = offset

        _, res = http_json(
            f"{base}/collections/{collection}/points/scroll",
            "POST",
            headers=headers,
            payload=scroll_body,
        )
        result = res.get("result") or {}
        points = result.get("points") or []
        next_offset = result.get("next_page_offset")

        if not points:
            break

        batch_num += 1
        point_ids = [str(p["id"]) for p in points]
        tb_ids = [str((p.get("payload") or {}).get("text_block_id") or p["id"]) for p in points]
        blocks_map = fetch_text_blocks_by_ids(sb_url, sb_key, tb_ids)

        batch_ops = []
        for p in points:
            pid = str(p["id"])
            payload = p.get("payload") or {}
            tb_id = str(payload.get("text_block_id") or pid)
            tb = blocks_map.get(tb_id)
            if not tb:
                continue

            book_id = tb.get("book_id") or payload.get("book_id") or ""
            book_meta = books_map.get(book_id, {})
            orig = clean_shamela_text(tb.get("original_text") or "")
            norm = normalize_arabic_for_qdrant(tb.get("original_text") or "")

            new_payload = {
                "text": norm,
                "original_text": orig,
                "book_title_ar": book_meta.get("title_ar") or "",
                "author_name_ar": book_meta.get("author_name_ar") or "",
                "madhhab": book_meta.get("madhhab") or "",
                "section_title_ar": tb.get("section_title_ar") or "",
            }
            batch_ops.append({"set_payload": {"payload": new_payload, "points": [p["id"]]}})

        if batch_ops:
            http_json(
                f"{base}/collections/{collection}/points/batch?wait=true",
                "POST",
                headers=headers,
                payload={"operations": batch_ops},
            )
            updated += len(batch_ops)

        print(f"  [Batch {batch_num}] Backfilled {updated} points so far...")
        if next_offset is None:
            break
        offset = next_offset

    print(f"DONE! Backfilled {updated} Qdrant points with multilingual text & metadata.")


if __name__ == "__main__":
    main()
