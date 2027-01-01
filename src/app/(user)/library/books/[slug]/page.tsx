import { knownDeathYear } from '@/lib/library/deathYear';
import { notFound } from 'next/navigation';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getAuthContext } from '@/lib/auth/guards';
import { getCachedLibraryCatalog } from '@/lib/library/catalogCache';
import { getCachedBookStaticBundle } from '@/lib/library/bookCache';
import { BookDetailsView } from '@/components/book/BookDetailsView';
import type {
  BookDetailData,
  BookDetailNote,
  BookDetailVolume,
} from '@/components/book/types';
import { getServerLocale } from '@/lib/i18n/server';
import { pick } from '@/lib/i18n/locale';

export default async function BookDetailsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  if (!isSupabaseConfigured()) {
    notFound();
  }

  const [bundle, ctx, catalog] = await Promise.all([
    getCachedBookStaticBundle(slug),
    getAuthContext(),
    getCachedLibraryCatalog(),
  ]);

  if (!bundle) {
    notFound();
  }

  const { book, author, category, edition, volumes: volumeRows, pagesCount, sections: sectionRows } =
    bundle;

  const supabase = ctx.user ? await createServerSupabaseClient() : null;
  const [bookmarksRes, notesRes] =
    supabase && ctx.user
      ? await Promise.all([
          supabase
            .from('bookmarks')
            .select('id, label, quoted_original_text, created_at, pages(page_number, volume_number)')
            .eq('user_id', ctx.user.id)
            .eq('book_id', book.id)
            .order('created_at', { ascending: false })
            .limit(40),
          supabase
            .from('personal_notes')
            .select('id, title, content, created_at, pages(page_number, volume_number)')
            .eq('user_id', ctx.user.id)
            .eq('book_id', book.id)
            .order('created_at', { ascending: false })
            .limit(40),
        ])
      : [{ data: null }, { data: null }];

  const totalVolumes = Math.max(book.total_volumes || 1, volumeRows?.length || 0);
  const volumesSynthesized = !volumeRows || volumeRows.length === 0;
  const volumes: BookDetailVolume[] =
    volumeRows && volumeRows.length > 0
      ? (volumeRows as BookDetailVolume[])
      : Array.from({ length: totalVolumes }, (_, i) => ({
          volume_number: i + 1,
        }));

  const totalPages = typeof pagesCount === 'number' && pagesCount > 0 ? pagesCount : null;

  const locale = await getServerLocale();
  const mappedNotes: BookDetailNote[] = [];

  if (Array.isArray(bookmarksRes.data)) {
    for (const bm of bookmarksRes.data) {
      const pageObj = Array.isArray(bm.pages) ? bm.pages[0] : bm.pages;
      mappedNotes.push({
        id: `bm-${bm.id}`,
        kind: 'bookmark',
        title: bm.label || pick(locale, 'Bookmarked Page', 'ബുക്ക്മാർക്ക് ചെയ്ത പേജ്', 'صفحة محفوظة'),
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
        title: note.title || pick(locale, 'Note', 'കുറിപ്പ്', 'ملاحظة'),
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
    disciplineLabel: category?.name_ar || null,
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
          death_year_hijri: knownDeathYear(author.death_year_hijri),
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
