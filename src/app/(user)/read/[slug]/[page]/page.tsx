import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { loadCompressedVolume, loadPageBlocksFromStorage } from '@/lib/library/compressedStorage';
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
    .select(
      'id, slug, title_ar, title_en, category_id, madhhab, subject, original_source, total_volumes, description_ar, description_en, source_metadata'
    )
    .eq('slug', slug)
    .maybeSingle();

  if (!book) {
    notFound();
  }

  const [{ data: authorJoin }, { data: edition }, { data: categoryRow }] = await Promise.all([
    supabase
      .from('book_authors')
      .select(
        'authors(name_ar, name_en, kunya_ar, laqab_ar, death_year_hijri, death_year_gregorian, madhhab, biography_ar, biography_en)'
      )
      .eq('book_id', book.id)
      .order('author_order', { ascending: true })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('book_editions')
      .select(
        'id, edition_name_ar, edition_name_en, publisher_ar, publisher_en, investigator_ar, edition_number, publication_year_hijri, publication_year_gregorian'
      )
      .eq('book_id', book.id)
      .order('is_default', { ascending: false })
      .limit(1)
      .maybeSingle(),
    book.category_id
      ? supabase
          .from('categories')
          .select('name_ar, name_en')
          .eq('id', book.category_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  if (!edition) {
    notFound();
  }

  const [{ data: initialPages }, { data: volumes }, { data: sections }] = await Promise.all([
    supabase
      .from('pages')
      .select('id, volume_id, volume_number, volume_label, page_number, printed_page_number')
      .eq('edition_id', edition.id)
      .gte('page_number', pageNumber)
      .order('page_number', { ascending: true })
      .limit(3),
    supabase
      .from('volumes')
      .select('id, volume_number, volume_label, title_ar, start_page, end_page, storage_path')
      .eq('edition_id', edition.id)
      .order('volume_number', { ascending: true }),
    supabase
      .from('book_sections')
      .select('id, volume_id, title_ar, section_level, start_page_number')
      .eq('edition_id', edition.id)
      .order('sort_order', { ascending: true })
      .limit(2500),
  ]);

  let pageRow = initialPages?.find((p) => p.page_number === pageNumber) || null;
  let syntheticPrevPage: number | null = null;
  let syntheticNextPage: number | null = null;
  const blocksByPageId = new Map<
    string,
    Array<{ id: string; block_position: number; original_text: string; block_type: string }>
  >();
  let effectiveInitialPages = initialPages || [];

  // Zero-DB-bloat support: if the book's pages live purely in compressed storage (HuggingFace / R2 / Supabase Storage),
  // synthesize page rows directly from volumes.storage_path without needing rows in public.pages or public.text_blocks!
  if (!pageRow && volumes && volumes.length > 0) {
    const typedVols = volumes as Array<{
      id: string;
      volume_number: number;
      volume_label?: string | null;
      title_ar?: string | null;
      start_page: number;
      end_page: number;
      storage_path?: string | null;
    }>;
    const primaryVol =
      typedVols.find(
        (v) => v.storage_path && pageNumber >= v.start_page && pageNumber <= v.end_page
      ) || typedVols.find((v) => Boolean(v.storage_path));

    const volCandidates = [
      ...(primaryVol ? [primaryVol] : []),
      ...typedVols.filter((v) => v.storage_path && v.id !== primaryVol?.id),
    ];

    for (const matchingVol of volCandidates) {
      if (!matchingVol.storage_path) continue;
      const volPayload = await loadCompressedVolume(matchingVol.storage_path);
      if (volPayload && volPayload.pages) {
        const sortedPageNums = Object.keys(volPayload.pages)
          .map((k) => Number.parseInt(k, 10))
          .filter((n) => !Number.isNaN(n) && Boolean(volPayload.pages[String(n)]))
          .sort((a, b) => a - b);

        if (sortedPageNums.length > 0) {
          // Snap cleanly to the requested page or the nearest available real page (never 404 on blank opening pages!)
          let startIdx = sortedPageNums.findIndex((n) => n >= pageNumber);
          if (startIdx === -1) startIdx = sortedPageNums.length - 1;

          const windowPages = sortedPageNums.slice(startIdx, startIdx + 5);
          const synthList: typeof effectiveInitialPages = [];

          for (const pNum of windowPages) {
            const text = volPayload.pages[String(pNum)];
            if (!text) continue;
            const synthId = `gz-page-${matchingVol.id}-${pNum}`;
            synthList.push({
              id: synthId,
              page_number: pNum,
              printed_page_number: pNum,
              volume_number: matchingVol.volume_number,
              volume_label: matchingVol.volume_label ?? null,
              volume_id: matchingVol.id,
            });
            blocksByPageId.set(synthId, [
              {
                id: `gz-${volPayload.book_slug}-v${volPayload.volume_number}-p${pNum}`,
                block_position: 1,
                original_text: text,
                block_type: 'body',
              },
            ]);
          }

          if (synthList.length > 0) {
            const maxEndPage = Math.max(...typedVols.map((v) => v.end_page || 1), windowPages[0]);
            const minStartPage = Math.min(...typedVols.map((v) => v.start_page || 1), windowPages[0]);
            const resolvedPageNum = windowPages[0];

            effectiveInitialPages = synthList;
            pageRow = synthList[0];
            syntheticPrevPage =
              startIdx > 0
                ? sortedPageNums[startIdx - 1]
                : resolvedPageNum > minStartPage
                  ? resolvedPageNum - 1
                  : null;
            syntheticNextPage =
              startIdx + 1 < sortedPageNums.length
                ? sortedPageNums[startIdx + 1]
                : resolvedPageNum < maxEndPage
                  ? resolvedPageNum + 1
                  : null;
            break;
          }
        }
      }
    }
  }

  if (!pageRow) {
    if (volumes && volumes.length > 0) {
      return (
        <div className="max-w-xl mx-auto my-12 rounded-2xl border border-[#E8D5A5] dark:border-border bg-surface p-8 text-center space-y-3 shadow-sm">
          <h1 dir="rtl" lang="ar" className="font-arabic text-xl font-bold text-foreground">
            {book.title_ar}
          </h1>
          <p className="text-sm text-muted-foreground">
            This book&apos;s compressed volume is still syncing to CDN storage. Please finish uploading or try again shortly.
          </p>
          <Link
            href="/library"
            className="inline-flex items-center px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold"
          >
            Back to Library
          </Link>
        </div>
      );
    }
    notFound();
  }

  const isSyntheticStorageBook = pageRow.id.startsWith('gz-page-');
  const initialPageIds = isSyntheticStorageBook ? [] : effectiveInitialPages.map((p) => p.id);

  const [{ data: allInitialBlocks }, { data: prevPage }, { data: nextPage }] = isSyntheticStorageBook
    ? [
        { data: [] },
        { data: syntheticPrevPage ? { page_number: syntheticPrevPage } : null },
        { data: syntheticNextPage ? { page_number: syntheticNextPage } : null },
      ]
    : await Promise.all([
        supabase
          .from('text_blocks')
          .select('id, page_id, block_position, original_text, block_type')
          .in('page_id', initialPageIds)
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

  for (const b of allInitialBlocks || []) {
    const list = blocksByPageId.get(b.page_id) || [];
    list.push({
      id: b.id,
      block_position: b.block_position,
      original_text: b.original_text,
      block_type: b.block_type,
    });
    blocksByPageId.set(b.page_id, list);
  }

  // Fallback to gzip-compressed volume storage only if a DB page's text_blocks are empty
  const pagesNeedingStorage = isSyntheticStorageBook
    ? []
    : effectiveInitialPages.filter((p) => (blocksByPageId.get(p.id) || []).length === 0);
  if (pagesNeedingStorage.length > 0) {
    const volPathById = new Map<string, string>();
    for (const v of (volumes as Array<{ id: string; storage_path?: string | null }> | null) || []) {
      if (v.storage_path) volPathById.set(v.id, v.storage_path);
    }

    if (volPathById.size > 0) {
      await Promise.all(
        pagesNeedingStorage.map(async (p) => {
          const sp = volPathById.get(p.volume_id);
          if (!sp) return;
          const gzBlocks = await loadPageBlocksFromStorage(sp, p.page_number);
          if (gzBlocks.length > 0) {
            blocksByPageId.set(p.id, gzBlocks);
          }
        })
      );
    }
  }

  const blocks = blocksByPageId.get(pageRow.id) || [];
  const initialExtraPages = effectiveInitialPages
    .filter((p) => p.id !== pageRow.id)
    .map((p) => ({
      page: p,
      blocks: blocksByPageId.get(p.id) || [],
    }));

  type AuthorMeta = {
    name_ar?: string;
    name_en?: string;
    kunya_ar?: string;
    laqab_ar?: string;
    death_year_hijri?: number | null;
    death_year_gregorian?: number | null;
    madhhab?: string;
    biography_ar?: string;
    biography_en?: string;
  };

  const authorObj = authorJoin?.authors as AuthorMeta | AuthorMeta[] | null | undefined;
  const author = Array.isArray(authorObj) ? authorObj[0] : authorObj;

  const rawMeta = book.source_metadata as { shorts?: Record<string, string> } | null | undefined;
  const bookShorts = rawMeta?.shorts ?? undefined;

  return (
    <TurathiReader
      book={{
        id: book.id,
        slug: book.slug,
        title_ar: book.title_ar,
        title_en: book.title_en || '',
        madhhab: book.madhhab || '',
        subject: book.subject || '',
        original_source: book.original_source || '',
        total_volumes: book.total_volumes || 1,
        description_ar: book.description_ar || '',
        description_en: book.description_en || '',
        category_name_ar: categoryRow?.name_ar || '',
        category_name_en: categoryRow?.name_en || '',
        author_name_ar: author?.name_ar || '',
        author_name_en: author?.name_en || '',
        author_kunya_ar: author?.kunya_ar || '',
        author_laqab_ar: author?.laqab_ar || '',
        author_death_hijri: author?.death_year_hijri ?? null,
        author_death_gregorian: author?.death_year_gregorian ?? null,
        author_madhhab: author?.madhhab || '',
        author_biography_ar: author?.biography_ar || '',
        author_biography_en: author?.biography_en || '',
        edition_id: edition.id,
        edition_name_ar: edition.edition_name_ar || '',
        edition_name_en: edition.edition_name_en || '',
        publisher_ar: edition.publisher_ar || '',
        publisher_en: edition.publisher_en || '',
        investigator_ar: edition.investigator_ar || '',
        edition_number: edition.edition_number || '',
        publication_year_hijri: edition.publication_year_hijri ?? null,
        publication_year_gregorian: edition.publication_year_gregorian ?? null,
        shorts: bookShorts,
      }}
      page={pageRow}
      blocks={blocks}
      initialExtraPages={initialExtraPages}
      volumes={volumes ?? []}
      sections={sections ?? []}
      prevPageNumber={prevPage?.page_number ?? null}
      nextPageNumber={nextPage?.page_number ?? null}
      userId={ctx.user?.id ?? null}
      initialPrefs={
        ctx.profile?.reading_preferences || {
          fontFamily: 'amiri',
          fontSize: 22,
          lineHeight: 2.1,
          showHarakat: true,
          readerTheme: 'parchment',
          zoom: 100,
          pageMode: 'scrollable',
        }
      }
    />
  );
}
