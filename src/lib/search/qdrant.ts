// ============================================================================
// FUNUN AI (فنون AI) — Server-Only Qdrant Cloud Semantic Vector Search Client
// Exhaustive multi-book retrieval (up to 10 books, limit 80, score_threshold 0.45).
// SECURITY: Never import this module in client components.
// ============================================================================

export const MAX_QDRANT_BOOKS = 10;
export const DEFAULT_QDRANT_LIMIT = 80;
export const DEFAULT_QDRANT_SCORE_THRESHOLD = 0.45;

export interface QdrantSearchFilter {
  bookIds?: string[];
  categoryIds?: string[];
  limit?: number;
  scoreThreshold?: number;
}

export interface QdrantVectorHit {
  textBlockId: string;
  bookId: string;
  bookSlug?: string;
  volumeNumber?: number;
  pageNumber?: number;
  score: number;
}

const DEFAULT_COLLECTION = 'funun_pages';

function getQdrantConfig(): { url: string; apiKey: string; collection: string } {
  const url = (process.env.QDRANT_URL || '').trim().replace(/\/+$/, '');
  const apiKey = (process.env.QDRANT_API_KEY || '').trim();
  const collection = (process.env.QDRANT_COLLECTION || DEFAULT_COLLECTION).trim();
  return { url, apiKey, collection };
}

export function isQdrantConfigured(): boolean {
  const { url, apiKey } = getQdrantConfig();
  return url.length > 0 && apiKey.length > 0;
}

/**
 * Searches Qdrant Cloud for the semantically closest classical Arabic book pages
 * to a 768-dim query embedding (works across Malayalam, Arabic, and English queries).
 */
export async function searchQdrantVectors(
  vector: number[],
  options: QdrantSearchFilter = {}
): Promise<QdrantVectorHit[]> {
  const { url, apiKey, collection } = getQdrantConfig();
  if (!url || !apiKey || !Array.isArray(vector) || vector.length === 0) {
    return [];
  }

  const must: Array<Record<string, unknown>> = [];
  const selectedBookIds = (options.bookIds || []).filter(Boolean).slice(0, MAX_QDRANT_BOOKS);
  if (selectedBookIds.length > 0) {
    must.push({ key: 'book_id', match: { any: selectedBookIds } });
  }
  if (options.categoryIds && options.categoryIds.length > 0) {
    must.push({ key: 'category_id', match: { any: options.categoryIds } });
  }

  const limit = Math.min(Math.max(1, options.limit ?? DEFAULT_QDRANT_LIMIT), DEFAULT_QDRANT_LIMIT);
  const scoreThreshold =
    typeof options.scoreThreshold === 'number'
      ? options.scoreThreshold
      : DEFAULT_QDRANT_SCORE_THRESHOLD;

  const body: Record<string, unknown> = {
    vector,
    limit,
    score_threshold: scoreThreshold,
    with_payload: ['text_block_id', 'book_id', 'book_slug', 'volume_number', 'page_number'],
    with_vector: false,
  };
  if (must.length > 0) {
    body.filter = { must };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);

  try {
    const res = await fetch(
      `${url}/collections/${encodeURIComponent(collection)}/points/search`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-key': apiKey,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      }
    );

    if (!res.ok) {
      return [];
    }

    const data = (await res.json().catch(() => ({}))) as {
      result?: Array<{
        id?: string | number;
        score?: number;
        payload?: {
          text_block_id?: string;
          book_id?: string;
          book_slug?: string;
          volume_number?: number;
          page_number?: number;
        };
      }>;
    };

    const hits: QdrantVectorHit[] = [];
    for (const item of data.result || []) {
      const textBlockId = item.payload?.text_block_id || String(item.id || '');
      if (!textBlockId) continue;
      hits.push({
        textBlockId,
        bookId: item.payload?.book_id || '',
        bookSlug: item.payload?.book_slug,
        volumeNumber: item.payload?.volume_number,
        pageNumber: item.payload?.page_number,
        score: typeof item.score === 'number' ? item.score : 0,
      });
    }
    return hits;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export interface QdrantTextScrollOptions {
  query: string;
  matchDiacritics?: boolean;
  mode?: 'keyword' | 'phrase';
  madhhabs?: string[];
  bookIds?: string[];
  limit?: number;
  offset?: string | number | null;
}

export interface QdrantTextScrollHit {
  textBlockId: string;
  bookId: string;
  bookSlug: string;
  bookTitleAr: string;
  authorNameAr: string | null;
  volumeNumber: number;
  volumeLabel: string | null;
  pageNumber: number;
  printedPageNumber: number | null;
  sectionTitleAr: string | null;
  originalText: string;
}

export interface QdrantTextScrollResult {
  hits: QdrantTextScrollHit[];
  nextPageOffset: string | number | null;
}

const QDRANT_HARAKAT_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const QDRANT_TATWEEL_RE = /\u0640/g;

/**
 * Normalizes Arabic text for Qdrant full-text matching (strips harakat, tatweel,
 * and normalizes alif/hamza forms أ/إ/آ/ٱ -> ا).
 */
export function normalizeArabicForQdrantText(input: string): string {
  if (!input) return '';
  return input
    .replace(QDRANT_HARAKAT_RE, '')
    .replace(QDRANT_TATWEEL_RE, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Searches across ALL books in Qdrant using the `scroll` API + `multilingual`
 * full-text payload index (`match: { text }`) with pagination (`limit` + `next_page_offset`).
 * Zero LLM/Gemini calls.
 */
export async function scrollQdrantTextMatches(
  options: QdrantTextScrollOptions
): Promise<QdrantTextScrollResult> {
  const { url, apiKey, collection } = getQdrantConfig();
  const rawQuery = (options.query || '').trim();
  const normalizedQuery = normalizeArabicForQdrantText(rawQuery);
  if (!url || !apiKey || normalizedQuery.length < 2) {
    return { hits: [], nextPageOffset: null };
  }

  const must: Array<Record<string, unknown>> = [
    { key: 'text', match: { text: normalizedQuery } },
  ];
  if (options.bookIds && options.bookIds.length > 0) {
    must.push({ key: 'book_id', match: { any: options.bookIds } });
  }
  if (options.madhhabs && options.madhhabs.length > 0) {
    must.push({ key: 'madhhab', match: { any: options.madhhabs } });
  }

  const limit = Math.min(Math.max(1, options.limit ?? 50), 50);
  const body: Record<string, unknown> = {
    filter: { must },
    limit,
    with_payload: [
      'text_block_id',
      'book_id',
      'book_slug',
      'book_title_ar',
      'author_name_ar',
      'volume_number',
      'volume_label',
      'page_number',
      'printed_page_number',
      'section_title_ar',
      'original_text',
      'text',
    ],
    with_vector: false,
  };

  if (options.offset !== undefined && options.offset !== null && options.offset !== '') {
    body.offset = options.offset;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);

  try {
    const res = await fetch(
      `${url}/collections/${encodeURIComponent(collection)}/points/scroll`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-key': apiKey,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      }
    );

    if (!res.ok) {
      return { hits: [], nextPageOffset: null };
    }

    const data = (await res.json().catch(() => ({}))) as {
      result?: {
        points?: Array<{
          id?: string | number;
          payload?: {
            text_block_id?: string;
            book_id?: string;
            book_slug?: string;
            book_title_ar?: string;
            author_name_ar?: string | null;
            volume_number?: number;
            volume_label?: string | null;
            page_number?: number;
            printed_page_number?: number | null;
            section_title_ar?: string | null;
            original_text?: string;
            text?: string;
          };
        }>;
        next_page_offset?: string | number | null;
      };
    };

    const rawPoints = data.result?.points || [];
    const nextPageOffset = data.result?.next_page_offset ?? null;

    const hits: QdrantTextScrollHit[] = [];
    for (const pt of rawPoints) {
      const p = pt.payload || {};
      const orig = p.original_text || p.text || '';
      const norm = p.text || normalizeArabicForQdrantText(orig);

      // Strict exact-diacritics or exact-phrase post-filter within the batch
      if (options.matchDiacritics && !orig.includes(rawQuery)) {
        continue;
      }
      if (options.mode === 'phrase' && !options.matchDiacritics) {
        if (!norm.includes(normalizedQuery)) {
          continue;
        }
      }

      const textBlockId = p.text_block_id || String(pt.id || '');
      if (!textBlockId) continue;

      hits.push({
        textBlockId,
        bookId: p.book_id || '',
        bookSlug: p.book_slug || '',
        bookTitleAr: p.book_title_ar || '',
        authorNameAr: p.author_name_ar || null,
        volumeNumber: typeof p.volume_number === 'number' ? p.volume_number : 1,
        volumeLabel: p.volume_label ?? null,
        pageNumber: typeof p.page_number === 'number' ? p.page_number : 1,
        printedPageNumber: p.printed_page_number ?? null,
        sectionTitleAr: p.section_title_ar ?? null,
        originalText: orig,
      });
    }

    return { hits, nextPageOffset };
  } catch {
    return { hits: [], nextPageOffset: null };
  } finally {
    clearTimeout(timer);
  }
}
