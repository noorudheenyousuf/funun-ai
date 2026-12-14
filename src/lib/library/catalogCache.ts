import { unstable_cache } from 'next/cache';
import { createClient } from '@supabase/supabase-js';
import { createServiceRoleClient } from '@/lib/supabase/admin';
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

  const [catsRes, booksRes, authorsRes, bookAuthorsRes] = await Promise.all([
    supabase
      .from('categories')
      .select('id, slug, name_ar, name_en, description_ar, description_en, parent_id, sort_order')
      .order('sort_order', { ascending: true }),
    supabase
      .from('books')
      .select(
        'id, slug, title_ar, title_en, category_id, madhhab, subject, language, original_source, publication_status, total_volumes, is_indexed_in_qdrant, cover_image_url, created_at'
      )
      .eq('publication_status', 'published')
      .order('created_at', { ascending: false }),
    supabase
      .from('authors')
      .select('id, name_ar, name_en, death_year_hijri, madhhab')
      .order('name_ar', { ascending: true })
      .limit(200),
    supabase
      .from('book_authors')
      .select('book_id, author_id, author_order')
      .order('author_order', { ascending: true }),
  ]);

  const categories = (catsRes.data as CategoryRecord[]) || [];
  const rawBooks = (booksRes.data as BookRecord[]) || [];
  const rawAuthors = (authorsRes.data as AuthorRecord[]) || [];
  const joins =
    (bookAuthorsRes.data as Array<{
      book_id: string;
      author_id: string;
      author_order: number;
    }>) || [];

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
      list.push({ id: b.id, slug: b.slug, title_ar: b.title_ar, title_en: b.title_en });
      booksForAuthor.set(j.author_id, list);
    }
  }

  const books: LibraryBookWithMeta[] = rawBooks.map((b) => {
    const cat = catById.get(b.category_id);
    const author = firstAuthorForBook.get(b.id);
    return {
      ...b,
      authorNameAr: author?.name_ar,
      authorNameEn: author?.name_en,
      authorDeathHijri: author?.death_year_hijri ?? null,
      categoryNameAr: cat?.name_ar,
      categoryNameEn: cat?.name_en,
      categorySlug: cat?.slug,
    };
  });

  const authors: LibraryAuthorWithBooks[] = rawAuthors.map((a) => ({
    ...a,
    books: booksForAuthor.get(a.id) || [],
  }));

  return { books, authors, categories };
}

export const getCachedLibraryCatalog = unstable_cache(
  fetchLibraryCatalogFromSupabase,
  ['library-catalog-v2'],
  { revalidate: 3600, tags: ['library-catalog'] }
);
