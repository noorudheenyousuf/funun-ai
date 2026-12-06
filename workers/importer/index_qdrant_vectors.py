#!/usr/bin/env python3
"""
FUNUN AI (فنون AI) — Qdrant Cloud Semantic Vector Indexer
Embeds published Arabic book pages from Supabase using Google Gemini's free
`gemini-embedding-001` (768 dims) and upserts them into Qdrant Cloud (1 GB Free).

Zero pip dependencies (stdlib only), IPv4-first, 5x retry, resumable checkpointing.

Usage:
  python workers/importer/index_qdrant_vectors.py --book shamela-9059 --resume
  python workers/importer/index_qdrant_vectors.py --all --resume
"""

import argparse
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

# Force IPv4 on Windows to prevent 45s IPv6 DNS stalls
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


def clean_shamela_text(raw: str, max_chars: int = 1200) -> str:
    if not raw:
        return ""
    text = HTML_TAG_RE.sub(" ", raw)
    text = WHITESPACE_RE.sub(" ", text).strip()
    return text[:max_chars] if max_chars > 0 else text


def build_layered_embedding_text(raw: str, max_chars: int = 4000) -> str:
    """Samples main text and Hashiyahs (<hr><s0>, <s1>) so embeddings cover all layers."""
    if not raw:
        return ""
    parts = re.split(r"<hr\s*/?>\s*(?:<s\d+>)?|<s\d+>", raw, flags=re.IGNORECASE)
    cleaned_parts = [clean_shamela_text(p, max_chars=0) for p in parts if p and p.strip()]
    if len(cleaned_parts) <= 1:
        return (cleaned_parts[0] if cleaned_parts else "")[:max_chars]
    per_part = max(500, max_chars // len(cleaned_parts))
    return " | ".join(p[:per_part] for p in cleaned_parts if p)[:max_chars]


def normalize_arabic_for_qdrant(raw: str) -> str:
    if not raw:
        return ""
    text = clean_shamela_text(raw, max_chars=0)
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
    req_headers = {"User-Agent": "FununAI-QdrantIndexer/1.0"}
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
                wait = min(70, 20 + 15 * (attempt - 1))
                print(f"  [Rate limit 429] Waiting {wait}s before retry {attempt}/5...")
                time.sleep(wait)
                last_err = RuntimeError(f"HTTP 429: {body[:200]}")
                continue
            if e.code in (500, 502, 503, 504):
                wait = 2 * attempt
                print(f"  [HTTP {e.code}] Waiting {wait}s before retry {attempt}/5...")
                time.sleep(wait)
                last_err = RuntimeError(f"HTTP {e.code}: {body[:200]}")
                continue
            raise RuntimeError(f"HTTP {e.code} for {url}: {body[:300]}")
        except Exception as e:
            last_err = e
            wait = 2 * attempt
            print(f"  [Network retry {attempt}/5] {e} — sleeping {wait}s")
            time.sleep(wait)
    raise last_err or RuntimeError(f"Request failed for {url}")


def sb_headers(service_key: str) -> dict:
    h = {"apikey": service_key, "Accept": "application/json"}
    if not service_key.startswith("sb_secret_"):
        h["Authorization"] = f"Bearer {service_key}"
    return h


def ensure_qdrant_collection(qdrant_url: str, qdrant_key: str, collection: str):
    headers = {"api-key": qdrant_key}
    base = qdrant_url.rstrip("/")
    try:
        http_json(f"{base}/collections/{collection}", "GET", headers=headers)
        print(f"[Qdrant] Collection '{collection}' already exists.")
    except RuntimeError:
        print(f"[Qdrant] Creating collection '{collection}' (768 dims, Cosine)...")
        http_json(
            f"{base}/collections/{collection}",
            "PUT",
            headers=headers,
            payload={"vectors": {"size": 768, "distance": "Cosine"}},
        )

    # Create payload indexes for fast book/category/madhhab filtering and multilingual text search
    for field in ("book_id", "category_id", "madhhab"):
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
    _, data = http_json(url, "POST", payload={"requests": requests_body}, timeout=60)
    embeddings = data.get("embeddings") or []
    if len(embeddings) != len(texts):
        raise RuntimeError(f"Gemini returned {len(embeddings)} embeddings for {len(texts)} inputs")
    return [e["values"] for e in embeddings]


def upsert_qdrant_points(qdrant_url: str, qdrant_key: str, collection: str, points: list[dict]):
    base = qdrant_url.rstrip("/")
    http_json(
        f"{base}/collections/{collection}/points?wait=true",
        "PUT",
        headers={"api-key": qdrant_key},
        payload={"points": points},
        timeout=60,
    )


def fetch_published_books(sb_url: str, sb_key: str, slug_filter: str | None) -> list[dict]:
    base = sb_url.rstrip("/")
    params = "select=id,slug,title_ar,category_id&publication_status=eq.published&order=created_at.asc"
    if slug_filter:
        params += f"&slug=eq.{urllib.parse.quote(slug_filter)}"
    _, rows = http_json(f"{base}/rest/v1/books?{params}", "GET", headers=sb_headers(sb_key))
    return rows if isinstance(rows, list) else []


def fetch_book_blocks(sb_url: str, sb_key: str, book_id: str, offset: int, limit: int) -> list[dict]:
    base = sb_url.rstrip("/")
    url = (
        f"{base}/rest/v1/text_blocks"
        f"?select=id,book_id,volume_number,page_number,original_text"
        f"&book_id=eq.{book_id}&order=page_number.asc&offset={offset}&limit={limit}"
    )
    _, rows = http_json(url, "GET", headers=sb_headers(sb_key))
    return rows if isinstance(rows, list) else []


def main():
    parser = argparse.ArgumentParser(description="Index Funun AI book pages into Qdrant Cloud")
    parser.add_argument("--book", type=str, default=None, help="Single book slug (e.g. shamela-9059)")
    parser.add_argument("--all", action="store_true", help="Index all published books")
    parser.add_argument("--batch-size", type=int, default=10, help="Pages per Gemini batch (default 10)")
    parser.add_argument("--delay", type=float, default=3.5, help="Seconds between batches (default 3.5)")
    parser.add_argument("--resume", action="store_true", help="Skip pages already in checkpoint file")
    args = parser.parse_args()

    if not args.book and not args.all:
        parser.error("Specify either --book <slug> or --all")

    repo_root = Path(__file__).resolve().parents[2]
    env = load_env_local(repo_root)

    sb_url = env.get("NEXT_PUBLIC_SUPABASE_URL", "").strip()
    sb_key = env.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    gemini_key = env.get("GEMINI_API_KEY", "").strip()
    qdrant_url = env.get("QDRANT_URL", "").strip()
    qdrant_key = env.get("QDRANT_API_KEY", "").strip()
    collection = env.get("QDRANT_COLLECTION", "funun_pages").strip()

    missing = [
        name
        for name, val in [
            ("NEXT_PUBLIC_SUPABASE_URL", sb_url),
            ("SUPABASE_SERVICE_ROLE_KEY", sb_key),
            ("GEMINI_API_KEY", gemini_key),
            ("QDRANT_URL", qdrant_url),
            ("QDRANT_API_KEY", qdrant_key),
        ]
        if not val
    ]
    if missing:
        print(f"ERROR: Missing required env vars in .env.local: {', '.join(missing)}")
        sys.exit(1)

    checkpoint_path = repo_root / "workers" / "importer" / ".qdrant_indexed_ids.json"
    indexed_ids: set[str] = set()
    if args.resume and checkpoint_path.exists():
        try:
            indexed_ids = set(json.loads(checkpoint_path.read_text(encoding="utf-8")))
            print(f"[Resume] Loaded {len(indexed_ids)} already-indexed page IDs.")
        except Exception:
            indexed_ids = set()

    ensure_qdrant_collection(qdrant_url, qdrant_key, collection)
    books = fetch_published_books(sb_url, sb_key, args.book)
    if not books:
        print("No matching published books found.")
        sys.exit(0)

    total_upserted = 0
    for book in books:
        book_id = book["id"]
        slug = book["slug"]
        title_ar = book["title_ar"]
        category_id = book.get("category_id") or ""
        print(f"\n=== Indexing {slug} ({title_ar}) ===")

        offset = 0
        page_fetch_size = 200
        while True:
            blocks = fetch_book_blocks(sb_url, sb_key, book_id, offset, page_fetch_size)
            if not blocks:
                break
            offset += len(blocks)

            pending = [b for b in blocks if b["id"] not in indexed_ids]
            if not pending:
                continue

            for i in range(0, len(pending), args.batch_size):
                batch = pending[i : i + args.batch_size]
                texts = [
                    f"{title_ar} — {build_layered_embedding_text(b.get('original_text', ''))}"
                    for b in batch
                ]
                vectors = embed_batch_gemini(gemini_key, texts)
                points = []
                for b, vec in zip(batch, vectors):
                    points.append(
                        {
                            "id": b["id"],
                            "vector": vec,
                            "payload": {
                                "text_block_id": b["id"],
                                "book_id": book_id,
                                "book_slug": slug,
                                "book_title_ar": title_ar,
                                "category_id": category_id,
                                "volume_number": b.get("volume_number", 1),
                                "page_number": b.get("page_number", 1),
                                "original_text": clean_shamela_text(b.get("original_text", ""), max_chars=0),
                                "text": normalize_arabic_for_qdrant(b.get("original_text", "")),
                            },
                        }
                    )

                upsert_qdrant_points(qdrant_url, qdrant_key, collection, points)
                for b in batch:
                    indexed_ids.add(b["id"])
                total_upserted += len(batch)

                # Save checkpoint incrementally
                checkpoint_path.write_text(
                    json.dumps(list(indexed_ids)), encoding="utf-8"
                )
                print(
                    f"  [{slug}] Indexed {total_upserted} new pages (last page #{batch[-1].get('page_number')})"
                )
                time.sleep(args.delay)  # Stay smoothly under Gemini Free Tier TPM limit

    print(f"\nDONE! Total newly indexed semantic pages in Qdrant '{collection}': {total_upserted}")


if __name__ == "__main__":
    main()
