#!/usr/bin/env python3
"""
Funun AI - add a book that is not in Shamela, from a Word (.docx) file.

The text comes from the Word file. Page numbers come from the same book on turath.io: its page text is
machine-read (OCR) and is used ONLY to find where each page starts, it is never stored.

  python workers/importer/add_docx_book.py bughya            (check only, writes nothing online)
  python workers/importer/add_docx_book.py bughya --apply    (upload to Hugging Face and Supabase)

Put the Word file in books_inbox/<name>.docx first (for bughya: books_inbox/bughya.docx).
Needs no AI key. Downloaded pages are cached in workers/importer/turath_cache/.
"""
from __future__ import annotations

import argparse
import bisect
import gzip
import html
import json
import re
import statistics
import sys
import time
import urllib.parse
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from xml.etree import ElementTree as ET

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
from bulk_shamela_to_hf import load_env_local, sb_request  # noqa: E402

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

BOOKS = {
    "bughya": {
        "slug": "bughyat-al-mustarshidin",
        "title": "بغية المسترشدين في تلخيص فتاوى بعض الأئمة من العلماء المتأخرين",
        "author": "عبد الرحمن بن محمد المشهور باعلوي",
        "death": 1320,
        "category": "shafii-fiqh",
        "madhhab": "Shafii",
        "turath_id": 1033442,
        "pages": 585,
        "edition": "دار الكتب العلمية (ترقيم الصفحات)",
    },
}

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
GRAM = 4


def read_docx(path: Path) -> str:
    """Body text, one paragraph per line. The source's own header and page marks are left out."""
    with zipfile.ZipFile(path) as z:
        root = ET.fromstring(z.read("word/document.xml"))
    paragraphs, start = [], None
    for p in root.iter(W + "p"):
        style = p.find(f"{W}pPr/{W}pStyle")
        if style is not None and style.get(W + "val") == "PageMark":
            if start is None:  # everything before the first mark is the website's title page
                start = len(paragraphs)
            continue
        text = "".join(
            (e.text or "") if e.tag == W + "t" else " " for e in p.iter() if e.tag in (W + "t", W + "br", W + "tab")
        ).strip()
        if text:
            paragraphs.append(text)
    return "\n".join(paragraphs[start or 0 :])


def fetch_page(turath_id: int, page: int, cache: Path) -> str:
    """Raw OCR text of one turath.io page (cached)."""
    file = cache / f"{page}.txt"
    if file.exists():
        return file.read_text(encoding="utf-8")
    url = f"https://turath.io/book/{turath_id}?page={page}"
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "book-importer/1.0"})
            with urllib.request.urlopen(req, timeout=30) as res:
                body = res.read().decode("utf-8")
            break
        except Exception:
            if attempt == 3:
                raise
            time.sleep(2 * (attempt + 1))
    m = re.search(r'<div class="ocr-text">(.*?)</div>', body, re.S)
    text = html.unescape(re.sub(r"<[^>]+>", "", m.group(1))).strip() if m else ""
    file.write_text(text, encoding="utf-8")
    return text


def tokens(text: str) -> list[tuple[str, int]]:
    """(comparable word, position in the original text). Harakat and letter variants are ignored."""
    out = []
    for m in re.finditer(r"[\u0621-\u065F\u0670-\u06D3]+", text):
        word = re.sub(r"[\u064B-\u065F\u0670\u0640]", "", m.group())
        word = re.sub("[أإآٱ]", "ا", word).replace("ى", "ي").replace("ة", "ه")
        if word:
            out.append((word, m.start()))
    return out


def heading_of(page_text: str) -> tuple[str, str]:
    """turath puts the chapter path on the first line, e.g. 'كتاب الطهارة/ إزالة النجاسة'."""
    first, _, rest = page_text.partition("\n")
    first = first.strip()
    if len(first) <= 90 and re.match(r"^(كتاب|باب|مقدمة|خاتمة|فصل)\b", first):
        return first, rest
    return "", page_text


def find_starts(doc_words: list[str], pages: list[str]) -> dict[int, int]:
    """Page number -> word index in the Word text where that page starts (only confident matches)."""
    index: dict[tuple, int] = {}
    for i in range(len(doc_words) - GRAM + 1):
        g = tuple(doc_words[i : i + GRAM])
        index[g] = -1 if g in index else i  # -1: appears more than once, useless as an anchor

    found = []
    for number, text in enumerate(pages, start=1):
        words = [w for w, _ in tokens(heading_of(text)[1])]
        hits = []  # (offset in page, estimated start in the Word text)
        for off in range(len(words) - GRAM + 1):
            pos = index.get(tuple(words[off : off + GRAM]), -1)
            if pos >= 0:
                hits.append((off, pos - off))
        if len(hits) < 3:
            continue
        head = hits[:15]
        mid = statistics.median(s for _, s in head)
        close = [s for _, s in head if abs(s - mid) <= 40]
        if len(close) >= 3:
            found.append((number, max(0, close[0])))

    # Keep the longest run whose positions only go forward (drops false matches)
    tails: list[int] = []
    tail_at: list[int] = []
    prev = [-1] * len(found)
    for i, (_, start) in enumerate(found):
        k = bisect.bisect_left(tails, start)
        prev[i] = tail_at[k - 1] if k else -1
        if k == len(tails):
            tails.append(start)
            tail_at.append(i)
        else:
            tails[k] = start
            tail_at[k] = i
    keep, i = {}, tail_at[-1] if tail_at else -1
    while i >= 0:
        keep[found[i][0]] = found[i][1]
        i = prev[i]
    return keep


def split_into_pages(text: str, pages: list[str]) -> tuple[dict[int, str], dict[int, int]]:
    doc = tokens(text)
    starts = find_starts([w for w, _ in doc], pages)
    if not starts:
        return {}, {}
    numbers = sorted(starts)
    full = dict(starts)
    # A page without a confident match gets an even share of the text between its neighbours
    for a, b in zip(numbers, numbers[1:]):
        for n in range(a + 1, b):
            full[n] = starts[a] + (starts[b] - starts[a]) * (n - a) // (b - a)
    order = sorted(full)
    cuts = [0] + [doc[full[n]][1] for n in order[1:]] + [len(text)]
    result = {n: text[cuts[i] : cuts[i + 1]].strip() for i, n in enumerate(order)}
    return {n: t for n, t in result.items() if t}, starts


def sections_from(pages: list[str], numbers: list[int]) -> list[tuple[str, int, int]]:
    """(title, level, first page), from the chapter path turath prints on each page."""
    out, last_book, last_sub = [], "", ""
    for n in numbers:
        heading = heading_of(pages[n - 1])[0]
        if not heading:
            continue
        book, _, sub = (part.strip() for part in heading.partition("/"))
        if book != last_book:
            out.append((book, 1, n))
            last_book, last_sub = book, ""
        if sub and sub != last_sub:
            out.append((sub, 2, n))
            last_sub = sub
    return out


def publish(env: dict, meta: dict, result: dict[int, str], sections: list[tuple[str, int, int]]) -> None:
    sb_url = env.get("NEXT_PUBLIC_SUPABASE_URL", "").strip()
    sb_key = env.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    repo = env.get("HF_DATASET_REPO", "").strip()
    token = env.get("HF_TOKEN", "").strip()
    if not (sb_url and sb_key and repo and token):
        sys.exit("ERROR: .env.local needs the Supabase URL and service key, HF_DATASET_REPO and HF_TOKEN.")
    from huggingface_hub import HfApi

    def sb(path, method="GET", payload=None, prefer=None):
        return sb_request(sb_url, sb_key, path, method=method, payload=payload, prefer=prefer)

    slug = meta["slug"]
    rel_path = f"books/{slug}/vol-1.json.gz"
    data = gzip.compress(
        json.dumps(
            {"book_slug": slug, "volume_number": 1, "pages": {str(n): t for n, t in sorted(result.items())}},
            ensure_ascii=False,
        ).encode("utf-8"),
        compresslevel=9,
    )
    category = sb(f"categories?select=id&slug=eq.{meta['category']}")
    if not category:
        sys.exit(f"ERROR: category {meta['category']} not found.")

    # The file goes up first, so the book never appears without its text
    HfApi(token=token).upload_file(
        path_or_fileobj=data, path_in_repo=rel_path, repo_id=repo, repo_type="dataset",
        commit_message=f"Add {slug}",
    )
    print("Uploaded to Hugging Face.")

    existing = sb(f"books?select=id&slug=eq.{slug}")
    book = existing[0]["id"] if existing else sb(
        "books", "POST", prefer="return=representation",
        payload={
            "slug": slug, "title_ar": meta["title"], "title_en": meta["title"],
            "category_id": category[0]["id"], "madhhab": meta["madhhab"], "language": "ar",
            "original_source": "docx", "copyright_status": "public_domain",
            "publication_status": "published", "total_volumes": 1,
        },
    )[0]["id"]

    name = urllib.parse.quote(meta["author"])
    author = sb(f"authors?select=id&name_ar=eq.{name}&limit=1") or sb(
        "authors", "POST", prefer="return=representation",
        payload={"name_ar": meta["author"], "name_en": meta["author"],
                 "death_year_hijri": meta["death"], "madhhab": meta["madhhab"]},
    )
    if not sb(f"book_authors?select=book_id&book_id=eq.{book}"):
        sb("book_authors", "POST", payload={"book_id": book, "author_id": author[0]["id"],
                                            "author_order": 1, "contribution_role": "author"})

    edition = sb(f"book_editions?select=id&book_id=eq.{book}&limit=1") or sb(
        "book_editions", "POST", prefer="return=representation",
        payload={"book_id": book, "edition_name_ar": meta["edition"], "is_default": True, "total_volumes": 1},
    )
    sb(
        "volumes?on_conflict=edition_id,volume_number", "POST", prefer="resolution=merge-duplicates",
        payload={
            "book_id": book, "edition_id": edition[0]["id"], "volume_number": 1, "volume_label": "1",
            "title_ar": "الجزء 1", "start_page": min(result), "end_page": max(result),
            "total_pages": len(result), "storage_path": rel_path, "compressed_bytes": len(data),
        },
    )
    if sections and not sb(f"book_sections?select=id&book_id=eq.{book}&limit=1"):
        sb("book_sections", "POST", payload=[
            {"book_id": book, "edition_id": edition[0]["id"], "title_ar": title[:300], "title_en": "",
             "section_level": level, "sort_order": i, "start_page_number": page}
            for i, (title, level, page) in enumerate(sections, start=1)
        ])
    print(f"Done. The book is in the library as: {slug}")


def main() -> None:
    ap = argparse.ArgumentParser(description="Add a Word-file book to the Funun AI library")
    ap.add_argument("book", choices=sorted(BOOKS))
    ap.add_argument("--apply", action="store_true", help="Upload (without it, only check)")
    args = ap.parse_args()
    meta = BOOKS[args.book]

    docx = ROOT / "books_inbox" / f"{args.book}.docx"
    if not docx.exists():
        sys.exit(f"ERROR: put the Word file here first: {docx}")
    text = read_docx(docx)

    cache = HERE / "turath_cache" / str(meta["turath_id"])
    cache.mkdir(parents=True, exist_ok=True)
    print(f"Reading {meta['pages']} page starts from turath.io (first time takes a few minutes)...")
    with ThreadPoolExecutor(max_workers=3) as pool:
        pages = list(pool.map(lambda n: fetch_page(meta["turath_id"], n, cache), range(1, meta["pages"] + 1)))

    result, matched = split_into_pages(text, pages)
    if not result:
        sys.exit("ERROR: no page could be matched.")
    sections = sections_from(pages, sorted(result))
    sizes = sorted(len(t) for t in result.values())
    percent = 100 * len(matched) // len(result)
    print(f"Pages: {len(result)} (turath {min(result)}-{max(result)})")
    print(f"Matched exactly: {len(matched)} ({percent}%), estimated: {len(result) - len(matched)}")
    print(f"Characters per page: smallest {sizes[0]}, middle {sizes[len(sizes) // 2]}, largest {sizes[-1]}")
    print(f"Chapters: {len(sections)}")

    preview = ROOT / "books_inbox" / f"{args.book}-preview.txt"
    preview.write_text(
        "\n\n".join(f"===== PAGE {n}{'' if n in matched else ' (estimated)'} =====\n{t}" for n, t in sorted(result.items())),
        encoding="utf-8",
    )
    print(f"Preview to compare with turath.io: {preview}")

    if not args.apply:
        print("\nCheck only: nothing was uploaded. Run again with --apply to add the book.")
        return
    if percent < 80:
        sys.exit("Not uploaded: fewer than 80% of the pages matched.")
    publish(load_env_local(ROOT), meta, result, sections)


if __name__ == "__main__":
    main()
