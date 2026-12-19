"""
Backfill volumes.is_indexed_in_qdrant (migration 0018) from what is REALLY stored in Qdrant, and make
books.is_indexed_in_qdrant mean "ALL volumes are indexed".

Run once after applying supabase/migrations/0018_volume_index_status.sql:
    python workers/importer/sync_qdrant_volume_status.py            # apply
    python workers/importer/sync_qdrant_volume_status.py --dry-run  # only print the changes
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from index_qdrant_vectors import (  # noqa: E402
    http_json,
    load_env_local,
    mark_book_qdrant_status,
    mark_volume_qdrant_status,
    sb_headers,
)


def fetch_all(sb_url: str, sb_key: str, path_and_query: str) -> list[dict]:
    rows: list[dict] = []
    offset = 0
    while True:
        _, page = http_json(
            f"{sb_url.rstrip('/')}/rest/v1/{path_and_query}&limit=1000&offset={offset}",
            "GET",
            headers=sb_headers(sb_key),
        )
        if not isinstance(page, list) or not page:
            break
        rows.extend(page)
        if len(page) < 1000:
            break
        offset += 1000
    return rows


def main():
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    repo_root = Path(__file__).resolve().parents[2]
    env = load_env_local(repo_root)
    sb_url = env.get("NEXT_PUBLIC_SUPABASE_URL", "").strip()
    sb_key = env.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    qdrant_url = env.get("QDRANT_URL", "").strip().rstrip("/")
    qdrant_key = env.get("QDRANT_API_KEY", "").strip()
    collection = env.get("QDRANT_COLLECTION", "funun_pages").strip()
    if not (sb_url and sb_key and qdrant_url and qdrant_key):
        print("Missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / QDRANT_URL / QDRANT_API_KEY")
        sys.exit(1)

    # 1) Which (book_id, volume_number) pairs really have vectors?
    indexed_pairs: set[tuple[str, int]] = set()
    offset = None
    scanned = 0
    print(f"[Sync] Scanning Qdrant '{collection}' ...")
    while True:
        body: dict = {"limit": 1000, "with_payload": ["book_id", "volume_number"], "with_vector": False}
        if offset is not None:
            body["offset"] = offset
        _, data = http_json(
            f"{qdrant_url}/collections/{collection}/points/scroll",
            "POST",
            headers={"api-key": qdrant_key},
            payload=body,
            timeout=90,
        )
        result = data.get("result") or {}
        pts = result.get("points") or []
        for pt in pts:
            pl = pt.get("payload") or {}
            if pl.get("book_id") is not None and pl.get("volume_number") is not None:
                indexed_pairs.add((str(pl["book_id"]), int(pl["volume_number"])))
        scanned += len(pts)
        offset = result.get("next_page_offset")
        if offset is None or not pts:
            break
    print(f"[Sync] {scanned:,} points -> {len(indexed_pairs)} indexed (book, volume) pairs")

    # 2) Volumes
    vols = fetch_all(
        sb_url, sb_key, "volumes?select=book_id,volume_number,is_indexed_in_qdrant,storage_path&order=book_id.asc,volume_number.asc"
    )
    changed_vols = 0
    book_vol_state: dict[str, list[bool]] = {}
    for v in vols:
        bid = str(v["book_id"])
        num = int(v["volume_number"])
        should = (bid, num) in indexed_pairs
        if v.get("storage_path"):
            book_vol_state.setdefault(bid, []).append(should)
        if bool(v.get("is_indexed_in_qdrant")) != should:
            changed_vols += 1
            print(f"  [volume] {bid} v{num} -> {should}")
            if not args.dry_run:
                mark_volume_qdrant_status(sb_url, sb_key, bid, num, should)

    # 3) Books: flag = ALL volumes indexed
    books = fetch_all(sb_url, sb_key, "books?select=id,slug,is_indexed_in_qdrant&publication_status=eq.published&order=id.asc")
    changed_books = 0
    for b in books:
        bid = str(b["id"])
        states = book_vol_state.get(bid, [])
        should = bool(states) and all(states)
        if bool(b.get("is_indexed_in_qdrant")) != should:
            changed_books += 1
            print(f"  [book]   {b.get('slug')} -> {should}")
            if not args.dry_run:
                mark_book_qdrant_status(sb_url, sb_key, bid, should)

    print(f"\n[Sync{' DRY-RUN' if args.dry_run else ''}] volumes changed: {changed_vols} | books changed: {changed_books}")


if __name__ == "__main__":
    main()
