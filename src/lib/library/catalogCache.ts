import { knownDeathYear } from '@/lib/library/deathYear';
import { unstable_cache } from 'next/cache';
import { createClient } from '@supabase/supabase-js';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { fetchAllRows } from '@/lib/supabase/pagination';
import { hasLatinText, transliterateArabicToLatin } from '@/lib/arabic/transliterate';
import type { AuthorRecord, BookRecord, CategoryRecord } from '@/types/database';
import type {
  LibraryAuthorWithBooks,
  LibraryBookWithMeta,
} from '@/components/library/LibraryBrowser';

export interface CachedLibraryCatalog {
  books: LibraryBookWithMeta[];
  authors: LibraryAuthorWithBooks[];
  categories: CategoryRecord[];
}

async function fetchLibraryCatalogFromSupabase(): Promise<CachedLibraryCatalog> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return { books: [], authors: [], categories: [] };
  }

  // Server-only cached catalog strictly filtered to published books.
  // Uses service-role client so authenticated-only RLS stays locked down for anon.
  const supabase =
    createServiceRoleClient() ??
    createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

  // Both come from migration 0031. Until it is run they just fail and the library sorts as before.
  const extras = Promise.all([
    supabase.from('books').select('id, top_rank').not('top_rank', 'is', null).limit(1000),
    supabase.rpc('book_open_counts').order('opens', { ascending: false }).limit(1000),
  ]);

  const [catsRes, rawBooks, rawAuthors, joins] = await Promise.all([
    supabase
      .from('categories')
      .select('id, slug, name_ar, name_en, description_ar, description_en, parent_id, sort_order')
      .order('sort_order', { ascending: true }),
    fetchAllRows<BookRecord>((from, to) =>
      supabase
        .from('books')
        .select(
          'id, slug, title_ar, title_en, category_id, madhhab, subject, language, original_source, publication_status, total_volumes, is_indexed_in_qdrant, cover_image_url, created_at'
        )
        .eq('publication_status', 'published')
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to)
    ),
    fetchAllRows<AuthorRecord>((from, to) =>
      supabase
        .from('authors')
        .select('id, name_ar, name_en, death_year_hijri, madhhab')
        .order('name_ar', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to)
    ),
    fetchAllRows<{ book_id: string; author_id: string; author_order: number }>((from, to) =>
      supabase
        .from('book_authors')
        .select('book_id, author_id, author_order')
        .order('author_order', { ascending: true })
        .order('book_id', { ascending: true })
        .order('author_id', { ascending: true })
        .range(from, to)
    ),
  ]);

  if (catsRes.error) {
    throw new Error(`Library catalog: categories query failed: ${catsRes.error.message}`);
  }
  const categories = (catsRes.data as CategoryRecord[]) || [];

  const [rankRes, openRes] = await extras;
  const topRankById = new Map(
    ((rankRes.data as Array<{ id: string; top_rank: number }> | null) || []).map((r) => [r.id, r.top_rank])
  );
  const opensById = new Map(
    ((openRes.data as Array<{ book_id: string; opens: number }> | null) || []).map((r) => [r.book_id, Number(r.opens)])
  );

  const catById = new Map(categories.map((c) => [c.id, c]));
  const authorById = new Map(rawAuthors.map((a) => [a.id, a]));
  const bookById = new Map(rawBooks.map((b) => [b.id, b]));

  const firstAuthorForBook = new Map<string, AuthorRecord>();
  const booksForAuthor = new Map<
    string,
    Array<{ id: string; slug: string; title_ar: string; title_en: string }>
  >();

  for (const j of joins) {
    const a = authorById.get(j.author_id);
    const b = bookById.get(j.book_id);
    if (a && !firstAuthorForBook.has(j.book_id)) {
      firstAuthorForBook.set(j.book_id, a);
    }
    if (b) {
      const list = booksForAuthor.get(j.author_id) || [];
      list.push({
        id: b.id,
        slug: b.slug,
        title_ar: b.title_ar,
        title_en: hasLatinText(b.title_en) ? b.title_en : transliterateArabicToLatin(b.title_ar),
      });
      booksForAuthor.set(j.author_id, list);
    }
  }

  const books: LibraryBookWithMeta[] = rawBooks.map((b) => {
    const cat = catById.get(b.category_id);
    const author = firstAuthorForBook.get(b.id);
    const resolvedTitleEn = hasLatinText(b.title_en)
      ? b.title_en
      : transliterateArabicToLatin(b.title_ar);
    const resolvedAuthorEn = author
      ? hasLatinText(author.name_en)
        ? author.name_en
        : transliterateArabicToLatin(author.name_ar)
      : undefined;
    return {
      ...b,
      title_en: resolvedTitleEn,
      authorNameAr: author?.name_ar,
      authorNameEn: resolvedAuthorEn,
      authorDeathHijri: knownDeathYear(author?.death_year_hijri),
      categoryNameAr: cat?.name_ar,
      categoryNameEn: cat?.name_en,
      categorySlug: cat?.slug,
      topRank: topRankById.get(b.id) ?? null,
      openCount: opensById.get(b.id) ?? 0,
    };
  });

  const authors: LibraryAuthorWithBooks[] = rawAuthors.map((a) => ({
    ...a,
    name_en: hasLatinText(a.name_en) ? a.name_en : transliterateArabicToLatin(a.name_ar),
    books: booksForAuthor.get(a.id) || [],
  }));

  return { books, authors, categories };
}

// The catalog is bigger than the 2 MB Next.js allows for one data cache entry, and a value that
// is too big is never saved, so the old list stays. Only a small stamp goes in the data cache (it
// keeps the 10 minute refresh and the 'library-catalog' tag); the catalog stays in memory.
const getCatalogStamp = unstable_cache(async () => Date.now(), ['library-catalog-stamp'], {
  revalidate: 600,
  tags: ['library-catalog'],
});

let memo: { stamp: number; catalog: Promise<CachedLibraryCatalog> } | null = null;

export async function getCachedLibraryCatalog(): Promise<CachedLibraryCatalog> {
  const stamp = await getCatalogStamp();
  if (memo?.stamp !== stamp) {
    const entry = { stamp, catalog: fetchLibraryCatalogFromSupabase() };
    memo = entry;
    entry.catalog.catch(() => {
      if (memo === entry) memo = null;
    });
  }
  return memo.catalog;
}
