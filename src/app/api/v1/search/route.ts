import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { embedSearchQuery } from '@/lib/search/embed';
import { normalizeArabicForSearch } from '@/lib/arabic/normalize';
import { isQdrantConfigured, scrollQdrantTextMatches } from '@/lib/search/qdrant';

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
  nextPageOffset?: string | number | null;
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
  if (query.length < 2) {
    return NextResponse.json(
      { error: 'Please enter at least 2 characters to search.' },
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

  // Text Search (keyword / phrase): search across ALL books in Qdrant via scroll API
  // Zero LLM / Gemini calls and no 10-book restriction.
  if ((mode === 'keyword' || mode === 'phrase') && isQdrantConfigured()) {
    const qdrantRes = await scrollQdrantTextMatches({
      query,
      matchDiacritics: Boolean(body.matchDiacritics),
      mode,
      madhhabs: body.madhhabs?.length ? body.madhhabs : undefined,
      bookIds: body.bookIds?.length ? body.bookIds : undefined,
      limit: Math.min(Math.max(1, body.limit ?? 50), 50),
      offset: body.nextPageOffset ?? null,
    });

    // Enrich book titles/slugs from Supabase if any hit is missing them
    const missingTitleBookIds = Array.from(
      new Set(
        qdrantRes.hits
          .filter((h) => !h.bookTitleAr && h.bookId)
          .map((h) => h.bookId)
      )
    );
    const bookMetaMap = new Map<string, { slug: string; title_ar: string }>();
    if (missingTitleBookIds.length > 0) {
      const { data: booksData } = await supabase
        .from('books')
        .select('id, slug, title_ar')
        .in('id', missingTitleBookIds);
      for (const b of booksData || []) {
        bookMetaMap.set(b.id, { slug: b.slug || '', title_ar: b.title_ar || '' });
      }
    }

    const results = qdrantRes.hits.map((h) => {
      const meta = bookMetaMap.get(h.bookId);
      const bookSlug = h.bookSlug || meta?.slug || '';
      const bookTitleAr = h.bookTitleAr || meta?.title_ar || '';
      return {
        text_block_id: h.textBlockId,
        book_id: h.bookId,
        book_slug: bookSlug,
        book_title_ar: bookTitleAr,
        author_name_ar: h.authorNameAr,
        edition_name_ar: '',
        volume_number: h.volumeNumber,
        volume_label: h.volumeLabel,
        page_number: h.pageNumber,
        printed_page_number: h.printedPageNumber,
        section_title_ar: h.sectionTitleAr,
        original_text: h.originalText,
        readerUrl: `/read/${bookSlug}/${h.pageNumber}#tb-${h.textBlockId}`,
      };
    });

    if (!body.nextPageOffset) {
      await supabase.from('search_history').insert({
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
      });
    }

    return NextResponse.json({
      query,
      mode,
      semanticActive: false,
      count: results.length,
      nextPageOffset: qdrantRes.nextPageOffset,
      results,
    });
  }

  // Embed query only for semantic or hybrid modes
  let queryVector: string | null = null;
  let embeddingModel = 'gemini-embedding-001';
  if (mode === 'semantic' || mode === 'hybrid') {
    const emb = await embedSearchQuery(query);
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
        type: mode === 'phrase' ? 'phrase' : 'websearch',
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

  // Best-effort log to private search_history
  await supabase.from('search_history').insert({
    user_id: ctx.user.id,
    query_text: query,
    search_type: mode === 'phrase' ? 'exact' : mode,
    filters: {
      matchDiacritics: Boolean(body.matchDiacritics),
      madhhabs: body.madhhabs || [],
      categoryIds: body.categoryIds || [],
      bookIds: body.bookIds || [],
    },
    results_count: rows.length,
  });

  const results = rows.map((row: Record<string, unknown>) => ({
    ...row,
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
