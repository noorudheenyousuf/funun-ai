// Server side search, filters, sort and paging over the cached catalog.
import { matchesBookSearchQuery } from '@/lib/arabic/transliterate';
import type { CachedLibraryCatalog } from '@/lib/library/catalogCache';
import type { LibraryBookWithMeta } from '@/components/library/LibraryBrowser';
import type { LibrarySortOption } from '@/components/library/LibraryFilterSheet';
import {
  AUTHOR_PAGE_SIZE,
  LIBRARY_PAGE_SIZE,
  type LibraryAuthorsPage,
  type LibraryBooksPage,
  type LibraryCardBook,
} from '@/lib/library/libraryTypes';

const arCollator = new Intl.Collator('ar');
const SORTS: LibrarySortOption[] = ['recommended', 'popular', 'recent', 'title', 'author', 'death_year'];

export interface LibraryQuery {
  q?: string;
  category?: string;
  author?: string;
  madhhab?: string;
  sort?: string;
  offset?: number;
}

export function toCardBook(b: LibraryBookWithMeta): LibraryCardBook {
  return {
    id: b.id,
    slug: b.slug,
    title_ar: b.title_ar,
    title_en: b.title_en,
    authorNameAr: b.authorNameAr,
    authorNameEn: b.authorNameEn,
    authorDeathHijri: b.authorDeathHijri,
    cover_image_url: b.cover_image_url,
    categorySlug: b.categorySlug,
    categoryNameAr: b.categoryNameAr,
    madhhab: b.madhhab,
    total_volumes: b.total_volumes,
  };
}

function compareBy(sort: LibrarySortOption) {
  return (a: LibraryBookWithMeta, b: LibraryBookWithMeta): number => {
    switch (sort) {
      case 'recommended':
        return (a.topRank ?? 99) - (b.topRank ?? 99) || arCollator.compare(a.title_ar, b.title_ar);
      case 'popular':
        return (b.openCount ?? 0) - (a.openCount ?? 0) || arCollator.compare(a.title_ar, b.title_ar);
      case 'author':
        return arCollator.compare(a.authorNameAr || '', b.authorNameAr || '');
      case 'death_year':
        return (a.authorDeathHijri ?? 9999) - (b.authorDeathHijri ?? 9999);
      case 'recent':
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      default:
        return arCollator.compare(a.title_ar, b.title_ar);
    }
  };
}

// Sorting thousands of Arabic titles on every request is wasted work: each order is made once
// per catalog, and filtering a sorted list keeps its order. Dropped with the catalog.
const sortedLists = new WeakMap<LibraryBookWithMeta[], Map<LibrarySortOption, LibraryBookWithMeta[]>>();

function sortedBooks(books: LibraryBookWithMeta[], sort: LibrarySortOption): LibraryBookWithMeta[] {
  let bySort = sortedLists.get(books);
  if (!bySort) sortedLists.set(books, (bySort = new Map()));
  let list = bySort.get(sort);
  if (!list) bySort.set(sort, (list = [...books].sort(compareBy(sort))));
  return list;
}

export function queryBooks(catalog: CachedLibraryCatalog, query: LibraryQuery): LibraryBooksPage {
  const q = (query.q || '').trim().toLowerCase();
  const { category, author, madhhab } = query;

  // Inside one discipline the admin's Top 10 leads; the mixed list stays alphabetical
  let sort = SORTS.find((s) => s === query.sort) ?? (category ? 'recommended' : 'title');
  if (sort === 'recommended' && !category) sort = 'title';

  const byAuthor = author
    ? new Set((catalog.authors.find((a) => a.id === author)?.books || []).map((b) => b.id))
    : null;

  const matches = sortedBooks(catalog.books, sort).filter((book) => {
    if (category && book.categorySlug !== category) return false;
    if (byAuthor && !byAuthor.has(book.id)) return false;
    if (madhhab && book.madhhab !== madhhab) return false;
    if (!q) return true;
    return matchesBookSearchQuery(q, {
      titleAr: book.title_ar,
      titleEn: book.title_en,
      authorAr: book.authorNameAr,
      authorEn: book.authorNameEn,
    });
  });

  const offset = Math.max(0, Math.floor(query.offset || 0));
  return {
    books: matches.slice(offset, offset + LIBRARY_PAGE_SIZE).map(toCardBook),
    total: matches.length,
  };
}

/** The author picker of the filter sheet, in the catalog's name order. */
export function queryAuthors(catalog: CachedLibraryCatalog, q: string, offset = 0): LibraryAuthorsPage {
  const query = q.trim();
  const matches = query
    ? catalog.authors.filter((a) => matchesBookSearchQuery(query, { authorAr: a.name_ar, authorEn: a.name_en }))
    : catalog.authors;
  const start = Math.max(0, Math.floor(offset || 0));
  return {
    authors: matches
      .slice(start, start + AUTHOR_PAGE_SIZE)
      .map((a) => ({ id: a.id, name_ar: a.name_ar, name_en: a.name_en })),
    total: matches.length,
  };
}

/** Books named one by one (My Shelf). Unknown ids and slugs are left out. */
export function pickBooks(
  catalog: CachedLibraryCatalog,
  ids: Iterable<string>,
  slugs: Iterable<string>
): LibraryCardBook[] {
  const wantedIds = new Set(ids);
  const wantedSlugs = new Set(slugs);
  return catalog.books.filter((b) => wantedIds.has(b.id) || wantedSlugs.has(b.slug)).map(toCardBook);
}

/** What the Library page needs besides the books: disciplines with their counts, and madhhabs. */
export function libraryOverview(catalog: CachedLibraryCatalog) {
  const counts = new Map<string, number>();
  for (const b of catalog.books) counts.set(b.category_id, (counts.get(b.category_id) ?? 0) + 1);
  return {
    categories: catalog.categories,
    categoryCounts: Object.fromEntries(counts),
    madhhabs: Array.from(new Set(catalog.books.map((b) => b.madhhab).filter(Boolean))),
  };
}
