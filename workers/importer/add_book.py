#!/usr/bin/env python3
"""
Funun AI - add ONE book (or a few) end to end, safely, with a clear progress report.

  python workers/importer/add_book.py <link | shamela id | slug> [...] [--budget 900] [--no-import] [--status]

What it does for every book you give it:
  1. Reads the Shamela id from whatever you paste: a shamela link (.../book/9059),
     a Funun link or slug (shamela-9059) or just the number (9059).
  2. IMPORT: if the book is not in Supabase yet (or has no volumes), imports all of its volumes from
     your local Shamela folder and uploads them (uses bulk_shamela_to_hf.py). Already-imported books are skipped.
  3. INDEX: embeds ONLY the volumes that are not indexed yet (Supabase flag + local checkpoint), using the
     dedicated indexing Gemini key, and stops cleanly when the daily chunk budget is reached.
  4. REPORT: volumes indexed / total and Qdrant points per volume, plus what is left.

Run it again the next day (the Gemini free quota resets) and it continues where it stopped.
Once a volume shows as indexed, the AI can answer from it straight away: nothing else to do.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import urllib.parse
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from index_qdrant_vectors import http_json, load_env_local, load_index_list, sb_headers  # noqa: E402


def parse_book_id(raw: str) -> int | None:
    """Accepts links, slugs or bare ids. Returns the Shamela numeric id."""
    text = urllib.parse.unquote(raw.strip())
    for pattern in (r"shamela-(\d+)", r"/book/(\d+)", r"[?&](?:id|book|book_id)=(\d+)", r"^(\d+)$"):
        m = re.search(pattern, text, flags=re.IGNORECASE)
        if m:
            return int(m.group(1))
    digits = re.findall(r"\d+", text)
    return int(digits[-1]) if len(digits) == 1 else None


def get_book(sb_url: str, sb_key: str, slug: str) -> dict | None:
    _, rows = http_json(
        f"{sb_url}/rest/v1/books?select=id,slug,title_ar&slug=eq.{urllib.parse.quote(slug)}&limit=1",
        "GET",
        headers=sb_headers(sb_key),
    )
    return rows[0] if isinstance(rows, list) and rows else None


def get_volumes(sb_url: str, sb_key: str, book_id: str) -> list[dict]:
    _, rows = http_json(
        f"{sb_url}/rest/v1/volumes?select=volume_number,storage_path,is_indexed_in_qdrant"
        f"&book_id=eq.{book_id}&order=volume_number.asc",
        "GET",
        headers=sb_headers(sb_key),
    )
    return rows if isinstance(rows, list) else []


def qdrant_count(env: dict, book_id: str, volume: int | None = None) -> int | None:
    url = env.get("QDRANT_URL", "").strip().rstrip("/")
    key = env.get("QDRANT_API_KEY", "").strip()
    collection = env.get("QDRANT_COLLECTION", "funun_pages").strip()
    if not url or not key:
        return None
    must = [{"key": "book_id", "match": {"value": book_id}}]
    if volume is not None:
        must.append({"key": "volume_number", "match": {"value": volume}})
    try:
        _, data = http_json(
            f"{url}/collections/{collection}/points/count",
            "POST",
            headers={"api-key": key},
            payload={"exact": True, "filter": {"must": must}},
        )
        return int(data["result"]["count"])
    except Exception:
        return None


def print_status(env: dict, sb_url: str, sb_key: str, slug: str) -> tuple[int, int]:
    book = get_book(sb_url, sb_key, slug)
    if not book:
        print(f"\n[{slug}] not imported yet.")
        return 0, 0
    vols = [v for v in get_volumes(sb_url, sb_key, book["id"]) if v.get("storage_path")]
    done = sum(1 for v in vols if v.get("is_indexed_in_qdrant"))
    print(f"\n=== {slug}: {book['title_ar']} ===")
    for v in vols:
        n = qdrant_count(env, book["id"], int(v["volume_number"]))
        mark = "indexed " if v.get("is_indexed_in_qdrant") else "WAITING "
        pts = "?" if n is None else str(n)
        print(f"   volume {int(v['volume_number']):>3}: {mark} ({pts} points in Qdrant)")
    total_pts = qdrant_count(env, book["id"])
    print(f"   -> {done} of {len(vols)} volumes indexed" + (f", {total_pts} points in total" if total_pts is not None else ""))
    if vols and done == len(vols):
        print("   -> COMPLETE: the AI can answer from this whole book now.")
    elif vols:
        print(f"   -> {len(vols) - done} volume(s) still waiting. Run this again after the Gemini quota resets "
              f"(midnight Pacific time) to continue.")
    return done, len(vols)


def print_list_status(sb_url: str, sb_key: str, slugs: list[str]) -> None:
    """One line per listed book: how many of its volumes are indexed."""
    complete = 0
    for n, slug in enumerate(slugs, start=1):
        book = get_book(sb_url, sb_key, slug)
        if not book:
            print(f"  {n:>2}. not in the library   {slug}")
            continue
        vols = [v for v in get_volumes(sb_url, sb_key, book["id"]) if v.get("storage_path")]
        done = sum(1 for v in vols if v.get("is_indexed_in_qdrant"))
        full = bool(vols) and done == len(vols)
        complete += full
        mark = "COMPLETE" if full else "started " if done else "waiting "
        print(f"  {n:>2}. {mark}  {done:>3} / {len(vols):<3} volumes   {book['title_ar']}")
    print(f"\n{complete} of {len(slugs)} books complete.")
    if complete < len(slugs):
        print("Run this again tomorrow to continue.")


def main() -> None:
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

    ap = argparse.ArgumentParser(description="Import (if needed) and index books one by one, with progress.")
    ap.add_argument("books", nargs="*", help="shamela link(s), slug(s) or numeric id(s)")
    ap.add_argument("--budget", type=int, default=900,
                    help="max chunks to embed in this run (free Gemini key allows ~1000 per day)")
    ap.add_argument("--no-import", action="store_true", help="never import, only index what is already imported")
    ap.add_argument("--no-index", action="store_true", help="only import, do not index")
    ap.add_argument("--status", action="store_true", help="only show progress, change nothing")
    ap.add_argument("--paid", action="store_true",
                    help="index ONE book on the billed key (GEMINI_PAID_API_KEY); asks before spending")
    ap.add_argument("--list", action="store_true",
                    help="continue the books of index_list.txt without asking (2_Index_Books.bat)")
    args = ap.parse_args()

    raw_inputs = list(args.books)
    if not raw_inputs and not args.list:
        print("Press Enter to continue the books of index_list.txt, or paste a book link / Shamela id\n"
              "(one per line, empty line to start):")
        while True:
            line = input("> ").strip()
            if not line:
                break
            raw_inputs.append(line)

    # Nothing pasted: the listed books, in their order (all are already in the library)
    listed = load_index_list()
    from_list = not raw_inputs

    ids: list[int] = []
    others: list[str] = []  # listed books with no Shamela id (already in the library)
    for raw in raw_inputs:
        name = raw.strip().lower()
        if name in listed and not name.startswith("shamela-"):
            others.append(name)
            continue
        bid = parse_book_id(raw)
        if bid is None:
            print(f"[Skip] Could not find a book id in: {raw}")
        elif bid not in ids:
            ids.append(bid)
    if not ids and not others and not (from_list and listed):
        print("Nothing to do.")
        return
    if args.paid and len(ids) + len(others) != 1:
        print("--paid works for one book at a time.")
        return

    repo_root = HERE.parents[1]
    env = load_env_local(repo_root)
    sb_url = env.get("NEXT_PUBLIC_SUPABASE_URL", "").strip().rstrip("/")
    sb_key = env.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not sb_url or not sb_key:
        print("ERROR: NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing in .env.local")
        sys.exit(1)

    slugs = listed if from_list else [f"shamela-{i}" for i in ids] + others

    if args.status and from_list:
        print_list_status(sb_url, sb_key, slugs)
        return
    if args.status:
        for slug in slugs:
            print_status(env, sb_url, sb_key, slug)
        return

    # 1) IMPORT whatever is missing
    if not args.no_import and not from_list:
        for bid in ids:
            slug = f"shamela-{bid}"
            book = get_book(sb_url, sb_key, slug)
            has_vols = bool(book) and any(v.get("storage_path") for v in get_volumes(sb_url, sb_key, book["id"]))
            if has_vols:
                print(f"[Import] {slug} is already imported - skipping the import step.")
                continue
            print(f"[Import] {slug} not found in the library - importing all volumes from your Shamela folder...")
            cmd = [sys.executable, "-I", str(HERE / "bulk_shamela_to_hf.py"), "--book-ids", str(bid)]
            rc = subprocess.call(cmd, cwd=str(repo_root))
            if rc != 0:
                print(f"[Import] FAILED for {slug} (exit code {rc}). Not indexing it.")
                ids = [i for i in ids if i != bid]
        slugs = [f"shamela-{i}" for i in ids] + others

    # 2) INDEX only the volumes that are still waiting (shared daily budget for all books)
    if not args.no_index and slugs:
        cmd = [sys.executable, "-I", str(HERE / "index_qdrant_vectors.py"), "--book",
               *slugs, "--resume"]
        if args.paid:
            cmd.append("--paid")  # no daily budget: the whole book, after a "yes"
            print("\n[Index] Embedding the waiting volumes on the PAID key...")
        else:
            cmd += ["--max-chunks-per-run", str(max(50, args.budget))]
            print(f"\n[Index] Embedding the waiting volumes (budget {args.budget} chunks)...")
        subprocess.call(cmd, cwd=str(repo_root))

    # 3) REPORT
    print("\n================ PROGRESS ================")
    if from_list:
        print_list_status(sb_url, sb_key, slugs)
        return
    for slug in slugs:
        print_status(env, sb_url, sb_key, slug)


if __name__ == "__main__":
    main()
