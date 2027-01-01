#!/usr/bin/env python3
"""
FUNUN AI (فنون AI) — Bulk Shamela 5 -> HuggingFace Free Storage Uploader
Hosts up to 20,000+ classical Arabic books at ₹0 cost:
  - Supabase PostgreSQL stores ONLY lightweight metadata (books + editions + volumes: ~1 KB/book!)
  - HuggingFace Dataset stores gzip-compressed (.json.gz) volume files (80%+ smaller, 100+ GB Free CDN)
  - Zero rows added to Supabase `pages` or `text_blocks`!

Usage:
  python workers/importer/bulk_shamela_to_hf.py --limit 20 --resume
  python workers/importer/bulk_shamela_to_hf.py --book-ids 100 200 300 --resume
  python workers/importer/bulk_shamela_to_hf.py --all      (this is what 1_Import_Books.bat runs)
"""

import argparse
import gzip
import json
import os
import socket
import sqlite3
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

# Force IPv4 on Windows to prevent 45s IPv6 DNS stalls
_orig_getaddrinfo = socket.getaddrinfo


sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from category_map import NEEDS_REVIEW_SLUG, map_shamela_category  # noqa: E402

def _ipv4_getaddrinfo(host, port, family=0, type=0, proto=0, flags=0):
    try:
        return _orig_getaddrinfo(host, port, socket.AF_INET, type, proto, flags)
    except socket.gaierror:
        return _orig_getaddrinfo(host, port, family, type, proto, flags)


socket.getaddrinfo = _ipv4_getaddrinfo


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


def sb_request(sb_url: str, sb_key: str, path: str, method: str = "GET", payload=None, prefer: str = None):
    url = f"{sb_url.rstrip('/')}/rest/v1/{path.lstrip('/')}"
    headers = {
        "apikey": sb_key,
        "Accept": "application/json",
        "User-Agent": "FununAI-HFBulkUploader/1.0",
    }
    if not sb_key.startswith("sb_secret_"):
        headers["Authorization"] = f"Bearer {sb_key}"
    if prefer:
        headers["Prefer"] = prefer
    data = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(payload).encode("utf-8")

    last_err = None
    for attempt in range(1, 6):
        try:
            req = urllib.request.Request(url, data=data, headers=headers, method=method)
            with urllib.request.urlopen(req, timeout=45) as resp:
                raw = resp.read().decode("utf-8")
                return json.loads(raw) if raw.strip() else []
        except Exception as e:
            last_err = e
            time.sleep(2 * attempt)
    raise last_err


def find_shamela_book_db(shamela_root: Path, book_id: int) -> Path | None:
    bucket = str(book_id % 1000).zfill(3)
    candidates = [
        shamela_root / "database" / "book" / bucket / f"{book_id}.db",
        shamela_root / "database" / "book" / str(book_id % 1000) / f"{book_id}.db",
    ]
    for c in candidates:
        if c.exists():
            return c
    matches = list((shamela_root / "database" / "book").glob(f"*/{book_id}.db"))
    return matches[0] if matches else None


def start_lucene_reader(shamela_root: Path):
    import jpype

    jre_root = shamela_root / "app" / "win" / "64" / "jre"
    jvm_candidates = sorted(jre_root.glob("*/bin/server/jvm.dll"), reverse=True) or sorted(
        (shamela_root / "app").rglob("jvm.dll"), reverse=True
    )
    if not jvm_candidates:
        raise RuntimeError(f"Could not find bundled jvm.dll under {jre_root}")

    lucene_root = shamela_root / "app" / "lucene"
    lucene_dirs = sorted(
        [d for d in lucene_root.iterdir() if d.is_dir() and list(d.glob("*.jar"))],
        key=lambda p: p.name,
        reverse=True,
    )
    if not lucene_dirs:
        raise RuntimeError(f"No Lucene jars found under {lucene_root}")

    jars = [str(j) for j in lucene_dirs[0].glob("*.jar")]
    if not jpype.isJVMStarted():
        jpype.startJVM(str(jvm_candidates[0]), classpath=jars)

    Paths = jpype.JClass("java.nio.file.Paths")
    FSDirectory = jpype.JClass("org.apache.lucene.store.FSDirectory")
    DirectoryReader = jpype.JClass("org.apache.lucene.index.DirectoryReader")
    IndexSearcher = jpype.JClass("org.apache.lucene.search.IndexSearcher")
    Term = jpype.JClass("org.apache.lucene.index.Term")
    TermQuery = jpype.JClass("org.apache.lucene.search.TermQuery")

    page_store = shamela_root / "database" / "store" / "page"
    page_reader = DirectoryReader.open(FSDirectory.open(Paths.get(str(page_store))))
    page_searcher = IndexSearcher(page_reader)

    title_store = shamela_root / "database" / "store" / "title"
    title_searcher = None
    if title_store.exists():
        title_reader = DirectoryReader.open(FSDirectory.open(Paths.get(str(title_store))))
        title_searcher = IndexSearcher(title_reader)

    def fetch_page_body(book_id: int, page_id: int) -> str:
        q = TermQuery(Term("id", f"{book_id}-{page_id}"))
        top = page_searcher.search(q, 1)
        if top.scoreDocs and len(top.scoreDocs) > 0:
            doc = page_searcher.storedFields().document(top.scoreDocs[0].doc)
            val = doc.get("body")
            return str(val) if val else ""
        return ""

    def fetch_title_body(book_id: int, title_id: int) -> str:
        if not title_searcher:
            return ""
        q = TermQuery(Term("id", f"{book_id}-{title_id}"))
        top = title_searcher.search(q, 1)
        if top.scoreDocs and len(top.scoreDocs) > 0:
            doc = title_searcher.storedFields().document(top.scoreDocs[0].doc)
            val = doc.get("body")
            return str(val).strip() if val else ""
        return ""

    return fetch_page_body, fetch_title_body


def sync_book_sections(
    sb_url: str,
    sb_key: str,
    shamela_root: Path,
    book_id: int,
    book_uuid: str,
    edition_uuid: str,
    fetch_title_body,
    skip_if_exists: bool = True,
) -> int:
    if skip_if_exists:
        existing = sb_request(
            sb_url, sb_key, f"book_sections?select=id&edition_id=eq.{edition_uuid}&limit=1"
        )
        if existing:
            return 0

    db_path = find_shamela_book_db(shamela_root, book_id)
    if not db_path:
        return 0

    conn = sqlite3.connect(str(db_path))
    cur = conn.cursor()
    page_rows = cur.execute("SELECT id FROM page ORDER BY id ASC").fetchall()
    page_id_to_seq = {int(pid): idx for idx, (pid,) in enumerate(page_rows, start=1)}

    try:
        title_rows = cur.execute("SELECT id, page, parent FROM title ORDER BY id ASC").fetchall()
    except Exception:
        title_rows = []
    conn.close()

    if not title_rows:
        return 0

    # Smart Tafsir Surah filtering: if a book has > 600 TOC entries (e.g. 6,344 Ayah rows in Jalalayn),
    # keep clean top-level chapters (parent == 0) so all 114 Surahs show cleanly without clutter.
    selected_rows = title_rows
    if len(title_rows) > 600:
        top_level = [r for r in title_rows if not r[2] or int(r[2]) == 0]
        if len(top_level) >= 5:
            selected_rows = top_level[:600]
        else:
            top_ids = {int(r[0]) for r in top_level}
            lvl2 = [r for r in title_rows if (not r[2] or int(r[2]) == 0 or int(r[2]) in top_ids)]
            selected_rows = lvl2[:600]

    # Build clean section payload
    section_payloads = []
    for sort_idx, (tid, page_ref, parent_ref) in enumerate(selected_rows, start=1):
        title_ar = fetch_title_body(book_id, int(tid))
        if not title_ar:
            continue
        seq_page = page_id_to_seq.get(int(page_ref or 0), 1)
        level = 1 if (not parent_ref or int(parent_ref) == 0) else 2
        section_payloads.append(
            {
                "book_id": book_uuid,
                "edition_id": edition_uuid,
                "title_ar": title_ar[:300],
                "title_en": "",
                "section_level": level,
                "sort_order": sort_idx,
                "start_page_number": max(1, seq_page),
            }
        )

    if not section_payloads:
        return 0

    # Batch insert 100 chapters per request
    for i in range(0, len(section_payloads), 100):
        chunk = section_payloads[i : i + 100]
        sb_request(sb_url, sb_key, "book_sections", method="POST", payload=chunk)

    return len(section_payloads)


def extract_book_volumes_to_gzip(
    shamela_root: Path,
    book_id: int,
    slug: str,
    fetch_page_body,
    staging_dir: Path,
) -> list[dict]:
    db_path = find_shamela_book_db(shamela_root, book_id)
    if not db_path:
        return []

    conn = sqlite3.connect(str(db_path))
    cur = conn.cursor()
    rows = cur.execute("SELECT id, part, page FROM page ORDER BY id ASC").fetchall()
    conn.close()
    if not rows:
        return []

    # Group pages by volume (part)
    vol_order: list[str] = []
    vol_pages: dict[str, list[tuple[int, int, str]]] = {}
    seq_page = 0
    for pid, part_raw, printed_page in rows:
        seq_page += 1
        part_label = str(part_raw or "1").strip() or "1"
        if part_label not in vol_pages:
            vol_order.append(part_label)
            vol_pages[part_label] = []
        body = fetch_page_body(book_id, pid)
        if body:
            vol_pages[part_label].append((seq_page, int(printed_page or seq_page), body))

    book_dir = staging_dir / "books" / slug
    book_dir.mkdir(parents=True, exist_ok=True)

    volume_meta = []
    for v_idx, part_label in enumerate(vol_order, start=1):
        entries = vol_pages[part_label]
        if not entries:
            continue
        start_p = entries[0][0]
        end_p = entries[-1][0]
        pages_dict = {str(p_num): text for (p_num, _printed, text) in entries}

        payload = {
            "book_slug": slug,
            "volume_number": v_idx,
            "pages": pages_dict,
        }
        gz_bytes = gzip.compress(
            json.dumps(payload, ensure_ascii=False).encode("utf-8"), compresslevel=9
        )
        rel_path = f"books/{slug}/vol-{v_idx}.json.gz"
        out_file = staging_dir / rel_path
        out_file.write_bytes(gz_bytes)

        volume_meta.append(
            {
                "volume_number": v_idx,
                "volume_label": part_label,
                "title_ar": f"الجزء {part_label}",
                "start_page": start_p,
                "end_page": end_p,
                "total_pages": len(entries),
                "storage_path": rel_path,
                "compressed_bytes": len(gz_bytes),
            }
        )

    return volume_meta


def map_shamela_category_and_madhhab(
    shamela_cat_name: str, sb_cat_by_slug: dict[str, str], fallback_cat_id: str | None
) -> tuple[str | None, str]:
    """Explicit Shamela-category -> Funun-category map (see category_map.py). Unknown -> needs-review."""
    slug, madhhab = map_shamela_category(shamela_cat_name)
    return sb_cat_by_slug.get(slug) or sb_cat_by_slug.get(NEEDS_REVIEW_SLUG) or fallback_cat_id, madhhab


def upsert_author_and_link(
    sb_url: str,
    sb_key: str,
    book_uuid: str,
    author_id: int | None,
    author_name: str | None,
    death_hijri: int | None,
    madhhab: str,
    author_cache: dict[int, str],
):
    if not author_id or not author_name or not str(author_name).strip():
        return

    name_clean = str(author_name).strip()
    author_uuid = author_cache.get(author_id)

    if not author_uuid:
        by_name = sb_request(
            sb_url,
            sb_key,
            f"authors?select=id&name_ar=eq.{urllib.parse.quote(name_clean)}&limit=1",
        )
        if by_name:
            author_uuid = by_name[0]["id"]
        else:
            d_val = (
                int(death_hijri)
                if death_hijri and str(death_hijri).isdigit() and int(death_hijri) > 0
                else None
            )
            created = sb_request(
                sb_url,
                sb_key,
                "authors",
                method="POST",
                prefer="return=representation",
                payload={
                    "name_ar": name_clean,
                    "name_en": name_clean,
                    "death_year_hijri": d_val,
                    "madhhab": madhhab,
                },
            )
            author_uuid = created[0]["id"]
        author_cache[author_id] = author_uuid

    # Link book <-> author (idempotent)
    existing_link = sb_request(
        sb_url,
        sb_key,
        f"book_authors?select=book_id&book_id=eq.{book_uuid}&author_id=eq.{author_uuid}",
    )
    if not existing_link:
        sb_request(
            sb_url,
            sb_key,
            "book_authors",
            method="POST",
            payload={
                "book_id": book_uuid,
                "author_id": author_uuid,
                "author_order": 1,
                "contribution_role": "author",
            },
        )


def upsert_book_metadata_only(
    sb_url: str,
    sb_key: str,
    book_id: int,
    title_ar: str,
    category_id: str | None,
    madhhab: str,
    volumes_meta: list[dict],
) -> str:
    slug = f"shamela-{book_id}"
    total_vols = max(1, len(volumes_meta))

    existing = sb_request(sb_url, sb_key, f"books?select=id&slug=eq.{slug}")
    if existing:
        book_uuid = existing[0]["id"]
        patch_payload = {
            "category_id": category_id,
            "madhhab": madhhab,
            "publication_status": "published",
        }
        if volumes_meta:
            patch_payload["total_volumes"] = total_vols
        sb_request(
            sb_url,
            sb_key,
            f"books?id=eq.{book_uuid}",
            method="PATCH",
            payload=patch_payload,
        )
    else:
        created = sb_request(
            sb_url,
            sb_key,
            "books?on_conflict=slug",
            method="POST",
            prefer="resolution=merge-duplicates,return=representation",
            payload={
                "slug": slug,
                "title_ar": title_ar,
                "title_en": title_ar,
                "category_id": category_id,
                "madhhab": madhhab,
                "language": "ar",
                "original_source": "shamela",
                "external_source_id": str(book_id),
                "copyright_status": "open_waqf",
                "publication_status": "published",
                "total_volumes": total_vols,
            },
        )
        book_uuid = created[0]["id"]

    if not volumes_meta:
        return book_uuid

    # Upsert default edition
    editions = sb_request(sb_url, sb_key, f"book_editions?select=id&book_id=eq.{book_uuid}&limit=1")
    if editions:
        edition_uuid = editions[0]["id"]
    else:
        ed = sb_request(
            sb_url,
            sb_key,
            "book_editions",
            method="POST",
            prefer="return=representation",
            payload={
                "book_id": book_uuid,
                "edition_name_ar": "نسخة الشاملة",
                "is_default": True,
                "total_volumes": total_vols,
            },
        )
        edition_uuid = ed[0]["id"]

    # Upsert volumes with storage_path pointing to HuggingFace .json.gz
    for v in volumes_meta:
        sb_request(
            sb_url,
            sb_key,
            "volumes?on_conflict=edition_id,volume_number",
            method="POST",
            prefer="resolution=merge-duplicates",
            payload={
                "book_id": book_uuid,
                "edition_id": edition_uuid,
                "volume_number": v["volume_number"],
                "volume_label": v["volume_label"],
                "title_ar": v["title_ar"],
                "start_page": v["start_page"],
                "end_page": v["end_page"],
                "total_pages": v["total_pages"],
                "storage_path": v["storage_path"],
                "compressed_bytes": v["compressed_bytes"],
            },
        )
    return book_uuid


# After the books of priority_books.txt, --priority takes one book of each of these in turn
PRIORITY_CATEGORIES = [
    "التفسير", "كتب السنة", "شروح الحديث", "الفقه الشافعي", "الفقه الحنفي", "الفقه المالكي", "الفقه الحنبلي",
    "أصول الفقه", "العقيدة", "النحو والصرف", "كتب اللغة", "الغريب والمعاجم", "علوم القرآن وأصول التفسير",
    "علوم الحديث", "الرقائق والآداب والأذكار", "السيرة النبوية", "الفقه العام", "التراجم والطبقات", "التاريخ",
]


def priority_order(ids: list[int], cur, list_path: Path) -> list[int]:
    """The listed books first, then the main disciplines in turns, then everything else."""
    listed: list[int] = []
    for line in list_path.read_text(encoding="utf-8").splitlines():
        word = line.split("#", 1)[0].strip()
        if word.isdigit():
            listed.append(int(word))
    left = set(ids)
    first = [i for i in dict.fromkeys(listed) if i in left]
    left.difference_update(first)
    category_of = dict(
        cur.execute(
            "SELECT b.book_id, c.category_name FROM book b LEFT JOIN category c ON c.category_id = b.book_category"
        ).fetchall()
    )
    queues = [sorted(i for i in left if str(category_of.get(i) or "").strip() == name) for name in PRIORITY_CATEGORIES]
    turns: list[int] = []
    for n in range(max((len(q) for q in queues), default=0)):
        turns.extend(q[n] for q in queues if n < len(q))
    left.difference_update(turns)
    return first + turns + sorted(left)


def upload_staging_to_hf(staging_dir: Path, repo_id: str, hf_token: str):
    try:
        from huggingface_hub import HfApi
    except ImportError:
        print(
            "\n[Note] 'huggingface_hub' is not installed yet.\n"
            "Install it once with:  pip install huggingface_hub\n"
            f"Or upload manually:    hf upload {repo_id} {staging_dir} . --repo-type dataset"
        )
        return False

    api = HfApi(token=hf_token)
    print(f"[HuggingFace] Uploading compressed books folder to dataset '{repo_id}'...")
    api.upload_folder(
        folder_path=str(staging_dir),
        repo_id=repo_id,
        repo_type="dataset",
        commit_message="Upload compressed Funun AI library books (.json.gz)",
    )
    print("[HuggingFace] Upload complete!")
    return True


def library_shamela_ids(sb_url: str, sb_key: str) -> set[int]:
    """Shamela ids of the books that already have volumes in the library."""
    ids: set[int] = set()
    offset = 0
    while True:
        rows = sb_request(
            sb_url, sb_key,
            f"books?select=slug,book_editions!inner(volumes!inner(id))&slug=like.shamela-*&order=slug.asc&limit=1000&offset={offset}",
        )
        if rows is None:
            sys.exit("ERROR: could not read the books already in the library; nothing was imported.")
        ids.update(int(r["slug"][8:]) for r in rows if r["slug"][8:].isdigit())
        if len(rows) < 1000:
            return ids
        offset += 1000


def main():
    parser = argparse.ArgumentParser(description="Bulk Shamela 5 -> HuggingFace Free Storage Uploader")
    parser.add_argument("--book-ids", type=int, nargs="*", default=None, help="Specific Shamela book IDs")
    parser.add_argument("--limit", type=int, default=20, help="Number of books to process in this batch (default 20)")
    parser.add_argument("--all", action="store_true", help="Process all Shamela books")
    parser.add_argument("--priority", action="store_true", help="Important books first (priority_books.txt)")
    parser.add_argument("--resume", action="store_true", help="Skip already-uploaded books")
    parser.add_argument("--stage-only", action="store_true", help="Compress & update DB without HF upload")
    parser.add_argument(
        "--sync-metadata-only",
        action="store_true",
        help="Sync real Categories, Madhhabs, and Authors for all already-uploaded books without re-uploading to HF",
    )
    parser.add_argument(
        "--sync-toc-only",
        action="store_true",
        help="Backfill Chapters (book_sections) for all books that don't have chapters yet",
    )
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parents[2]
    env = load_env_local(repo_root)

    shamela_root = Path(env.get("SHAMELA_ROOT", r"D:\shamela"))
    sb_url = env.get("NEXT_PUBLIC_SUPABASE_URL", "").strip()
    sb_key = env.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    hf_repo = env.get("HF_DATASET_REPO", "").strip()
    hf_token = env.get("HF_TOKEN", "").strip()

    if not sb_url or not sb_key:
        print("ERROR: NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required in .env.local")
        sys.exit(1)

    master_db = shamela_root / "database" / "master.db"
    if not master_db.exists():
        print(f"ERROR: Shamela master.db not found at {master_db}")
        print("Is Shamela in another folder? Put SHAMELA_ROOT=<that folder> in .env.local")
        sys.exit(1)

    # Fetch all 10 Funun AI disciplines from Supabase
    cats = sb_request(sb_url, sb_key, "categories?select=id,slug")
    sb_cat_by_slug = {c["slug"]: c["id"] for c in (cats or []) if c.get("slug")}
    default_cat_id = sb_cat_by_slug.get("other-sciences") or (cats[0]["id"] if cats else None)

    conn = sqlite3.connect(str(master_db))
    cur = conn.cursor()

    def load_book_meta_rows(id_list: list[int]) -> list[tuple]:
        out = []
        for chunk_start in range(0, len(id_list), 500):
            chunk = id_list[chunk_start : chunk_start + 500]
            placeholders = ",".join("?" for _ in chunk)
            out.extend(
                cur.execute(
                    f"""
                    SELECT b.book_id, b.book_name, c.category_name, b.main_author, a.author_name, a.death_number
                    FROM book b
                    LEFT JOIN category c ON c.category_id = b.book_category
                    LEFT JOIN author a ON a.author_id = b.main_author
                    WHERE b.book_id IN ({placeholders})
                    ORDER BY b.book_id ASC
                    """,
                    chunk,
                ).fetchall()
            )
        return out

    if args.sync_metadata_only or args.sync_toc_only:
        # Load every shamela-* book currently in Supabase
        sb_books = sb_request(sb_url, sb_key, "books?select=id,slug&slug=like.shamela-*&limit=25000")
        sb_ids = []
        sb_book_uuid_by_bid = {}
        for b in sb_books or []:
            s = str(b.get("slug") or "")
            if s.startswith("shamela-") and s[8:].isdigit():
                bid_int = int(s[8:])
                sb_ids.append(bid_int)
                sb_book_uuid_by_bid[bid_int] = b["id"]
        rows = load_book_meta_rows(sorted(set(sb_ids)))
    elif args.book_ids:
        rows = load_book_meta_rows(args.book_ids)
    else:
        # Automatically discover all books actually downloaded on disk in database/book/*/*.db
        local_dbs = sorted((shamela_root / "database" / "book").glob("*/*.db"))
        local_ids = [int(p.stem) for p in local_dbs if p.stem.isdigit()]
        # Only books that are not in the library yet; --limit counts new books
        have = library_shamela_ids(sb_url, sb_key)
        local_ids = [i for i in local_ids if i not in have]
        if args.priority:
            local_ids = priority_order(local_ids, cur, Path(__file__).with_name("priority_books.txt"))
        if not args.all:
            local_ids = local_ids[: int(args.limit)]
        print(f"{len(local_ids)} new book(s) to import ({len(have)} already in the library).")
        rows = load_book_meta_rows(local_ids) if local_ids else []
        if args.priority:
            place = {bid: n for n, bid in enumerate(local_ids)}
            rows.sort(key=lambda r: place[r[0]])
    conn.close()

    author_cache: dict[int, str] = {}

    if args.sync_metadata_only:
        print(f"Syncing real Categories, Madhhabs, and Authors for {len(rows)} books...")
        synced = 0
        for bid, title_ar, cat_name, auth_id, auth_name, death_hijri in rows:
            cat_uuid, madhhab = map_shamela_category_and_madhhab(
                str(cat_name or ""), sb_cat_by_slug, default_cat_id
            )
            book_uuid = upsert_book_metadata_only(
                sb_url, sb_key, bid, str(title_ar or f"shamela-{bid}"), cat_uuid, madhhab, []
            )
            upsert_author_and_link(
                sb_url, sb_key, book_uuid, auth_id, auth_name, death_hijri, madhhab, author_cache
            )
            synced += 1
            print(f"  [{synced}/{len(rows)}] shamela-{bid} -> {cat_name} ({madhhab}) | {auth_name}")
        print(f"\nMetadata sync complete for {synced} books!")
        return

    if args.sync_toc_only:
        print(f"Syncing Chapters (book_sections) for {len(rows)} books...")
        _, fetch_title_body = start_lucene_reader(shamela_root)
        total_added = 0
        for idx, (bid, title_ar, *_rest) in enumerate(rows, start=1):
            book_uuid = sb_book_uuid_by_bid.get(int(bid))
            if not book_uuid:
                continue
            eds = sb_request(sb_url, sb_key, f"book_editions?select=id&book_id=eq.{book_uuid}&limit=1")
            if not eds:
                continue
            edition_uuid = eds[0]["id"]
            added = sync_book_sections(
                sb_url, sb_key, shamela_root, int(bid), book_uuid, edition_uuid, fetch_title_body, skip_if_exists=True
            )
            total_added += added
            if added > 0:
                print(f"  [{idx}/{len(rows)}] shamela-{bid} -> +{added} chapters ({title_ar})")
            else:
                print(f"  [{idx}/{len(rows)}] shamela-{bid} -> already has chapters (skipped)")
        print(f"\nChapters sync complete! Total new chapters added: {total_added}")
        return

    checkpoint_path = repo_root / "workers" / "importer" / ".hf_uploaded_books.json"
    done_ids: set[int] = set()
    if args.resume and checkpoint_path.exists():
        try:
            done_ids = set(json.loads(checkpoint_path.read_text(encoding="utf-8")))
        except Exception:
            done_ids = set()

    staging_dir = repo_root / "workers" / "importer" / "hf_staging"
    staging_dir.mkdir(parents=True, exist_ok=True)

    if rows:
        fetch_page_body, fetch_title_body = start_lucene_reader(shamela_root)
    processed = 0
    added: list[str] = []
    no_text: list[str] = []

    for bid, title_ar, cat_name, auth_id, auth_name, death_hijri in rows:
        if bid in done_ids:
            continue
        slug = f"shamela-{bid}"
        vols = extract_book_volumes_to_gzip(shamela_root, bid, slug, fetch_page_body, staging_dir)
        if not vols:
            no_text.append(f"{slug}  {title_ar}")
            continue

        cat_uuid, madhhab = map_shamela_category_and_madhhab(
            str(cat_name or ""), sb_cat_by_slug, default_cat_id
        )
        book_uuid = upsert_book_metadata_only(
            sb_url, sb_key, bid, str(title_ar or slug), cat_uuid, madhhab, vols
        )
        upsert_author_and_link(
            sb_url, sb_key, book_uuid, auth_id, auth_name, death_hijri, madhhab, author_cache
        )
        eds = sb_request(sb_url, sb_key, f"book_editions?select=id&book_id=eq.{book_uuid}&limit=1")
        if eds:
            sync_book_sections(
                sb_url, sb_key, shamela_root, int(bid), book_uuid, eds[0]["id"], fetch_title_body, skip_if_exists=True
            )
        done_ids.add(bid)
        processed += 1
        added.append(f"{slug}  {title_ar}")
        total_kb = sum(v["compressed_bytes"] for v in vols) / 1024.0
        print(
            f"  [{processed}] {slug} ({len(vols)} vols, {total_kb:.1f} KB) | {cat_name} | {auth_name}"
        )

        if processed % 25 == 0:
            checkpoint_path.write_text(json.dumps(sorted(done_ids)), encoding="utf-8")

    checkpoint_path.write_text(json.dumps(sorted(done_ids)), encoding="utf-8")
    print(f"\nStaged {processed} books cleanly in {staging_dir}")

    uploaded = False
    if not args.stage_only and hf_repo and hf_token:
        # Also with no new book: this finishes an upload that was cut off last time
        try:
            uploaded = upload_staging_to_hf(staging_dir, hf_repo, hf_token)
        except Exception as e:
            print(f"[HuggingFace] Upload failed: {type(e).__name__}: {str(e)[:300]}")
    elif not args.stage_only:
        print(
            "\nAdd HF_DATASET_REPO (e.g. your-username/funun-library) and HF_TOKEN to .env.local "
            "to upload automatically to HuggingFace!"
        )

    print("\n================ RESULT ================")
    for line in added:
        print(f"  NEW      {line}")
    for line in no_text:
        print(f"  NO TEXT  {line}   (download this book again in Shamela)")
    print(f"\nNew books added: {len(added)}")
    if args.stage_only:
        return
    if not uploaded:
        print("NOT FINISHED: the book files did not reach HuggingFace. Run this again.")
        sys.exit(1)
    print("DONE.")


if __name__ == "__main__":
    main()
