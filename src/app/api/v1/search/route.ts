import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { embedSearchQuery } from '@/lib/search/embed';
import { getAiAccess } from '@/lib/ai/access';
import { runWithBetaKey } from '@/lib/ai/keys';
import { isAiPausedFor } from '@/lib/ai/pause';
import { normalizeArabicForSearch } from '@/lib/arabic/normalize';
import { searchCompressedVolumesGrouped } from '@/lib/library/compressedStorage';

interface SearchRequestBody {
  query?: string;
  mode?: 'keyword' | 'phrase' | 'semantic' | 'hybrid';
  matchDiacritics?: boolean;
  categoryIds?: string[];
  authorIds?: string[];
  madhhabs?: string[];
  bookIds?: string[];
  volumeNumber?: number | null;
  printedPageFrom?: number | null;
  printedPageTo?: number | null;
  limit?: number;
  offset?: number;
  perBookLimit?: number;
  perBookOffset?: number;
  bookOffset?: number;
  nextPageOffset?: string | number | null;
}

/**
 * Trims oversized full-page text (~10KB+ commentary pages) into a compact ~520-char
 * window around the first matched term so search responses stay fast over mobile networks.
 */
function buildCompactSearchSnippet(rawText: string, query: string, maxLen = 520): string {
  const cleaned = rawText.replace(/<\/?s\d+>/gi, ' ').replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;

  const normQuery = normalizeArabicForSearch(query).trim();
  const tokens = normQuery.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return `${cleaned.slice(0, maxLen)}…`;

  const normCleaned = normalizeArabicForSearch(cleaned);
  let normIdx = normCleaned.indexOf(normQuery);
  if (normIdx === -1) {
    for (const tok of tokens) {
      const idx = normCleaned.indexOf(tok);
      if (idx !== -1) {
        normIdx = idx;
        break;
      }
      if (tok.startsWith('ال') && tok.length > 3) {
        const stemIdx = normCleaned.indexOf(tok.slice(2));
        if (stemIdx !== -1) {
          normIdx = stemIdx;
          break;
        }
      }
    }
  }
  if (normIdx === -1) return `${cleaned.slice(0, maxLen)}…`;

  // Approximate character offset in cleaned text (normalized text is <= cleaned length)
  const ratio = normCleaned.length > 0 ? normIdx / normCleaned.length : 0;
  const approxCenter = Math.floor(ratio * cleaned.length);
  const half = Math.floor(maxLen / 2);
  let start = Math.max(0, approxCenter - half);
  let end = Math.min(cleaned.length, start + maxLen);
  if (end - start < maxLen) {
    start = Math.max(0, end - maxLen);
  }
  const prefix = start > 0 ? '…' : '';
  const suffix = end < cleaned.length ? '…' : '';
  return `${prefix}${cleaned.slice(start, end).trim()}${suffix}`;
}

/**
 * POST /api/v1/search
 * Hybrid Search API (PostgreSQL FTS + pgvector RRF) enforced under the caller's JWT/RLS.
 */
export async function POST(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return NextResponse.json(
      { error: 'Supabase is not configured yet.', results: [] },
      { status: 503 }
    );
  }
  if (!ctx.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  let body: SearchRequestBody;
  try {
    body = (await request.json()) as SearchRequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const query = (body.query || '').trim();
  if (query.length < 2 || query.length > 500) {
    return NextResponse.json(
      { error: 'Please enter between 2 and 500 characters to search.' },
      { status: 400 }
    );
  }

  const mode = ['keyword', 'phrase', 'semantic', 'hybrid'].includes(body.mode || '')
    ? (body.mode as 'keyword' | 'phrase' | 'semantic' | 'hybrid')
    : 'keyword';

  const supabase = await createServerSupabaseClient();

  // Per-user rate limit: 30 searches per 60 seconds (Admins are exempt)
  if (!ctx.isAdmin) {
    const { data: allowed } = await supabase.rpc('consume_rate_limit', {
      p_scope: 'search',
      p_limit: 30,
      p_window_seconds: 60,
    });

    if (allowed === false) {
      return NextResponse.json(
        { error: 'Rate limit exceeded. Please wait a moment and try again.' },
        { status: 429 }
      );
    }
  }

  // Text Search (keyword / phrase): 100% full-book PostgreSQL GIN search grouped by book_id
  // Zero LLM calls, returns every matching book with exact total count + initial hits per book.
  if (mode === 'keyword' || mode === 'phrase') {
    const perBookLimit = Math.min(Math.max(1, body.perBookLimit ?? 5), 50);
    const perBookOffset = Math.max(0, body.perBookOffset ?? 0);

    const { data: groupedData, error: groupedError } = await supabase.rpc(
      'search_books_grouped',
      {
        p_query: query,
        p_mode: mode,
        p_match_diacritics: Boolean(body.matchDiacritics),
        p_category_ids: body.categoryIds?.length ? body.categoryIds : null,
        p_author_ids: body.authorIds?.length ? body.authorIds : null,
        p_madhhabs: body.madhhabs?.length ? body.madhhabs : null,
        p_book_ids: body.bookIds?.length ? body.bookIds : null,
        p_volume_number: body.volumeNumber ?? null,
        p_printed_page_from: body.printedPageFrom ?? null,
        p_printed_page_to: body.printedPageTo ?? null,
        p_per_book_limit: perBookLimit,
        p_per_book_offset: perBookOffset,
        p_max_books: 100,
      }
    );

    if (!groupedError && Array.isArray(groupedData) && groupedData.length > 0) {
      const results = (groupedData as Array<Record<string, unknown>>).map((row) => ({
        ...row,
        book_total_matches: Number(row.book_total_matches ?? 1),
        book_hit_rank: Number(row.book_hit_rank ?? 1),
        original_text: buildCompactSearchSnippet(String(row.original_text || ''), query),
        readerUrl: `/read/${row.book_slug}/${row.page_number}#tb-${row.text_block_id}`,
      }));

      if (perBookOffset === 0) {
        void Promise.resolve(
          supabase.from('search_history').insert({
            user_id: ctx.user.id,
            query_text: query,
            search_type: mode === 'phrase' ? 'exact' : mode,
            filters: {
              matchDiacritics: Boolean(body.matchDiacritics),
              madhhabs: body.madhhabs || [],
              categoryIds: body.categoryIds || [],
              bookIds: body.bookIds || [],
            },
            results_count: results.length,
          })
        ).catch(() => {});
      }

      return NextResponse.json({
        query,
        mode,
        semanticActive: false,
        grouped: true,
        count: results.length,
        nextPageOffset: null,
        results,
      });
    }

    // Compressed Storage Search (.json.gz volumes — covers all 252+ existing & future compressed books)
    let volQuery = supabase
      .from('volumes')
      .select(
        'book_id, volume_number, volume_label, storage_path, books!inner(id, slug, title_ar, madhhab, category_id, publication_status)'
      )
      .eq('books.publication_status', 'published')
      .not('storage_path', 'is', null);

    if (body.bookIds?.length) volQuery = volQuery.in('book_id', body.bookIds);
    if (body.madhhabs?.length) volQuery = volQuery.in('books.madhhab', body.madhhabs);
    if (body.categoryIds?.length) volQuery = volQuery.in('books.category_id', body.categoryIds);
    if (body.volumeNumber != null) volQuery = volQuery.eq('volume_number', body.volumeNumber);

    const { data: volumeRows } = await volQuery.order('volume_number', { ascending: true });
    const allDescriptors = (volumeRows || [])
      .map((v) => {
        const b = Array.isArray(v.books) ? v.books[0] : v.books;
        if (!v.storage_path || !b?.slug) return null;
        return {
          book_id: v.book_id as string,
          book_slug: b.slug as string,
          book_title_ar: (b.title_ar as string) || '',
          volume_number: Number(v.volume_number ?? 1),
          volume_label: (v.volume_label as string | null) ?? null,
          storage_path: v.storage_path as string,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    // Group volumes by complete book so every book's ALL volumes are searched together
    const bookMap = new Map<string, typeof allDescriptors>();
    for (const d of allDescriptors) {
      const list = bookMap.get(d.book_id);
      if (list) list.push(d);
      else bookMap.set(d.book_id, [d]);
    }
    const bookGroups = Array.from(bookMap.values()).sort((a, b) =>
      (a[0]?.book_title_ar || '').localeCompare(b[0]?.book_title_ar || '')
    );

    const isSingleBookQuery = (body.bookIds?.length || 0) === 1;
    const bookOffset = Math.max(0, Number(body.bookOffset ?? 0));
    let batchDescriptors = allDescriptors;
    let nextBookOffset: number | null = null;
    let scannedBooks = bookGroups.length;

    if (!isSingleBookQuery && bookGroups.length > 0) {
      const MAX_BATCH_VOLUMES = 55;
      const selected: typeof allDescriptors = [];
      let endIdx = bookOffset;
      while (endIdx < bookGroups.length) {
        const grp = bookGroups[endIdx];
        if (selected.length > 0 && selected.length + grp.length > MAX_BATCH_VOLUMES) {
          break;
        }
        selected.push(...grp);
        endIdx += 1;
      }
      batchDescriptors = selected;
      scannedBooks = Math.min(endIdx, bookGroups.length);
      nextBookOffset = endIdx < bookGroups.length ? endIdx : null;
    }

    const compressedHits = await searchCompressedVolumesGrouped(batchDescriptors, query, {
      mode,
      matchDiacritics: Boolean(body.matchDiacritics),
      perBookLimit,
      perBookOffset,
      maxBooks: 100,
    });

    const results = compressedHits.map((h) => ({
      ...h,
      edition_name_ar: '',
      printed_page_number: null,
      section_title_ar: null,
      original_text: buildCompactSearchSnippet(h.original_text, query),
      readerUrl: `/read/${h.book_slug}/${h.page_number}`,
    }));

    if (perBookOffset === 0 && bookOffset === 0) {
      void Promise.resolve(
        supabase.from('search_history').insert({
          user_id: ctx.user.id,
          query_text: query,
          search_type: mode === 'phrase' ? 'exact' : mode,
          filters: {
            matchDiacritics: Boolean(body.matchDiacritics),
            madhhabs: body.madhhabs || [],
            categoryIds: body.categoryIds || [],
            bookIds: body.bookIds || [],
          },
          results_count: results.length,
        })
      ).catch(() => {});
    }

    return NextResponse.json({
      query,
      mode,
      semanticActive: false,
      grouped: true,
      count: results.length,
      nextBookOffset,
      scanProgress: {
        scannedBooks,
        totalBooks: bookGroups.length,
      },
      nextPageOffset: null,
      results,
    });
  }

  // Embed query only for semantic or hybrid modes (without AI access, or while AI is stopped, the search is by keyword only)
  let queryVector: string | null = null;
  let embeddingModel = 'gemini-embedding-001';
  const access = mode === 'semantic' || mode === 'hybrid' ? await getAiAccess(ctx) : null;
  if (access && !(await isAiPausedFor(ctx))) {
    const embed = () => embedSearchQuery(query, ctx.isAdmin);
    const emb = await (access === 'beta' ? runWithBetaKey(embed) : embed());
    embeddingModel = emb.model;
    if (emb.vector) {
      queryVector = `[${emb.vector.join(',')}]`;
    }
  }

  const { data, error } = await supabase.rpc('hybrid_search', {
    p_query: query,
    p_query_embedding: queryVector,
    p_mode: queryVector ? mode : mode === 'semantic' ? 'keyword' : mode,
    p_match_diacritics: Boolean(body.matchDiacritics),
    p_category_ids: body.categoryIds?.length ? body.categoryIds : null,
    p_author_ids: body.authorIds?.length ? body.authorIds : null,
    p_madhhabs: body.madhhabs?.length ? body.madhhabs : null,
    p_book_ids: body.bookIds?.length ? body.bookIds : null,
    p_volume_number: body.volumeNumber ?? null,
    p_printed_page_from: body.printedPageFrom ?? null,
    p_printed_page_to: body.printedPageTo ?? null,
    p_embedding_model: embeddingModel,
    p_limit: Math.min(Math.max(1, body.limit ?? 20), 50),
    p_offset: Math.max(0, body.offset ?? 0),
  });

  let rows: Record<string, unknown>[] = [];

  if (error) {
    // Fallback to direct GIN FTS on text_blocks if hybrid_search RPC permission is restricted
    const normalized = normalizeArabicForSearch(query).trim();
    const limitVal = Math.min(Math.max(1, body.limit ?? 20), 50);
    const offsetVal = Math.max(0, body.offset ?? 0);

    let fallbackQuery = supabase
      .from('text_blocks')
      .select(
        'id, book_id, volume_number, page_number, original_text, books!inner(slug, title_ar, category_id, madhhab, publication_status)'
      )
      .eq('books.publication_status', 'published')
      .textSearch('search_vector', normalized, {
        type: 'websearch',
        config: 'simple',
      })
      .range(offsetVal, offsetVal + limitVal - 1);

    if (body.bookIds?.length) fallbackQuery = fallbackQuery.in('book_id', body.bookIds);
    if (body.categoryIds?.length) fallbackQuery = fallbackQuery.in('books.category_id', body.categoryIds);
    if (body.madhhabs?.length) fallbackQuery = fallbackQuery.in('books.madhhab', body.madhhabs);
    if (body.volumeNumber != null) fallbackQuery = fallbackQuery.eq('volume_number', body.volumeNumber);

    const { data: fbData, error: fbError } = await fallbackQuery;
    if (fbError) {
      return NextResponse.json({ error: error.message, results: [] }, { status: 500 });
    }

    rows = (fbData || []).map((item) => {
      const bookObj = Array.isArray(item.books) ? item.books[0] : item.books;
      return {
        text_block_id: item.id,
        book_id: item.book_id,
        book_slug: bookObj?.slug || '',
        book_title_ar: bookObj?.title_ar || '',
        author_name_ar: null,
        edition_name_ar: '',
        volume_number: item.volume_number,
        volume_label: null,
        page_number: item.page_number,
        printed_page_number: null,
        section_title_ar: null,
        original_text: item.original_text,
      };
    });
  } else {
    rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
  }

  // Best-effort non-blocking log to private search_history
  void Promise.resolve(
    supabase.from('search_history').insert({
      user_id: ctx.user.id,
      query_text: query,
      search_type: mode,
      filters: {
        matchDiacritics: Boolean(body.matchDiacritics),
        madhhabs: body.madhhabs || [],
        categoryIds: body.categoryIds || [],
        bookIds: body.bookIds || [],
      },
      results_count: rows.length,
    })
  ).catch(() => {});

  const results = rows.map((row: Record<string, unknown>) => ({
    ...row,
    original_text: buildCompactSearchSnippet(String(row.original_text || ''), query),
    readerUrl: `/read/${row.book_slug}/${row.page_number}#tb-${row.text_block_id}`,
  }));

  return NextResponse.json({
    query,
    mode,
    semanticActive: Boolean(queryVector),
    count: results.length,
    results,
  });
}
