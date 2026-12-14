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
                wait = min(75, 15 + 15 * (attempt - 1))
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


def upsert_qdrant_points(qdrant_url: str, qdrant_key: str, collection: str, points: list[dict]):
    base = qdrant_url.rstrip("/")
    http_json(
        f"{base}/collections/{collection}/points?wait=true",
        "PUT",
        headers={"api-key": qdrant_key},
        payload={"points": points},
        timeout=75,
    )


def resolve_category_ids(sb_url: str, sb_key: str, category_inputs: list[str]) -> list[str]:
    if not category_inputs:
        return []
    base = sb_url.rstrip("/")
    _, cats = http_json(
        f"{base}/rest/v1/categories?select=id,slug,name_en,name_ar",
        "GET",
        headers=sb_headers(sb_key),
    )
    if not isinstance(cats, list):
        return []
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
    _, all_books = http_json(
        f"{base}/rest/v1/books?select=id,slug,title_ar,category_id&publication_status=eq.published&order=created_at.asc",
        "GET",
        headers=sb_headers(sb_key),
    )
    if not isinstance(all_books, list):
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
        f"{base}/rest/v1/volumes?select=volume_number,storage_path&book_id=eq.{book_id}&order=volume_number.asc",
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


def main():
    parser = argparse.ArgumentParser(
        description="Index Funun AI compressed (.json.gz) books into Qdrant Cloud (int8 sub-page chunks)"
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
        "--batch-size",
        type=int,
        default=32,
        help="Sub-page chunks per Gemini batchEmbedContents call (default: 32, max: 100)",
    )
    parser.add_argument(
        "--delay",
        type=float,
        default=1.2,
        help="Seconds between embedding batches (default: 1.2)",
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
    args = parser.parse_args()

    if not args.book and not args.category and not args.all:
        parser.error("Specify --category <slug...>, --book <slug_or_id...>, or --all")

    batch_size = max(1, min(args.batch_size, 100))
    repo_root = Path(__file__).resolve().parents[2]
    env = load_env_local(repo_root)

    sb_url = env.get("NEXT_PUBLIC_SUPABASE_URL", "").strip()
    sb_key = env.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    gemini_key = env.get("GEMINI_API_KEY", "").strip()
    qdrant_url = env.get("QDRANT_URL", "").strip()
    qdrant_key = env.get("QDRANT_API_KEY", "").strip()
    collection = env.get("QDRANT_COLLECTION", "funun_pages").strip()
    cdn_base = env.get("BOOK_STORAGE_CDN_URL", DEFAULT_HF_CDN).strip() or DEFAULT_HF_CDN
    hf_token = env.get("HF_TOKEN", "").strip()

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

    vol_checkpoint_path = repo_root / "workers" / "importer" / ".qdrant_indexed_volumes.json"
    done_volumes: set[str] = set()
    if args.resume and vol_checkpoint_path.exists():
        try:
            done_volumes = set(json.loads(vol_checkpoint_path.read_text(encoding="utf-8")))
            print(f"[Resume] Loaded {len(done_volumes)} already-indexed volumes.")
        except Exception:
            done_volumes = set()

    ensure_qdrant_collection(qdrant_url, qdrant_key, collection)

    cat_ids = resolve_category_ids(sb_url, sb_key, args.category) if args.category else None
    if args.category and not cat_ids:
        print(f"No matching categories found for: {args.category}")
        sys.exit(1)

    books = fetch_target_books(sb_url, sb_key, args.book, cat_ids)
    if not books:
        print("No matching published books found.")
        sys.exit(0)

    print(f"[Target] Selected {len(books)} book(s) for Qdrant sub-page indexing.")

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
            for v in gz_volumes:
                vol_num = int(v.get("volume_number") or 1)
                storage_path = str(v["storage_path"])
                vol_key = f"{slug}:v{vol_num}"

                if args.resume and vol_key in done_volumes:
                    print(f"  [Skip] {vol_key} already indexed.")
                    continue

                try:
                    pages_map = load_volume_pages(repo_root, storage_path, cdn_base, hf_token)
                except Exception as e:
                    print(f"  [WARN] Could not load {storage_path}: {e}")
                    continue

                if not pages_map:
                    continue

                # Build sub-page chunks across all pages in this volume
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

                print(f"  [{vol_key}] {len(pages_map)} pages -> {len(chunk_records)} sub-page chunks")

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
                    if (i // batch_size) % 5 == 0 or (i + batch_size) >= len(chunk_records):
                        print(
                            f"    Upserted {min(i + batch_size, len(chunk_records))}/{len(chunk_records)} chunks "
                            f"(total run: {total_chunks_upserted})"
                        )
                    time.sleep(args.delay)

                done_volumes.add(vol_key)
                vol_checkpoint_path.write_text(
                    json.dumps(sorted(done_volumes), indent=2), encoding="utf-8"
                )
                volumes_processed += 1
                if args.max_volumes > 0 and volumes_processed >= args.max_volumes:
                    print(f"\nReached --max-volumes={args.max_volumes}. Stopping cleanly (resumable).")
                    print(f"Total sub-page chunks indexed in this run: {total_chunks_upserted}")
                    return
        else:
            # Fallback for legacy books stored only in public.text_blocks
            vol_key = f"{slug}:text_blocks"
            if args.resume and vol_key in done_volumes:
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
                time.sleep(args.delay)

            done_volumes.add(vol_key)
            vol_checkpoint_path.write_text(
                json.dumps(sorted(done_volumes), indent=2), encoding="utf-8"
            )

    print(f"\nDONE! Total newly indexed sub-page chunks in Qdrant '{collection}': {total_chunks_upserted}")


if __name__ == "__main__":
    main()
