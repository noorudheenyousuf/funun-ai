import { unstable_cache } from 'next/cache';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import type { BookRecord } from '@/types/database';

export interface CachedBookEdition {
  id: string;
  edition_name_ar: string;
  edition_name_en: string;
  publisher_ar: string;
  publisher_en: string;
  investigator_ar: string;
  edition_number: string;
  publication_year_hijri: number | null;
  publication_year_gregorian: number | null;
}

export interface CachedBookAuthor {
  id: string;
  name_ar: string;
  name_en: string;
  kunya_ar?: string;
  laqab_ar?: string;
  biography_ar?: string;
  biography_en?: string;
  madhhab?: string;
  death_year_hijri?: number | null;
  death_year_gregorian?: number | null;
}

export interface CachedBookVolume {
  id: string;
  volume_number: number;
  volume_label: string | null;
  title_ar: string;
  start_page: number;
  end_page: number;
  total_pages: number;
  compressed_bytes: number | null;
  storage_path: string | null;
}

export interface CachedBookSection {
  id: string;
  volume_id: string | null;
  title_ar: string;
  section_level: number;
  start_page_number: number;
}

export interface CachedBookStaticBundle {
  book: BookRecord;
  author: CachedBookAuthor | null;
  category: { slug: string; name_ar: string; name_en: string } | null;
  edition: CachedBookEdition | null;
  volumes: CachedBookVolume[];
  sections: CachedBookSection[];
  pagesCount: number;
}

async function fetchBookStaticBundle(slug: string): Promise<CachedBookStaticBundle | null> {
  const supabase = createServiceRoleClient();
  if (!supabase) return null;

  const { data: bookRow } = await supabase
    .from('books')
    .select('*')
    .eq('slug', slug)
    .eq('publication_status', 'published')
    .maybeSingle();

  if (!bookRow) return null;
  const book = bookRow as BookRecord;

  const [
    { data: authorJoin },
    { data: category },
    { data: edition },
    { data: volumeRows },
    { count: pagesCount },
    { data: sectionRows },
  ] = await Promise.all([
    supabase
      .from('book_authors')
      .select(
        'authors(id, name_ar, name_en, kunya_ar, laqab_ar, biography_ar, biography_en, madhhab, death_year_hijri, death_year_gregorian)'
      )
      .eq('book_id', book.id)
      .order('author_order', { ascending: true })
      .limit(1)
      .maybeSingle(),
    book.category_id
      ? supabase
          .from('categories')
          .select('slug, name_ar, name_en')
          .eq('id', book.category_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from('book_editions')
      .select(
        'id, edition_name_ar, edition_name_en, publisher_ar, publisher_en, investigator_ar, edition_number, publication_year_hijri, publication_year_gregorian'
      )
      .eq('book_id', book.id)
      .order('is_default', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('volumes')
      .select('id, volume_number, volume_label, title_ar, start_page, end_page, total_pages, compressed_bytes, storage_path')
      .eq('book_id', book.id)
      .order('volume_number', { ascending: true }),
    supabase
      .from('pages')
      .select('*', { count: 'exact', head: true })
      .eq('book_id', book.id),
    supabase
      .from('book_sections')
      .select('id, volume_id, title_ar, section_level, start_page_number')
      .eq('book_id', book.id)
      .order('sort_order', { ascending: true })
      .limit(2500),
  ]);

  const rawAuthor = authorJoin?.authors as CachedBookAuthor | CachedBookAuthor[] | null | undefined;
  const author = Array.isArray(rawAuthor) ? (rawAuthor[0] ?? null) : (rawAuthor ?? null);

  return {
    book,
    author,
    category: (category as { slug: string; name_ar: string; name_en: string } | null) ?? null,
    edition: (edition as CachedBookEdition | null) ?? null,
    volumes: (volumeRows as CachedBookVolume[] | null) ?? [],
    sections: (sectionRows as CachedBookSection[] | null) ?? [],
    pagesCount: typeof pagesCount === 'number' ? pagesCount : 0,
  };
}

/**
 * Caches immutable published book metadata (book, author, edition, volumes, TOC sections)
 * for 1 hour so opening Book Details or TurathiReader requires 0 metadata DB round-trips.
 */
export const getCachedBookStaticBundle = unstable_cache(
  fetchBookStaticBundle,
  ['book-static-bundle-v2'],
  { revalidate: 600, tags: ['library-catalog'] }
);
