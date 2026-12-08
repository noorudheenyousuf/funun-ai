import { notFound } from 'next/navigation';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getAuthContext } from '@/lib/auth/guards';
import { getCachedLibraryCatalog } from '@/lib/library/catalogCache';
import { BookDetailsView } from '@/components/book/BookDetailsView';
import type {
  BookDetailData,
  BookDetailNote,
  BookDetailVolume,
} from '@/components/book/types';
import type { BookRecord } from '@/types/database';

export default async function BookDetailsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  if (!isSupabaseConfigured()) {
    notFound();
  }

  const [supabase, ctx, catalog] = await Promise.all([
    createServerSupabaseClient(),
    getAuthContext(),
    getCachedLibraryCatalog(),
  ]);

  const { data: bookRow } = await supabase
    .from('books')
    .select('*')
    .eq('slug', slug)
    .eq('publication_status', 'published')
    .maybeSingle();

  if (!bookRow) {
    notFound();
  }

  const book = bookRow as BookRecord;

  const [
    { data: authorJoin },
    { data: category },
    { data: edition },
    { data: volumeRows },
    { count: pagesCount },
    { data: sectionRows },
    bookmarksRes,
    notesRes,
  ] = await Promise.all([
    supabase
      .from('book_authors')
      .select(
        'authors(id, name_ar, name_en, biography_ar, biography_en, madhhab, death_year_hijri)'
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
      .select('edition_name_ar, publisher_ar, investigator_ar, publication_year_hijri')
      .eq('book_id', book.id)
      .order('is_default', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('volumes')
      .select('volume_number, title_ar, start_page, end_page, total_pages')
      .eq('book_id', book.id)
      .order('volume_number', { ascending: true }),
    supabase
      .from('pages')
      .select('*', { count: 'exact', head: true })
      .eq('book_id', book.id),
    supabase
      .from('book_sections')
      .select('title_ar, start_page_number, section_level')
      .eq('book_id', book.id)
      .order('sort_order', { ascending: true })
      .limit(150),
    ctx.user
      ? supabase
          .from('bookmarks')
          .select('id, label, quoted_original_text, created_at, pages(page_number, volume_number)')
          .eq('user_id', ctx.user.id)
          .eq('book_id', book.id)
          .order('created_at', { ascending: false })
          .limit(40)
      : Promise.resolve({ data: null }),
    ctx.user
      ? supabase
          .from('personal_notes')
          .select('id, title, content, created_at, pages(page_number, volume_number)')
          .eq('user_id', ctx.user.id)
          .eq('book_id', book.id)
          .order('created_at', { ascending: false })
          .limit(40)
      : Promise.resolve({ data: null }),
  ]);

  const rawAuthor = authorJoin?.authors as
    | {
        id?: string;
        name_ar?: string;
        name_en?: string;
        biography_ar?: string;
        biography_en?: string;
        madhhab?: string;
        death_year_hijri?: number | null;
      }
    | Array<{
        id?: string;
        name_ar?: string;
        name_en?: string;
        biography_ar?: string;
        biography_en?: string;
        madhhab?: string;
        death_year_hijri?: number | null;
      }>
    | null
    | undefined;

  const author = Array.isArray(rawAuthor) ? rawAuthor[0] : rawAuthor;

  const totalVolumes = Math.max(book.total_volumes || 1, volumeRows?.length || 0);
  const volumesSynthesized = !volumeRows || volumeRows.length === 0;
  const volumes: BookDetailVolume[] =
    volumeRows && volumeRows.length > 0
      ? (volumeRows as BookDetailVolume[])
      : Array.from({ length: totalVolumes }, (_, i) => ({
          volume_number: i + 1,
        }));

  const totalPages = typeof pagesCount === 'number' && pagesCount > 0 ? pagesCount : null;

  const mappedNotes: BookDetailNote[] = [];

  if (Array.isArray(bookmarksRes.data)) {
    for (const bm of bookmarksRes.data) {
      const pageObj = Array.isArray(bm.pages) ? bm.pages[0] : bm.pages;
      mappedNotes.push({
        id: `bm-${bm.id}`,
        kind: 'bookmark',
        title: bm.label || 'Bookmarked Page',
        excerpt: bm.quoted_original_text || null,
        page_number: pageObj?.page_number ?? null,
        volume_number: pageObj?.volume_number ?? null,
        created_at: bm.created_at,
      });
    }
  }

  if (Array.isArray(notesRes.data)) {
    for (const note of notesRes.data) {
      const pageObj = Array.isArray(note.pages) ? note.pages[0] : note.pages;
      mappedNotes.push({
        id: `note-${note.id}`,
        kind: 'note',
        title: note.title || 'Scholarly Note',
        excerpt: note.content || null,
        page_number: pageObj?.page_number ?? null,
        volume_number: pageObj?.volume_number ?? null,
        created_at: note.created_at,
      });
    }
  }

  mappedNotes.sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  const recentMatch = (ctx.profile?.reading_preferences?.recentBooks || []).find(
    (r) => r.slug === book.slug
  );
  const progress =
    recentMatch && recentMatch.page_number > 0
      ? {
          page_number: recentMatch.page_number,
          volume_label: recentMatch.volume_label,
          percent:
            totalPages && totalPages > 0
              ? Math.min(100, Math.max(1, (recentMatch.page_number / totalPages) * 100))
              : null,
        }
      : null;

  const authorObj = author?.id
    ? catalog.authors.find((a) => a.id === author.id)
    : undefined;
  const moreFromAuthor = (authorObj?.books || [])
    .filter((b) => b.slug !== book.slug)
    .slice(0, 8)
    .map((b) => {
      const full = catalog.books.find((cb) => cb.slug === b.slug);
      return {
        slug: b.slug,
        title_ar: b.title_ar,
        cover_image_url: full?.cover_image_url || null,
      };
    });

  const authorSlugs = new Set(moreFromAuthor.map((b) => b.slug));
  const moreInDiscipline = catalog.books
    .filter(
      (b) =>
        b.slug !== book.slug &&
        !authorSlugs.has(b.slug) &&
        b.category_id === book.category_id
    )
    .slice(0, 8)
    .map((b) => ({
      slug: b.slug,
      title_ar: b.title_ar,
      cover_image_url: b.cover_image_url,
    }));

  const detailData: BookDetailData = {
    id: book.id,
    slug: book.slug,
    title_ar: book.title_ar,
    title_en: book.title_en,
    description_ar: book.description_ar,
    description_en: book.description_en,
    cover_image_url: book.cover_image_url,
    madhhab: book.madhhab,
    language: book.language,
    disciplineLabel: category?.name_en || category?.name_ar || null,
    disciplineSlug: category?.slug || null,
    edition: edition
      ? {
          name_ar: edition.edition_name_ar,
          publisher_ar: edition.publisher_ar,
          investigator_ar: edition.investigator_ar,
          year_hijri: edition.publication_year_hijri,
        }
      : null,
    totalVolumes,
    totalPages,
    author: author
      ? {
          id: author.id,
          name_ar: author.name_ar,
          name_en: author.name_en,
          biography_ar: author.biography_ar,
          biography_en: author.biography_en,
          madhhab: author.madhhab,
          death_year_hijri: author.death_year_hijri ?? null,
        }
      : null,
    volumes,
    volumesSynthesized,
    sections: (sectionRows as BookDetailData['sections']) || [],
    notes: mappedNotes,
    bookmarkCount: bookmarksRes.data?.length ?? 0,
    noteCount: notesRes.data?.length ?? 0,
    isAuthenticated: Boolean(ctx.user),
    progress,
    moreFromAuthor,
    moreInDiscipline,
  };

  return <BookDetailsView book={detailData} />;
}
