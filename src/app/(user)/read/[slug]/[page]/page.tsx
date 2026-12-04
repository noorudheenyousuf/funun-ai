import { notFound } from 'next/navigation';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { TurathiReader } from '@/components/reader/TurathiReader';

export default async function BookReaderPage({
  params,
}: {
  params: Promise<{ slug: string; page: string }>;
}) {
  const { slug, page: pageParam } = await params;
  const pageNumber = Math.max(1, Number.parseInt(pageParam, 10) || 1);
  const ctx = await getAuthContext();

  if (!ctx.isConfigured) {
    notFound();
  }

  const supabase = await createServerSupabaseClient();

  const { data: book } = await supabase
    .from('books')
    .select('id, slug, title_ar, source_metadata')
    .eq('slug', slug)
    .maybeSingle();

  if (!book) {
    notFound();
  }

  const [{ data: authorJoin }, { data: edition }] = await Promise.all([
    supabase
      .from('book_authors')
      .select('authors(name_ar)')
      .eq('book_id', book.id)
      .order('author_order', { ascending: true })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('book_editions')
      .select('id, edition_name_ar')
      .eq('book_id', book.id)
      .order('is_default', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (!edition) {
    notFound();
  }

  const [{ data: pageRow }, { data: volumes }, { data: sections }] = await Promise.all([
    supabase
      .from('pages')
      .select('id, volume_id, volume_number, volume_label, page_number, printed_page_number')
      .eq('edition_id', edition.id)
      .eq('page_number', pageNumber)
      .maybeSingle(),
    supabase
      .from('volumes')
      .select('id, volume_number, volume_label, title_ar, start_page, end_page')
      .eq('edition_id', edition.id)
      .order('volume_number', { ascending: true }),
    supabase
      .from('book_sections')
      .select('id, title_ar, section_level, start_page_number')
      .eq('edition_id', edition.id)
      .order('sort_order', { ascending: true })
      .limit(200),
  ]);

  if (!pageRow) {
    notFound();
  }

  const [{ data: blocks }, { data: prevPage }, { data: nextPage }] = await Promise.all([
    supabase
      .from('text_blocks')
      .select('id, block_position, original_text, block_type')
      .eq('page_id', pageRow.id)
      .order('block_position', { ascending: true }),
    supabase
      .from('pages')
      .select('page_number')
      .eq('edition_id', edition.id)
      .lt('page_number', pageNumber)
      .order('page_number', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('pages')
      .select('page_number')
      .eq('edition_id', edition.id)
      .gt('page_number', pageNumber)
      .order('page_number', { ascending: true })
      .limit(1)
      .maybeSingle(),
  ]);

  const authorObj = authorJoin?.authors as { name_ar?: string } | Array<{ name_ar?: string }> | null | undefined;
  const authorNameAr = Array.isArray(authorObj)
    ? authorObj[0]?.name_ar || ''
    : authorObj?.name_ar || '';

  const rawMeta = book.source_metadata as { shorts?: Record<string, string> } | null | undefined;
  const bookShorts = rawMeta?.shorts ?? undefined;

  return (
    <TurathiReader
      book={{
        id: book.id,
        slug: book.slug,
        title_ar: book.title_ar,
        author_name_ar: authorNameAr,
        edition_name_ar: edition.edition_name_ar,
        edition_id: edition.id,
        shorts: bookShorts,
      }}
      page={pageRow}
      blocks={blocks ?? []}
      volumes={volumes ?? []}
      sections={sections ?? []}
      prevPageNumber={prevPage?.page_number ?? null}
      nextPageNumber={nextPage?.page_number ?? null}
      initialPrefs={
        ctx.profile?.reading_preferences || {
          fontFamily: 'amiri',
          fontSize: 22,
          lineHeight: 2.1,
          showHarakat: true,
          readerTheme: 'parchment',
        }
      }
    />
  );
}
