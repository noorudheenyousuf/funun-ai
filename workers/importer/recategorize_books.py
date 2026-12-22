"""
One-time (re-runnable) re-categorisation of EXISTING books using the explicit Shamela map (category_map.py).

    python workers/importer/recategorize_books.py --dry-run     # writes recategorize_report.csv, changes nothing
    python workers/importer/recategorize_books.py --apply       # applies the (reviewed) changes

Safety
- Only books named shamela-<id> are considered; the true category comes from Shamela master.db.
- Books with books.category_locked = true (moved manually by the admin) are skipped, unless --include-locked.
- After moving a book, its Qdrant points get the new category_id (no re-embedding), so category-scoped
  search stays correct. Old categories that are not Shamela categories and are now empty are deleted.
- Only rows whose category would actually change are listed / written.
"""
from __future__ import annotations

import argparse
import csv
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from category_map import NEEDS_REVIEW_SLUG, SHAMELA_CATEGORY_MAP, map_shamela_category  # noqa: E402
from index_qdrant_vectors import http_json, load_env_local, sb_headers  # noqa: E402


def fetch_all(sb_url: str, sb_key: str, query: str) -> list[dict]:
    rows: list[dict] = []
    offset = 0
    while True:
        _, page = http_json(
            f"{sb_url.rstrip('/')}/rest/v1/{query}&limit=1000&offset={offset}", "GET", headers=sb_headers(sb_key)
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
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--dry-run", action="store_true")
    g.add_argument("--apply", action="store_true")
    ap.add_argument("--include-locked", action="store_true", help="also re-categorise admin-locked books")
    ap.add_argument("--master-db", default="D:/shamela5/database/master.db")
    ap.add_argument("--report", default="recategorize_report.csv")
    args = ap.parse_args()

    env = load_env_local(Path(__file__).resolve().parents[2])
    sb_url = env.get("NEXT_PUBLIC_SUPABASE_URL", "").strip()
    sb_key = env.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not (sb_url and sb_key):
        print("Missing Supabase env vars")
        sys.exit(1)

    cats = fetch_all(sb_url, sb_key, "categories?select=id,slug,name_ar&order=id.asc")
    id_by_slug = {c["slug"]: c["id"] for c in cats}
    slug_by_id = {c["id"]: c["slug"] for c in cats}

    # category_locked may not exist yet (migration 0018)
    try:
        books = fetch_all(sb_url, sb_key, "books?select=id,slug,title_ar,category_id,category_locked&order=id.asc")
        has_lock = True
    except Exception:
        books = fetch_all(sb_url, sb_key, "books?select=id,slug,title_ar,category_id&order=id.asc")
        has_lock = False

    conn = sqlite3.connect(f"file:{args.master_db}?mode=ro", uri=True)
    shamela_cat = {
        int(bid): name
        for bid, name in conn.execute(
            "SELECT b.book_id, c.category_name FROM book b LEFT JOIN category c ON c.category_id = b.book_category"
        )
    }
    conn.close()

    changes = []
    skipped_locked = 0
    for b in books:
        slug = str(b.get("slug") or "")
        if not slug.startswith("shamela-") or not slug[8:].isdigit():
            continue
        if has_lock and b.get("category_locked") and not args.include_locked:
            skipped_locked += 1
            continue
        sh_name = shamela_cat.get(int(slug[8:]))
        if sh_name is None:
            continue
        target_slug, _madhhab = map_shamela_category(sh_name)
        target_id = id_by_slug.get(target_slug)
        if not target_id:
            print(f"[WARN] target category '{target_slug}' missing in Supabase (run migration 0018) for {slug}")
            continue
        if target_id != b.get("category_id"):
            changes.append((b, sh_name, slug_by_id.get(b.get("category_id"), "?"), target_slug, target_id))

    with open(args.report, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["slug", "title_ar", "shamela_category", "current_slug", "new_slug"])
        for b, sh, cur, new, _ in changes:
            w.writerow([b["slug"], b["title_ar"], sh, cur, new])

    summary: dict[tuple[str, str], int] = {}
    for _, _, cur, new, _ in changes:
        summary[(cur, new)] = summary.get((cur, new), 0) + 1
    print(f"Books considered: {len(books)} | locked/skipped: {skipped_locked} | would change: {len(changes)}")
    for (cur, new), n in sorted(summary.items(), key=lambda kv: -kv[1]):
        print(f"  {cur:>18} -> {new:<18} {n}")
    print(f"Report written: {Path(args.report).resolve()}")

    if args.dry_run:
        print("Dry run only. Review the CSV, then run with --apply.")
        return

    qd_url = env.get("QDRANT_URL", "").strip().rstrip("/")
    qd_key = env.get("QDRANT_API_KEY", "").strip()
    collection = env.get("QDRANT_COLLECTION", "funun_pages").strip()

    ok = 0
    qd_ok = 0
    for b, _sh, _cur, _new, target_id in changes:
        try:
            http_json(
                f"{sb_url.rstrip('/')}/rest/v1/books?id=eq.{b['id']}",
                "PATCH",
                headers={**sb_headers(sb_key), "Prefer": "return=minimal"},
                payload={"category_id": target_id},
            )
            ok += 1
        except Exception as e:
            print(f"  [FAIL] {b['slug']}: {e}")
            continue
        if qd_url and qd_key:
            try:
                http_json(
                    f"{qd_url}/collections/{collection}/points/payload?wait=true",
                    "POST",
                    headers={"api-key": qd_key},
                    payload={
                        "payload": {"category_id": target_id},
                        "filter": {"must": [{"key": "book_id", "match": {"value": b["id"]}}]},
                    },
                )
                qd_ok += 1
            except Exception as e:
                print(f"  [QDRANT FAIL] {b['slug']}: {e}")
    print(f"Applied {ok}/{len(changes)} changes. Qdrant category_id updated for {qd_ok}.")

    # Delete old grouped categories that are not Shamela categories and have no books left.
    keep = {slug for slug, _ in SHAMELA_CATEGORY_MAP.values()} | {NEEDS_REVIEW_SLUG}
    used = {b["category_id"] for b in fetch_all(sb_url, sb_key, "books?select=category_id&order=id.asc") if b.get("category_id")}
    for c in cats:
        if c["slug"] not in keep and c["id"] not in used:
            try:
                http_json(
                    f"{sb_url.rstrip('/')}/rest/v1/categories?id=eq.{c['id']}",
                    "DELETE",
                    headers={**sb_headers(sb_key), "Prefer": "return=minimal"},
                )
                print(f"  removed empty old category '{c['slug']}'")
            except Exception as e:
                print(f"  [FAIL delete] {c['slug']}: {e}")
    print("Admin edits show in the catalog within ~10 min (cache) or on next redeploy.")

if __name__ == "__main__":
    main()
