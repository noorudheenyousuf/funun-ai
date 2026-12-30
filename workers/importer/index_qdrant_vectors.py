#!/usr/bin/env python3
"""
FUNUN AI (فنون AI) — Qdrant Cloud 1 GB Sub-Page Semantic Vector Indexer
Reads compressed classical Arabic book volumes (.json.gz) directly from local
`workers/importer/hf_staging/` (or HuggingFace CDN fallback), splits pages into
layer-aware ~1,800-char sub-page chunks (Matn + Hawashi, 200-char overlap),
embeds with Google Gemini `gemini-embedding-001` (768 dims), and upserts into
Qdrant Cloud with `int8` scalar quantization so 95+ Fiqh/Usul books fit easily
inside the 1 GB Free tier.

Zero pip dependencies (Python stdlib only), IPv4-first, 5x retry, resumable.

Usage examples:
  python workers/importer/index_qdrant_vectors.py --category fiqh usul-al-fiqh --resume
  python workers/importer/index_qdrant_vectors.py --book shamela-9059 11444 --resume
  python workers/importer/index_qdrant_vectors.py --all --resume
"""

import argparse
import gzip
import json
import os
import re
import socket
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

# Force IPv4 on Windows to prevent 45s IPv6 DNS stalls
_orig_getaddrinfo = socket.getaddrinfo


def _ipv4_getaddrinfo(host, port, family=0, type=0, proto=0, flags=0):
    try:
        return _orig_getaddrinfo(host, port, socket.AF_INET, type, proto, flags)
    except socket.gaierror:
        return _orig_getaddrinfo(host, port, family, type, proto, flags)


socket.getaddrinfo = _ipv4_getaddrinfo
# A stalled connection must fail (and be retried) instead of hanging the run forever.
socket.setdefaulttimeout(90)

DEFAULT_HF_CDN = "https://huggingface.co/datasets/noorudheenmuzammil09/funun-library/resolve/main"
CHUNK_SIZE = 1800
CHUNK_OVERLAP = 200

HTML_TAG_RE = re.compile(r"<[^>]+>")
LAYER_SPLIT_RE = re.compile(r"<hr\s*/?>\s*(?:<s\d+>)?|<s\d+>", flags=re.IGNORECASE)
WHITESPACE_RE = re.compile(r"\s+")
HARAKAT_RE = re.compile(r"[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]")
TATWEEL_RE = re.compile(r"\u0640")


def clean_plain_text(raw: str) -> str:
    if not raw:
        return ""
    text = HTML_TAG_RE.sub(" ", raw)
    return WHITESPACE_RE.sub(" ", text).strip()


def normalize_arabic_for_qdrant(raw: str) -> str:
    if not raw:
        return ""
    text = clean_plain_text(raw)
    text = HARAKAT_RE.sub("", text)
    text = TATWEEL_RE.sub("", text)
    text = re.sub(r"[أإآٱ]", "ا", text)
    text = text.replace("ة", "ه").replace("ى", "ي")
    return WHITESPACE_RE.sub(" ", text).strip()


def split_page_into_layered_chunks(
    raw_page: str,
    chunk_size: int = CHUNK_SIZE,
    overlap: int = CHUNK_OVERLAP,
) -> list[tuple[str, str]]:
    """
    Splits a Shamela page into (layer, chunk_text) pairs so both Matn and deep
    bottom-of-page Hawashi (<hr><s0>, <s1>) receive sharp, undiluted embeddings.
    """
    if not raw_page:
        return []

    raw_layers = LAYER_SPLIT_RE.split(raw_page)
    results: list[tuple[str, str]] = []
    step = max(400, chunk_size - overlap)

    for layer_idx, raw_layer in enumerate(raw_layers):
        cleaned = clean_plain_text(raw_layer)
        if len(cleaned) < 15:
            continue
        layer_name = "matn" if layer_idx == 0 else f"hashiyah_{layer_idx}"
        if len(cleaned) <= chunk_size:
            results.append((layer_name, cleaned))
        else:
            start = 0
            while start < len(cleaned):
                piece = cleaned[start : start + chunk_size].strip()
                if len(piece) >= 25:
                    results.append((layer_name, piece))
                if start + chunk_size >= len(cleaned):
                    break
                start += step

    if not results:
        fallback = clean_plain_text(raw_page)
        if fallback:
            results.append(("matn", fallback[:chunk_size]))
    return results


def load_env_local(repo_root: Path) -> dict:
    """Loads environment variables from OS env, .env.local, and .env (in priority order)."""
    env = dict(os.environ)
    for filename in (".env.local", ".env"):
        env_file = repo_root / filename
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


# Rough price of embedding on the billed key, tax included
PAID_RUPEES_PER_1000_CHUNKS = 17


def mask_api_key(key: str) -> str:
    clean = (key or "").strip()
    if len(clean) <= 10:
        return "***"
    return f"{clean[:6]}...{clean[-4:]}"


def resolve_indexing_gemini_key(env: dict) -> tuple[str, str]:
    """
    Strictly isolates background indexing quota from live user traffic:
      1. INDEX (primary dedicated indexing key)
      2. INDEXING_GEMINI_API_KEY (secondary)
    There is deliberately NO fallback to GEMINI_API_KEY (the users' key): if no indexing key is
    set the caller stops with an error instead of silently eating the users' quota.
    """
    for var_name in ("INDEX", "INDEXING_GEMINI_API_KEY"):
        val = (env.get(var_name) or "").strip()
        if val and not val.startswith("your-"):
            return val, var_name
    return "", ""


def http_json(url: str, method: str = "GET", headers: dict = None, payload=None, timeout: int = 60):
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req_headers = {"User-Agent": "FununAI-QdrantIndexer/2.0"}
    if headers:
        req_headers.update(headers)
    if data is not None and "Content-Type" not in req_headers:
        req_headers["Content-Type"] = "application/json"

    last_err = None
    for attempt in range(1, 6):
        try:
            req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read().decode("utf-8")
                return resp.status, json.loads(raw) if raw.strip() else {}
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", errors="ignore")
            if e.code == 429:
                retry_after = e.headers.get("Retry-After") if e.headers else None
                if retry_after and str(retry_after).strip().isdigit():
                    wait = min(120, max(5, int(str(retry_after).strip())))
                else:
                    wait = min(120, 15 * (2 ** (attempt - 1)))
                print(f"  [Rate limit 429] Waiting {wait}s before retry {attempt}/5...")
                time.sleep(wait)
                last_err = RuntimeError(f"HTTP 429: {body[:200]}")
                continue
            if e.code in (500, 502, 503, 504):
                wait = 3 * attempt
                print(f"  [HTTP {e.code}] Waiting {wait}s before retry {attempt}/5...")
                time.sleep(wait)
                last_err = RuntimeError(f"HTTP {e.code}: {body[:200]}")
                continue
            raise RuntimeError(f"HTTP {e.code} for {url}: {body[:300]}")
        except Exception as e:
            last_err = e
            wait = 3 * attempt
            print(f"  [Network retry {attempt}/5] {e} — sleeping {wait}s")
            time.sleep(wait)
    raise last_err or RuntimeError(f"Request failed for {url}")


def http_bytes(url: str, headers: dict = None, timeout: int = 90) -> bytes:
    req_headers = {"User-Agent": "FununAI-QdrantIndexer/2.0"}
    if headers:
        req_headers.update(headers)
    last_err = None
    for attempt in range(1, 5):
        try:
            req = urllib.request.Request(url, headers=req_headers, method="GET")
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except Exception as e:
            last_err = e
            time.sleep(2 * attempt)
    raise last_err or RuntimeError(f"Failed to download {url}")


def sb_headers(service_key: str) -> dict:
    h = {"apikey": service_key, "Accept": "application/json"}
    if not service_key.startswith("sb_secret_"):
        h["Authorization"] = f"Bearer {service_key}"
    return h


def mark_book_qdrant_status(sb_url: str, sb_key: str, book_id: str, is_indexed: bool) -> bool:
    """Updates public.books.is_indexed_in_qdrant in Supabase for a single book."""
    base = sb_url.rstrip("/")
    try:
        http_json(
            f"{base}/rest/v1/books?id=eq.{urllib.parse.quote(book_id)}",
            "PATCH",
            headers={**sb_headers(sb_key), "Prefer": "return=minimal"},
            payload={"is_indexed_in_qdrant": bool(is_indexed)},
        )
        return True
    except Exception as e:
        print(f"  [WARN] Could not update is_indexed_in_qdrant={is_indexed} for {book_id}: {e}")
        return False


def mark_volume_qdrant_status(
    sb_url: str, sb_key: str, book_id: str, volume_number: int, is_indexed: bool
) -> bool:
    """Updates public.volumes.is_indexed_in_qdrant (migration 0018). The AI router uses this
    per-volume flag so a PARTIALLY indexed book (e.g. Tuhfa vol 1-2 of 10) is still fully searchable."""
    base = sb_url.rstrip("/")
    try:
        http_json(
            f"{base}/rest/v1/volumes?book_id=eq.{urllib.parse.quote(book_id)}&volume_number=eq.{int(volume_number)}",
            "PATCH",
            headers={**sb_headers(sb_key), "Prefer": "return=minimal"},
            payload={"is_indexed_in_qdrant": bool(is_indexed)},
        )
        return True
    except Exception as e:
        print(f"  [WARN] Could not update volumes.is_indexed_in_qdrant for {book_id} v{volume_number}: {e}")
        print("         (Did you run supabase/migrations/0018_volume_index_status.sql?)")
        return False


def set_volume_expected_chunks(sb_url: str, sb_key: str, book_id: str, volume_number: int, total: int) -> None:
    """Remember how many chunks this volume has when complete (migration 0023), so the admin Search index
    page can show real per-book progress."""
    base = sb_url.rstrip("/")
    try:
        http_json(
            f"{base}/rest/v1/volumes?book_id=eq.{urllib.parse.quote(book_id)}&volume_number=eq.{int(volume_number)}",
            "PATCH",
            headers={**sb_headers(sb_key), "Prefer": "return=minimal"},
            payload={"expected_chunks": int(total)},
        )
    except Exception as e:
        print(f"  [WARN] Could not save expected_chunks for v{volume_number} (run migration 0023?): {e}")


def sync_qdrant_status_to_supabase(
    sb_url: str,
    sb_key: str,
    qdrant_url: str,
    qdrant_key: str,
    collection: str,
):
    """
    Scans all book_id payloads currently stored in Qdrant and syncs
    books.is_indexed_in_qdrant in Supabase (true if present, false otherwise).
    """
    base_q = qdrant_url.rstrip("/")
    headers_q = {"api-key": qdrant_key}
    indexed_book_ids: set[str] = set()
    next_offset = None
    total_scanned = 0

    print(f"[Sync] Scanning Qdrant collection '{collection}' for indexed book_ids...")
    while True:
        body: dict = {
            "limit": 500,
            "with_payload": ["book_id"],
            "with_vector": False,
        }
        if next_offset is not None:
            body["offset"] = next_offset

        _, data = http_json(
            f"{base_q}/collections/{collection}/points/scroll",
            "POST",
            headers=headers_q,
            payload=body,
            timeout=60,
        )
        result = data.get("result") or {}
        points = result.get("points") or []
        for pt in points:
            bid = (pt.get("payload") or {}).get("book_id")
            if bid:
                indexed_book_ids.add(str(bid))
        total_scanned += len(points)
        next_offset = result.get("next_page_offset")
        if next_offset is None or not points:
            break

    print(f"[Sync] Scanned {total_scanned:,} Qdrant chunks -> found {len(indexed_book_ids)} unique indexed book(s).")

    base_sb = sb_url.rstrip("/")
    _, all_books = http_json(
        f"{base_sb}/rest/v1/books?select=id,slug,title_ar,is_indexed_in_qdrant&publication_status=eq.published",
        "GET",
        headers=sb_headers(sb_key),
    )
    if not isinstance(all_books, list):
        print("[Sync] Could not fetch books from Supabase.")
        return

    updated_true = 0
    updated_false = 0
    for bk in all_books:
        bid = str(bk["id"])
        should_be = bid in indexed_book_ids
        current = bool(bk.get("is_indexed_in_qdrant", False))
        if current != should_be:
            if mark_book_qdrant_status(sb_url, sb_key, bid, should_be):
                if should_be:
                    updated_true += 1
                    print(f"  [Marked TRUE ] {bk.get('slug')} ({bk.get('title_ar')})")
                else:
                    updated_false += 1
                    print(f"  [Marked FALSE] {bk.get('slug')} ({bk.get('title_ar')})")

    print(
        f"[Sync Complete] Total indexed in Qdrant: {len(indexed_book_ids)} | "
        f"Updated true: {updated_true}, false: {updated_false}."
    )


def ensure_qdrant_collection(qdrant_url: str, qdrant_key: str, collection: str):
    headers = {"api-key": qdrant_key}
    base = qdrant_url.rstrip("/")
    quant_cfg = {
        "scalar": {
            "type": "int8",
            "quantile": 0.99,
            "always_ram": True,
        }
    }
    try:
        http_json(f"{base}/collections/{collection}", "GET", headers=headers)
        print(f"[Qdrant] Collection '{collection}' exists — ensuring int8 scalar quantization...")
        try:
            http_json(
                f"{base}/collections/{collection}",
                "PATCH",
                headers=headers,
                payload={"quantization_config": quant_cfg},
            )
        except Exception as qe:
            print(f"  [Note] Quantization patch notice: {qe}")
    except RuntimeError:
        print(f"[Qdrant] Creating collection '{collection}' (768 dims, Cosine, int8 quantized)...")
        http_json(
            f"{base}/collections/{collection}",
            "PUT",
            headers=headers,
            payload={
                "vectors": {"size": 768, "distance": "Cosine", "on_disk": True},
                "on_disk_payload": True,
                "quantization_config": quant_cfg,
            },
        )

    for field in ("book_id", "category_id", "book_slug", "madhhab"):
        try:
            http_json(
                f"{base}/collections/{collection}/index",
                "PUT",
                headers=headers,
                payload={"field_name": field, "field_schema": "keyword"},
            )
        except Exception:
            pass

    try:
        http_json(
            f"{base}/collections/{collection}/index",
            "PUT",
            headers=headers,
            payload={"field_name": "volume_number", "field_schema": "integer"},
        )
    except Exception:
        pass

    try:
        http_json(
            f"{base}/collections/{collection}/index",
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
    except Exception:
        pass


def embed_batch_gemini(gemini_key: str, texts: list[str]) -> list[list[float]]:
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-embedding-001:batchEmbedContents?key={urllib.parse.quote(gemini_key)}"
    )
    requests_body = [
        {
            "model": "models/gemini-embedding-001",
            "content": {"parts": [{"text": t if t else "نص"}]},
            "taskType": "RETRIEVAL_DOCUMENT",
            "outputDimensionality": 768,
        }
        for t in texts
    ]
    _, data = http_json(url, "POST", payload={"requests": requests_body}, timeout=75)
    embeddings = data.get("embeddings") or []
    if len(embeddings) != len(texts):
        raise RuntimeError(f"Gemini returned {len(embeddings)} embeddings for {len(texts)} inputs")
    return [e["values"] for e in embeddings]


def qdrant_existing_ids(qdrant_url: str, qdrant_key: str, collection: str, ids: list[str]) -> set[str]:
    """Which of these (deterministic) point ids are already stored? No vectors/payload are fetched.
    Raises on failure on purpose: guessing 'none exist' would silently re-embed (and re-pay for) everything."""
    found: set[str] = set()
    base = qdrant_url.rstrip("/")
    for i in range(0, len(ids), 500):
        part = ids[i : i + 500]
        _, data = http_json(
            f"{base}/collections/{collection}/points",
            "POST",
            headers={"api-key": qdrant_key},
            payload={"ids": part, "with_payload": False, "with_vector": False},
        )
        for p in (data or {}).get("result", []) or []:
            found.add(str(p.get("id")))
    return found


def upsert_qdrant_points(qdrant_url: str, qdrant_key: str, collection: str, points: list[dict]):
    base = qdrant_url.rstrip("/")
    http_json(
        f"{base}/collections/{collection}/points?wait=true",
        "PUT",
        headers={"api-key": qdrant_key},
        payload={"points": points},
        timeout=75,
    )


def show_qdrant_stats(qdrant_url: str, qdrant_key: str, collection: str):
    base = qdrant_url.rstrip("/")
    _, data = http_json(
        f"{base}/collections/{collection}",
        "GET",
        headers={"api-key": qdrant_key},
    )
    res = data.get("result") or {}
    points_count = res.get("points_count", 0)
    indexed_vectors = res.get("indexed_vectors_count", 0)
    segments = res.get("segments_count", 0)
    status = res.get("status", "unknown")
    quant = ((res.get("config") or {}).get("quantization_config") or {}).get("scalar", {})
    print("\n--- Qdrant Cloud Status ---")
    print(f"  Collection       : {collection} (status: {status})")
    print(f"  Total Chunks     : {points_count:,}")
    print(f"  Indexed Vectors  : {indexed_vectors:,}")
    print(f"  Segments         : {segments}")
    print(f"  Quantization     : {quant.get('type', 'none')}")
    print("---------------------------\n")


def delete_qdrant_points_by_filter(
    qdrant_url: str,
    qdrant_key: str,
    collection: str,
    must_filters: list[dict],
):
    base = qdrant_url.rstrip("/")
    http_json(
        f"{base}/collections/{collection}/points/delete?wait=true",
        "POST",
        headers={"api-key": qdrant_key},
        payload={"filter": {"must": must_filters}},
        timeout=75,
    )


def prune_checkpoint_for_books(vol_checkpoint_path: Path, slugs: set[str]):
    if not slugs or not vol_checkpoint_path.exists():
        return
    try:
        existing = json.loads(vol_checkpoint_path.read_text(encoding="utf-8"))
        if not isinstance(existing, list):
            return
        kept = [
            entry
            for entry in existing
            if not any(str(entry).startswith(f"{s}:") for s in slugs)
        ]
        vol_checkpoint_path.write_text(json.dumps(sorted(kept), indent=2), encoding="utf-8")
        removed = len(existing) - len(kept)
        if removed > 0:
            print(f"[Checkpoint] Cleared {removed} volume entry/entries from resume checkpoint.")
    except Exception:
        pass


def fetch_all_categories(sb_url: str, sb_key: str) -> list[dict]:
    base = sb_url.rstrip("/")
    _, cats = http_json(
        f"{base}/rest/v1/categories?select=id,slug,name_en,name_ar&order=name_en.asc",
        "GET",
        headers=sb_headers(sb_key),
    )
    if not isinstance(cats, list):
        return []
    priority = {"fiqh": 0, "usul-al-fiqh": 1, "tafsir": 2, "hadith": 3, "aqeedah": 4}
    cats.sort(key=lambda c: (priority.get(str(c.get("slug", "")).lower(), 99), str(c.get("name_en", ""))))
    return cats


def resolve_category_ids(sb_url: str, sb_key: str, category_inputs: list[str]) -> list[str]:
    if not category_inputs:
        return []
    cats = fetch_all_categories(sb_url, sb_key)
    wanted = {c.strip().lower() for c in category_inputs if c.strip()}
    matched_ids = []
    for c in cats:
        cid = str(c.get("id", ""))
        cslug = str(c.get("slug", "")).lower()
        if cid.lower() in wanted or cslug in wanted:
            matched_ids.append(cid)
            print(f"[Category] Matched '{cslug}' ({c.get('name_ar')}) -> {cid}")
    return matched_ids


def fetch_target_books(
    sb_url: str,
    sb_key: str,
    book_inputs: list[str] | None,
    category_ids: list[str] | None,
) -> list[dict]:
    base = sb_url.rstrip("/")
    # PostgREST caps a response at 1000 rows -> paginate (stable order) or 200+ books are silently skipped
    all_books: list[dict] = []
    page_size = 1000
    offset = 0
    while True:
        _, rows = http_json(
            f"{base}/rest/v1/books?select=id,slug,title_ar,category_id&publication_status=eq.published"
            f"&order=created_at.asc,id.asc&limit={page_size}&offset={offset}",
            "GET",
            headers=sb_headers(sb_key),
        )
        if not isinstance(rows, list) or not rows:
            break
        all_books.extend(rows)
        if len(rows) < page_size:
            break
        offset += page_size
    if not all_books:
        return []

    if book_inputs:
        normalized_tokens = set()
        for raw in book_inputs:
            tok = raw.strip().lower()
            if not tok:
                continue
            normalized_tokens.add(tok)
            if tok.isdigit():
                normalized_tokens.add(f"shamela-{tok}")
        return [
            b
            for b in all_books
            if str(b.get("id", "")).lower() in normalized_tokens
            or str(b.get("slug", "")).lower() in normalized_tokens
        ]

    if category_ids:
        cat_set = set(category_ids)
        return [b for b in all_books if b.get("category_id") in cat_set]

    return all_books


def fetch_book_volumes(sb_url: str, sb_key: str, book_id: str) -> list[dict]:
    base = sb_url.rstrip("/")
    _, rows = http_json(
        f"{base}/rest/v1/volumes?select=volume_number,storage_path,is_indexed_in_qdrant,expected_chunks&book_id=eq.{book_id}&order=volume_number.asc",
        "GET",
        headers=sb_headers(sb_key),
    )
    return rows if isinstance(rows, list) else []


def load_volume_pages(
    repo_root: Path,
    storage_path: str,
    cdn_base: str,
    hf_token: str,
) -> dict[str, str]:
    clean_rel = storage_path.lstrip("/")
    local_candidates = [
        repo_root / "workers" / "importer" / "hf_staging" / clean_rel,
        repo_root / "hf_staging" / clean_rel,
    ]
    raw_gz: bytes | None = None
    for candidate in local_candidates:
        if candidate.exists():
            raw_gz = candidate.read_bytes()
            break

    if raw_gz is None:
        headers = {}
        if hf_token and "huggingface.co" in cdn_base:
            headers["Authorization"] = f"Bearer {hf_token}"
        raw_gz = http_bytes(f"{cdn_base.rstrip('/')}/{clean_rel}", headers=headers)

    payload = json.loads(gzip.decompress(raw_gz).decode("utf-8"))
    pages = payload.get("pages")
    return pages if isinstance(pages, dict) else {}


def fetch_fallback_text_blocks(sb_url: str, sb_key: str, book_id: str) -> list[dict]:
    base = sb_url.rstrip("/")
    out: list[dict] = []
    offset = 0
    while True:
        _, rows = http_json(
            f"{base}/rest/v1/text_blocks?select=id,volume_number,page_number,original_text"
            f"&book_id=eq.{book_id}&order=page_number.asc&offset={offset}&limit=250",
            "GET",
            headers=sb_headers(sb_key),
        )
        if not isinstance(rows, list) or not rows:
            break
        out.extend(rows)
        offset += len(rows)
    return out


def make_point_uuid(slug: str, vol_num: int, page_num: int, chunk_idx: int) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"funun:{slug}:v{vol_num}:p{page_num}:c{chunk_idx}"))


INDEX_LIST_PATH = Path(__file__).resolve().parent / "index_list.txt"


def load_index_list(path: Path = INDEX_LIST_PATH) -> list[str]:
    """Slugs from index_list.txt, ordered by their number. A missing or empty list allows nothing."""
    if not path.exists():
        return []
    rows = []
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        parts = [p.strip() for p in line.split("|")]
        if len(parts) >= 2 and parts[0].isdigit() and parts[1]:
            rows.append((int(parts[0]), parts[1].lower()))
    return [slug for _, slug in sorted(rows)]


def only_listed(books: list[dict]) -> list[dict]:
    """The books that index_list.txt allows, in its order. Every way of indexing goes through this."""
    order = {slug: i for i, slug in enumerate(load_index_list())}
    for book in books:
        if str(book.get("slug", "")).lower() not in order:
            print(f"[Not in index_list.txt] skipped: {book.get('slug')} ({book.get('title_ar')})")
    return sorted(
        (b for b in books if str(b.get("slug", "")).lower() in order),
        key=lambda b: order[str(b.get("slug", "")).lower()],
    )


def run_indexing(
    *,
    repo_root: Path,
    sb_url: str,
    sb_key: str,
    gemini_key: str,
    qdrant_url: str,
    qdrant_key: str,
    collection: str,
    cdn_base: str,
    hf_token: str,
    vol_checkpoint_path: Path,
    books: list[dict],
    resume: bool,
    batch_size: int,
    delay: float,
    max_volumes: int,
    dry_run: bool = False,
    max_chunks: int = 0,
    tpm_limit: int = 25000,
    record_counts: bool = False,
):
    # Counting chunks embeds nothing, so it may look at any book
    if not record_counts:
        books = only_listed(books)

    done_volumes: set[str] = set()
    dry_totals = {"chunks": 0, "tokens": 0, "bytes": 0}
    window: list[tuple[float, int]] = []  # (timestamp, tokens) for the TPM throttle

    def est_tokens(text: str) -> int:
        # Arabic text: ~2.5 characters per token on average (conservative)
        return max(1, int(len(text) / 2.5))

    def throttle(tokens: int):
        if tpm_limit <= 0:
            return
        now = time.time()
        window[:] = [(t, n) for (t, n) in window if now - t < 60]
        used = sum(n for _, n in window)
        if used + tokens > tpm_limit and window:
            wait = 60 - (now - window[0][0]) + 1
            if wait > 0:
                print(f"    [Throttle] {used} tokens used in the last minute; sleeping {wait:.0f}s")
                time.sleep(wait)
        window.append((time.time(), tokens))

    if resume and vol_checkpoint_path.exists():
        try:
            done_volumes = set(json.loads(vol_checkpoint_path.read_text(encoding="utf-8")))
            print(f"[Resume] Loaded {len(done_volumes)} already-indexed volumes.")
        except Exception:
            done_volumes = set()

    if not dry_run:
        ensure_qdrant_collection(qdrant_url, qdrant_key, collection)
    print(f"[Target] Selected {len(books)} book(s) for Qdrant sub-page indexing."
          + (" (DRY RUN: nothing is embedded or written)" if dry_run else ""))
    if max_chunks > 0:
        print(f"[Budget] Stopping after about {max_chunks} chunks in this run (resumable).")

    total_chunks_upserted = 0
    volumes_processed = 0

    for b_idx, book in enumerate(books, start=1):
        book_id = book["id"]
        slug = book["slug"]
        title_ar = book["title_ar"]
        category_id = book.get("category_id") or ""
        print(f"\n[{b_idx}/{len(books)}] === {slug} ({title_ar}) ===")

        volumes = fetch_book_volumes(sb_url, sb_key, book_id)
        gz_volumes = [v for v in volumes if v.get("storage_path")]

        if gz_volumes:
            book_indexed_ok = True
            incomplete_vols: set[int] = set()
            for v in gz_volumes:
                vol_num = int(v.get("volume_number") or 1)
                storage_path = str(v["storage_path"])
                vol_key = f"{slug}:v{vol_num}"

                if record_counts and v.get("expected_chunks"):
                    continue  # already counted on an earlier run

                if resume and vol_key in done_volumes:
                    print(f"  [Skip] {vol_key} already indexed.")
                    if not dry_run:
                        mark_volume_qdrant_status(sb_url, sb_key, book_id, vol_num, True)
                    continue

                try:
                    pages_map = load_volume_pages(repo_root, storage_path, cdn_base, hf_token)
                except Exception as e:
                    print(f"  [WARN] Could not load {storage_path}: {e}")
                    book_indexed_ok = False
                    continue

                if not pages_map:
                    continue

                chunk_records: list[dict] = []
                sorted_pages = sorted(
                    pages_map.items(),
                    key=lambda kv: int(kv[0]) if str(kv[0]).isdigit() else 0,
                )
                for page_str, raw_page in sorted_pages:
                    if not raw_page:
                        continue
                    page_num = int(page_str) if str(page_str).isdigit() else 1
                    sub_chunks = split_page_into_layered_chunks(str(raw_page))
                    for c_idx, (layer_name, c_text) in enumerate(sub_chunks):
                        norm_text = normalize_arabic_for_qdrant(c_text)
                        if len(norm_text) < 10:
                            continue
                        chunk_records.append(
                            {
                                "point_id": make_point_uuid(slug, vol_num, page_num, c_idx),
                                "text_block_id": f"gz-{slug}-v{vol_num}-p{page_num}",
                                "volume_number": vol_num,
                                "page_number": page_num,
                                "chunk_index": c_idx,
                                "layer": layer_name,
                                "embed_input": f"{title_ar} — {c_text}",
                                "norm_text": norm_text,
                            }
                        )

                # EXACT resume: Qdrant is the source of truth. Point ids are deterministic, so ask Qdrant which
                # of this volume's chunks already exist and embed only the missing ones. This lets a volume that
                # is bigger than one day's free quota finish over several days without re-paying for chunks, and
                # it does not trust the Supabase is_indexed_in_qdrant flag (which can say "indexed" after a
                # single point exists).
                vol_total_chunks = len(chunk_records)
                if not dry_run or record_counts:
                    set_volume_expected_chunks(sb_url, sb_key, book_id, vol_num, vol_total_chunks)
                if resume:
                    existing_ids = qdrant_existing_ids(
                        qdrant_url, qdrant_key, collection, [r["point_id"] for r in chunk_records]
                    )
                    chunk_records = [r for r in chunk_records if r["point_id"] not in existing_ids]
                    if not chunk_records:
                        print(f"  [Skip] {vol_key} complete in Qdrant ({vol_total_chunks}/{vol_total_chunks} chunks).")
                        done_volumes.add(vol_key)
                        if not dry_run:
                            mark_volume_qdrant_status(sb_url, sb_key, book_id, vol_num, True)
                        continue
                    print(
                        f"  [{vol_key}] {vol_total_chunks - len(chunk_records)}/{vol_total_chunks} chunks already in "
                        f"Qdrant; {len(chunk_records)} still to embed."
                    )
                    incomplete_vols.add(vol_num)
                    if not dry_run:
                        # honest status while the volume/book is only partly indexed
                        if v.get("is_indexed_in_qdrant"):
                            mark_volume_qdrant_status(sb_url, sb_key, book_id, vol_num, False)
                        mark_book_qdrant_status(sb_url, sb_key, book_id, False)

                vol_tokens = sum(est_tokens(r["embed_input"]) for r in chunk_records)
                vol_bytes = sum(3072 + len(r["norm_text"].encode("utf-8")) for r in chunk_records)
                print(
                    f"  [{vol_key}] {len(pages_map)} pages -> {len(chunk_records)} sub-page chunks to embed "
                    f"(~{vol_tokens:,} tokens, ~{vol_bytes / 1e6:.1f} MB in Qdrant)"
                )

                if dry_run:
                    dry_totals["chunks"] += len(chunk_records)
                    dry_totals["tokens"] += vol_tokens
                    dry_totals["bytes"] += vol_bytes
                    continue

                for i in range(0, len(chunk_records), batch_size):
                    batch = chunk_records[i : i + batch_size]
                    if max_chunks > 0 and total_chunks_upserted + len(batch) > max_chunks:
                        print(
                            f"\nDaily chunk budget reached ({total_chunks_upserted}/{max_chunks}) in the middle of "
                            f"{vol_key}. Progress is saved in Qdrant; run again after the quota resets to continue "
                            f"exactly from here."
                        )
                        print(f"Total sub-page chunks indexed in this run: {total_chunks_upserted}")
                        return
                    throttle(sum(est_tokens(r["embed_input"]) for r in batch))
                    try:
                        vectors = embed_batch_gemini(gemini_key, [r["embed_input"] for r in batch])
                    except RuntimeError as emb_err:
                        if "429" in str(emb_err):
                            print(
                                f"\n[QUOTA] Gemini embedding quota exhausted while indexing {vol_key}. "
                                f"Progress is saved; the unfinished volume is NOT marked as indexed. "
                                f"Run again later with --resume (points are idempotent)."
                            )
                            print(f"Total sub-page chunks indexed in this run: {total_chunks_upserted}")
                            return
                        raise
                    points = [
                        {
                            "id": r["point_id"],
                            "vector": vec,
                            "payload": {
                                "text_block_id": r["text_block_id"],
                                "book_id": book_id,
                                "book_slug": slug,
                                "book_title_ar": title_ar,
                                "category_id": category_id,
                                "volume_number": r["volume_number"],
                                "page_number": r["page_number"],
                                "chunk_index": r["chunk_index"],
                                "layer": r["layer"],
                                "text": r["norm_text"],
                            },
                        }
                        for r, vec in zip(batch, vectors)
                    ]
                    upsert_qdrant_points(qdrant_url, qdrant_key, collection, points)
                    total_chunks_upserted += len(points)
                    if (i // batch_size) % 5 == 0 or (i + batch_size) >= len(chunk_records):
                        print(
                            f"    Upserted {min(i + batch_size, len(chunk_records))}/{len(chunk_records)} chunks "
                            f"(total run: {total_chunks_upserted})"
                        )
                    time.sleep(delay)

                done_volumes.add(vol_key)
                incomplete_vols.discard(vol_num)
                vol_checkpoint_path.write_text(
                    json.dumps(sorted(done_volumes), indent=2), encoding="utf-8"
                )
                mark_volume_qdrant_status(sb_url, sb_key, book_id, vol_num, True)
                volumes_processed += 1
                if max_volumes > 0 and volumes_processed >= max_volumes:
                    print(f"\nReached --max-volumes={max_volumes}. Stopping cleanly (resumable).")
                    print(f"Total sub-page chunks indexed in this run: {total_chunks_upserted}")
                    return

            if book_indexed_ok and not incomplete_vols and not dry_run:
                if mark_book_qdrant_status(sb_url, sb_key, book_id, True):
                    print(f"  [Supabase] Marked {slug} is_indexed_in_qdrant = true")
        else:
            vol_key = f"{slug}:text_blocks"
            if resume and vol_key in done_volumes:
                print(f"  [Skip] {vol_key} already indexed.")
                continue
            blocks = fetch_fallback_text_blocks(sb_url, sb_key, book_id)
            if not blocks:
                print(f"  [Skip] No .json.gz volumes or text_blocks found for {slug}.")
                continue

            chunk_records = []
            for b in blocks:
                vol_num = int(b.get("volume_number") or 1)
                page_num = int(b.get("page_number") or 1)
                tb_id = str(b["id"])
                sub_chunks = split_page_into_layered_chunks(str(b.get("original_text") or ""))
                for c_idx, (layer_name, c_text) in enumerate(sub_chunks):
                    norm_text = normalize_arabic_for_qdrant(c_text)
                    if len(norm_text) < 10:
                        continue
                    chunk_records.append(
                        {
                            "point_id": make_point_uuid(slug, vol_num, page_num, c_idx),
                            "text_block_id": tb_id,
                            "volume_number": vol_num,
                            "page_number": page_num,
                            "chunk_index": c_idx,
                            "layer": layer_name,
                            "embed_input": f"{title_ar} — {c_text}",
                            "norm_text": norm_text,
                        }
                    )

            if dry_run:
                dry_totals["chunks"] += len(chunk_records)
                dry_totals["tokens"] += sum(est_tokens(r["embed_input"]) for r in chunk_records)
                dry_totals["bytes"] += sum(3072 + len(r["norm_text"].encode("utf-8")) for r in chunk_records)
                continue

            for i in range(0, len(chunk_records), batch_size):
                batch = chunk_records[i : i + batch_size]
                vectors = embed_batch_gemini(gemini_key, [r["embed_input"] for r in batch])
                points = [
                    {
                        "id": r["point_id"],
                        "vector": vec,
                        "payload": {
                            "text_block_id": r["text_block_id"],
                            "book_id": book_id,
                            "book_slug": slug,
                            "book_title_ar": title_ar,
                            "category_id": category_id,
                            "volume_number": r["volume_number"],
                            "page_number": r["page_number"],
                            "chunk_index": r["chunk_index"],
                            "layer": r["layer"],
                            "text": r["norm_text"],
                        },
                    }
                    for r, vec in zip(batch, vectors)
                ]
                upsert_qdrant_points(qdrant_url, qdrant_key, collection, points)
                total_chunks_upserted += len(points)
                time.sleep(delay)

            done_volumes.add(vol_key)
            vol_checkpoint_path.write_text(
                json.dumps(sorted(done_volumes), indent=2), encoding="utf-8"
            )
            if mark_book_qdrant_status(sb_url, sb_key, book_id, True):
                print(f"  [Supabase] Marked {slug} is_indexed_in_qdrant = true")

    if dry_run:
        days = dry_totals["chunks"] / 900 if dry_totals["chunks"] else 0
        print("\n===== DRY RUN SUMMARY =====")
        print(f"Chunks to embed : {dry_totals['chunks']:,}")
        print(f"Est. tokens     : {dry_totals['tokens']:,}  (~{dry_totals['tokens'] / 25000:.0f} min at 25k TPM)")
        print(f"Est. Qdrant size: ~{dry_totals['bytes'] / 1e6:.0f} MB (free cluster: 1 GB RAM / 4 GB disk)")
        print(f"Free-key days   : ~{days:.1f} day(s) at ~900 chunks/day (--max-chunks-per-run 900)")
        return dry_totals
    print(f"\nDONE! Total newly indexed sub-page chunks in Qdrant '{collection}': {total_chunks_upserted}")


def pick_categories_interactive(cats: list[dict], action_label: str) -> list[dict]:
    if not cats:
        print("No categories found in Supabase.")
        return []
    print(f"\n--- Select Discipline(s) to {action_label} ---")
    for idx, c in enumerate(cats, start=1):
        print(f"  [{idx}] {c.get('name_en') or c.get('slug')} ({c.get('name_ar') or ''})  [{c.get('slug')}]")
    raw = input("\nEnter number(s) separated by space (e.g. 1 or 1 2), or 0 to cancel: ").strip()
    if not raw or raw == "0":
        return []
    selected: list[dict] = []
    for tok in re.split(r"[\s,]+", raw):
        if tok.isdigit():
            i = int(tok) - 1
            if 0 <= i < len(cats) and cats[i] not in selected:
                selected.append(cats[i])
    return selected


def run_interactive_menu(
    *,
    repo_root: Path,
    sb_url: str,
    sb_key: str,
    gemini_key: str,
    qdrant_url: str,
    qdrant_key: str,
    collection: str,
    cdn_base: str,
    hf_token: str,
    vol_checkpoint_path: Path,
    batch_size: int,
    delay: float,
):
    while True:
        print("\n============================================================")
        print("  FUNUN AI - Qdrant 1GB Sub-Page Vector Manager (int8)")
        print("============================================================")
        print("  [1] Index by Discipline (Fann) - Pick from numbered list")
        print("  [2] Index Specific Books (Book IDs / Slugs)")
        print("  [3] Index ALL Published Books")
        print("  [4] Remove / Delete Books or Discipline from Qdrant")
        print("  [5] Show Qdrant Status (Total Chunks & Space)")
        print("  [6] Sync Qdrant Book Status -> Supabase (mark indexed books)")
        print("  [0] Exit")
        choice = input("\nEnter choice (0-6): ").strip()

        if choice == "0":
            print("Goodbye!")
            return

        if choice == "6":
            sync_qdrant_status_to_supabase(sb_url, sb_key, qdrant_url, qdrant_key, collection)
            continue

        if choice == "5":
            show_qdrant_stats(qdrant_url, qdrant_key, collection)
            continue

        if choice == "1":
            cats = fetch_all_categories(sb_url, sb_key)
            picked = pick_categories_interactive(cats, "INDEX")
            if not picked:
                continue
            cat_ids = [c["id"] for c in picked]
            books = fetch_target_books(sb_url, sb_key, None, cat_ids)
            if not books:
                print("No published books found in the selected discipline(s).")
                continue
            run_indexing(
                repo_root=repo_root,
                sb_url=sb_url,
                sb_key=sb_key,
                gemini_key=gemini_key,
                qdrant_url=qdrant_url,
                qdrant_key=qdrant_key,
                collection=collection,
                cdn_base=cdn_base,
                hf_token=hf_token,
                vol_checkpoint_path=vol_checkpoint_path,
                books=books,
                resume=True,
                batch_size=batch_size,
                delay=delay,
                max_volumes=0,
            )
            continue

        if choice == "2":
            raw_books = input("\nEnter Book IDs or slugs (e.g. 9059 11444 or shamela-9059): ").strip()
            tokens = [t for t in re.split(r"[\s,]+", raw_books) if t]
            if not tokens:
                continue
            books = fetch_target_books(sb_url, sb_key, tokens, None)
            if not books:
                print("No matching published books found.")
                continue
            run_indexing(
                repo_root=repo_root,
                sb_url=sb_url,
                sb_key=sb_key,
                gemini_key=gemini_key,
                qdrant_url=qdrant_url,
                qdrant_key=qdrant_key,
                collection=collection,
                cdn_base=cdn_base,
                hf_token=hf_token,
                vol_checkpoint_path=vol_checkpoint_path,
                books=books,
                resume=True,
                batch_size=batch_size,
                delay=delay,
                max_volumes=0,
            )
            continue

        if choice == "3":
            confirm = input("\nIndex ALL published books into Qdrant? (y/N): ").strip().lower()
            if confirm != "y":
                continue
            books = fetch_target_books(sb_url, sb_key, None, None)
            run_indexing(
                repo_root=repo_root,
                sb_url=sb_url,
                sb_key=sb_key,
                gemini_key=gemini_key,
                qdrant_url=qdrant_url,
                qdrant_key=qdrant_key,
                collection=collection,
                cdn_base=cdn_base,
                hf_token=hf_token,
                vol_checkpoint_path=vol_checkpoint_path,
                books=books,
                resume=True,
                batch_size=batch_size,
                delay=delay,
                max_volumes=0,
            )
            continue

        if choice == "4":
            print("\n--- Remove / Delete from Qdrant ---")
            print("  [1] Remove an entire Discipline (Fann)")
            print("  [2] Remove Specific Book IDs / Slugs")
            sub = input("Choose (1 or 2, or 0 to cancel): ").strip()
            if sub == "1":
                cats = fetch_all_categories(sb_url, sb_key)
                picked = pick_categories_interactive(cats, "DELETE from Qdrant")
                if not picked:
                    continue
                names = ", ".join(str(c.get("name_en") or c.get("slug")) for c in picked)
                confirm = input(f"\nConfirm DELETE all Qdrant vectors for [{names}]? (y/N): ").strip().lower()
                if confirm != "y":
                    continue
                cat_ids = [c["id"] for c in picked]
                books = fetch_target_books(sb_url, sb_key, None, cat_ids)
                delete_qdrant_points_by_filter(
                    qdrant_url, qdrant_key, collection, [{"key": "category_id", "match": {"any": cat_ids}}]
                )
                for b in books:
                    mark_book_qdrant_status(sb_url, sb_key, b["id"], False)
                prune_checkpoint_for_books(vol_checkpoint_path, {b["slug"] for b in books})
                print(f"[Deleted] Removed Qdrant vectors for discipline(s): {names}")
                show_qdrant_stats(qdrant_url, qdrant_key, collection)
            elif sub == "2":
                raw_books = input("\nEnter Book IDs or slugs to DELETE from Qdrant (e.g. 9059 11444): ").strip()
                tokens = [t for t in re.split(r"[\s,]+", raw_books) if t]
                if not tokens:
                    continue
                books = fetch_target_books(sb_url, sb_key, tokens, None)
                if not books:
                    print("No matching books found.")
                    continue
                titles = ", ".join(f"{b['slug']} ({b['title_ar']})" for b in books)
                confirm = input(f"\nConfirm DELETE Qdrant vectors for: {titles}? (y/N): ").strip().lower()
                if confirm != "y":
                    continue
                book_ids = [b["id"] for b in books]
                delete_qdrant_points_by_filter(
                    qdrant_url, qdrant_key, collection, [{"key": "book_id", "match": {"any": book_ids}}]
                )
                for bid in book_ids:
                    mark_book_qdrant_status(sb_url, sb_key, bid, False)
                prune_checkpoint_for_books(vol_checkpoint_path, {b["slug"] for b in books})
                print(f"[Deleted] Removed Qdrant vectors for {len(books)} book(s).")
                show_qdrant_stats(qdrant_url, qdrant_key, collection)
            continue


def main():
    # Arabic titles crash print() on Windows cp1252 consoles
    for _stream in (sys.stdout, sys.stderr):
        try:
            _stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass
    parser = argparse.ArgumentParser(
        description="Index or manage Funun AI compressed (.json.gz) books in Qdrant Cloud (int8 sub-page chunks)"
    )
    parser.add_argument("--interactive", action="store_true", help="Launch interactive numbered menu")
    parser.add_argument("--stats", action="store_true", help="Show Qdrant collection status & exit")
    parser.add_argument(
        "--sync-status",
        action="store_true",
        help="Scan Qdrant book_ids and sync books.is_indexed_in_qdrant in Supabase",
    )
    parser.add_argument(
        "--category",
        nargs="+",
        default=None,
        help="One or more category slugs/IDs (e.g. --category fiqh usul-al-fiqh)",
    )
    parser.add_argument(
        "--book",
        nargs="+",
        default=None,
        help="One or more book slugs, Shamela IDs, or UUIDs (e.g. --book shamela-9059 11444)",
    )
    parser.add_argument("--all", action="store_true", help="Index all published books")
    parser.add_argument(
        "--delete-category",
        nargs="+",
        default=None,
        help="Delete all Qdrant points for one or more category slugs/IDs",
    )
    parser.add_argument(
        "--delete-book",
        nargs="+",
        default=None,
        help="Delete all Qdrant points for one or more book slugs/Shamela IDs/UUIDs",
    )
    parser.add_argument(
        "--batch-size",
        type=int,
        default=32,
        help="Sub-page chunks per Gemini batchEmbedContents call (default: 32, max: 100)",
    )
    parser.add_argument(
        "--delay",
        type=float,
        default=3.5,
        help="Seconds between embedding batches (default: 3.5)",
    )
    parser.add_argument(
        "--max-volumes",
        type=int,
        default=0,
        help="Optional cap on number of volumes to index in this run (0 = no limit)",
    )
    parser.add_argument(
        "--resume",
        action="store_true",
        help="Skip volumes already recorded in .qdrant_indexed_volumes.json",
    )
    parser.add_argument(
        "--priority-file",
        default="",
        help="JSON list of book slugs (e.g. [\"shamela-9059\"]) - indexes ONLY these, in this order",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Estimate chunks / tokens / Qdrant size per book and exit (nothing is embedded or written)",
    )
    parser.add_argument(
        "--max-chunks-per-run",
        type=int,
        default=0,
        help="Daily budget: stop cleanly before a volume that would exceed this many chunks (free key ~900)",
    )
    parser.add_argument(
        "--tpm-limit",
        type=int,
        default=25000,
        help="Embedding tokens-per-minute throttle (free tier ~30k; 0 disables)",
    )
    parser.add_argument(
        "--record-counts",
        action="store_true",
        help="Count every volume's chunks and save them (no embedding, no Gemini) so the admin page can show real progress",
    )
    parser.add_argument(
        "--paid",
        action="store_true",
        help="Use the billed key GEMINI_PAID_API_KEY. One book only; shows the estimated cost and asks first",
    )
    args = parser.parse_args()
    if args.paid and (args.all or args.category or args.priority_file or not args.book or len(args.book) != 1):
        parser.error("--paid works for exactly one book: --book shamela-<id> --paid")
    if args.record_counts:
        args.dry_run = True

    batch_size = max(1, min(args.batch_size, 100))
    repo_root = Path(__file__).resolve().parents[2]
    env = load_env_local(repo_root)

    sb_url = env.get("NEXT_PUBLIC_SUPABASE_URL", "").strip()
    sb_key = env.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    gemini_key, gemini_key_source = resolve_indexing_gemini_key(env)
    if args.paid:
        gemini_key = (env.get("GEMINI_PAID_API_KEY") or "").strip()
        gemini_key_source = "GEMINI_PAID_API_KEY"
    qdrant_url = env.get("QDRANT_URL", "").strip()
    qdrant_key = env.get("QDRANT_API_KEY", "").strip()
    collection = env.get("QDRANT_COLLECTION", "funun_pages").strip()
    cdn_base = env.get("BOOK_STORAGE_CDN_URL", DEFAULT_HF_CDN).strip() or DEFAULT_HF_CDN
    hf_token = env.get("HF_TOKEN", "").strip()

    if gemini_key:
        print(f"Using indexing key from ENV: {gemini_key_source} ({mask_api_key(gemini_key)})")

    missing = [
        name
        for name, val in [
            ("NEXT_PUBLIC_SUPABASE_URL", sb_url),
            ("SUPABASE_SERVICE_ROLE_KEY", sb_key),
            ("GEMINI_PAID_API_KEY" if args.paid else "INDEXING_GEMINI_API_KEY (or INDEX) - the dedicated indexing key; GEMINI_API_KEY is never used here", gemini_key),
            ("QDRANT_URL", qdrant_url),
            ("QDRANT_API_KEY", qdrant_key),
        ]
        if not val
    ]
    if missing:
        print(f"ERROR: Missing required env vars in .env.local / .env: {', '.join(missing)}")
        sys.exit(1)

    vol_checkpoint_path = repo_root / "workers" / "importer" / ".qdrant_indexed_volumes.json"

    if args.stats:
        show_qdrant_stats(qdrant_url, qdrant_key, collection)
        return

    if args.sync_status:
        sync_qdrant_status_to_supabase(sb_url, sb_key, qdrant_url, qdrant_key, collection)
        return

    if args.delete_category:
        cat_ids = resolve_category_ids(sb_url, sb_key, args.delete_category)
        if not cat_ids:
            print(f"No matching categories found for: {args.delete_category}")
            sys.exit(1)
        books = fetch_target_books(sb_url, sb_key, None, cat_ids)
        delete_qdrant_points_by_filter(
            qdrant_url, qdrant_key, collection, [{"key": "category_id", "match": {"any": cat_ids}}]
        )
        for b in books:
            mark_book_qdrant_status(sb_url, sb_key, b["id"], False)
        prune_checkpoint_for_books(vol_checkpoint_path, {b["slug"] for b in books})
        print(f"[Deleted] Removed Qdrant vectors for categories: {args.delete_category}")
        show_qdrant_stats(qdrant_url, qdrant_key, collection)
        return

    if args.delete_book:
        books = fetch_target_books(sb_url, sb_key, args.delete_book, None)
        if not books:
            print(f"No matching books found for: {args.delete_book}")
            sys.exit(1)
        book_ids = [b["id"] for b in books]
        delete_qdrant_points_by_filter(
            qdrant_url, qdrant_key, collection, [{"key": "book_id", "match": {"any": book_ids}}]
        )
        for bid in book_ids:
            mark_book_qdrant_status(sb_url, sb_key, bid, False)
            try:
                http_json(
                    f"{sb_url.rstrip('/')}/rest/v1/volumes?book_id=eq.{urllib.parse.quote(bid)}",
                    "PATCH",
                    headers={**sb_headers(sb_key), "Prefer": "return=minimal"},
                    payload={"is_indexed_in_qdrant": False},
                )
            except Exception as e:
                print(f"  [WARN] Could not reset volume flags for {bid}: {e}")
        prune_checkpoint_for_books(vol_checkpoint_path, {b["slug"] for b in books})
        print(f"[Deleted] Removed Qdrant vectors for {len(books)} book(s).")
        show_qdrant_stats(qdrant_url, qdrant_key, collection)
        return

    if args.interactive or (not args.book and not args.category and not args.all and not args.priority_file):
        run_interactive_menu(
            repo_root=repo_root,
            sb_url=sb_url,
            sb_key=sb_key,
            gemini_key=gemini_key,
            qdrant_url=qdrant_url,
            qdrant_key=qdrant_key,
            collection=collection,
            cdn_base=cdn_base,
            hf_token=hf_token,
            vol_checkpoint_path=vol_checkpoint_path,
            batch_size=batch_size,
            delay=args.delay,
        )
        return

    cat_ids = resolve_category_ids(sb_url, sb_key, args.category) if args.category else None
    if args.category and not cat_ids:
        print(f"No matching categories found for: {args.category}")
        sys.exit(1)

    books = fetch_target_books(sb_url, sb_key, args.book, cat_ids)
    if args.priority_file:
        order = json.loads(Path(args.priority_file).read_text(encoding="utf-8"))
        by_slug = {str(b.get("slug", "")).lower(): b for b in books}
        if not args.book and not cat_ids:
            by_slug = {str(b.get("slug", "")).lower(): b for b in fetch_target_books(sb_url, sb_key, None, None)}
        picked = []
        for slug in order:
            b = by_slug.get(str(slug).lower())
            if b:
                picked.append(b)
            else:
                print(f"[Priority] Unknown or unpublished slug skipped: {slug}")
        books = picked
    if not books:
        print("No matching published books found.")
        sys.exit(0)

    tpm_limit, delay = args.tpm_limit, args.delay
    if args.paid and not args.dry_run:
        # Count first (nothing is embedded), so the cost is known before any money is spent
        totals = run_indexing(
            repo_root=repo_root, sb_url=sb_url, sb_key=sb_key, gemini_key=gemini_key, qdrant_url=qdrant_url,
            qdrant_key=qdrant_key, collection=collection, cdn_base=cdn_base, hf_token=hf_token,
            vol_checkpoint_path=vol_checkpoint_path, books=books, resume=args.resume, batch_size=batch_size,
            delay=delay, max_volumes=args.max_volumes, dry_run=True, max_chunks=0, tpm_limit=0,
        )
        if not totals or not totals["chunks"]:
            print("Nothing is left to embed. No cost.")
            return
        rupees = totals["chunks"] / 1000 * PAID_RUPEES_PER_1000_CHUNKS
        print(f"\nPAID KEY: {totals['chunks']:,} chunks, about Rs {rupees:.0f} (a rough estimate).")
        if input("Type yes to spend this: ").strip().lower() != "yes":
            print("Cancelled. Nothing was spent.")
            return
        tpm_limit, delay = 800_000, 0.5

    run_indexing(
        repo_root=repo_root,
        sb_url=sb_url,
        sb_key=sb_key,
        gemini_key=gemini_key,
        qdrant_url=qdrant_url,
        qdrant_key=qdrant_key,
        collection=collection,
        cdn_base=cdn_base,
        hf_token=hf_token,
        vol_checkpoint_path=vol_checkpoint_path,
        books=books,
        resume=args.resume,
        batch_size=batch_size,
        delay=delay,
        max_volumes=args.max_volumes,
        dry_run=args.dry_run,
        max_chunks=args.max_chunks_per_run,
        tpm_limit=tpm_limit,
        record_counts=args.record_counts,
    )


if __name__ == "__main__":
    main()
