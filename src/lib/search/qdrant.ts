// ============================================================================
// FUNUN AI (فنون AI) — Server-Only Qdrant Cloud Semantic Vector Search Client
// Exhaustive multi-book retrieval (up to 10 books, limit 80, score_threshold 0.45).
// SECURITY: Never import this module in client components.
// ============================================================================

export const MAX_QDRANT_BOOKS = 1000;
export const DEFAULT_QDRANT_LIMIT = 12;
export const DEFAULT_QDRANT_SCORE_THRESHOLD = 0.35;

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
  const selectedBookIds = (options.bookIds || []).filter(Boolean);
  if (selectedBookIds.length > 0) {
    must.push({ key: 'book_id', match: { any: selectedBookIds } });
  }
  if (options.categoryIds && options.categoryIds.length > 0) {
    must.push({ key: 'category_id', match: { any: options.categoryIds } });
  }

  const limit = Math.min(Math.max(1, options.limit ?? DEFAULT_QDRANT_LIMIT), 24);
  const rawLimit = Math.min(limit * 2, 36);
  const scoreThreshold =
    typeof options.scoreThreshold === 'number'
      ? options.scoreThreshold
      : DEFAULT_QDRANT_SCORE_THRESHOLD;

  const body: Record<string, unknown> = {
    vector,
    limit: rawLimit,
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
      console.error(`[Qdrant] vector search HTTP ${res.status}`);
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

    const deduped = new Map<string, QdrantVectorHit>();
    for (const item of data.result || []) {
      const textBlockId = item.payload?.text_block_id || String(item.id || '');
      if (!textBlockId) continue;
      const score = typeof item.score === 'number' ? item.score : 0;
      const existing = deduped.get(textBlockId);
      if (!existing || score > existing.score) {
        deduped.set(textBlockId, {
          textBlockId,
          bookId: item.payload?.book_id || '',
          bookSlug: item.payload?.book_slug,
          volumeNumber: item.payload?.volume_number,
          pageNumber: item.payload?.page_number,
          score,
        });
      }
    }
    return Array.from(deduped.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  } catch (err) {
    console.error(`[Qdrant] vector search failed:`, err instanceof Error ? err.message : err);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Searches Qdrant Cloud by exact normalized Arabic keyword (`points/scroll` on `text` payload)
 * across all indexed books (including HuggingFace compressed volumes) in ~200ms.
 */
export async function searchQdrantByArabicTerm(
  term: string,
  options: QdrantSearchFilter = {}
): Promise<QdrantVectorHit[]> {
  const { url, apiKey, collection } = getQdrantConfig();
  const normalized = normalizeArabicForQdrantText(term);
  if (!url || !apiKey || normalized.length < 2) {
    return [];
  }

  const must: Array<Record<string, unknown>> = [
    { key: 'text', match: { text: normalized } },
  ];
  const selectedBookIds = (options.bookIds || []).filter(Boolean);
  if (selectedBookIds.length > 0) {
    must.push({ key: 'book_id', match: { any: selectedBookIds } });
  }
  if (options.categoryIds && options.categoryIds.length > 0) {
    must.push({ key: 'category_id', match: { any: options.categoryIds } });
  }

  const limit = Math.min(Math.max(1, options.limit ?? 16), 24);
  const rawLimit = Math.min(limit * 2, 36);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6_000);

  try {
    const res = await fetch(
      `${url}/collections/${encodeURIComponent(collection)}/points/scroll`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-key': apiKey,
        },
        body: JSON.stringify({
          filter: { must },
          limit: rawLimit,
          with_payload: ['text_block_id', 'book_id', 'book_slug', 'volume_number', 'page_number'],
          with_vector: false,
        }),
        signal: controller.signal,
      }
    );

    if (!res.ok) {
      console.error(`[Qdrant] keyword scroll HTTP ${res.status}`);
      return [];
    }
    const data = (await res.json().catch(() => ({}))) as {
      result?: {
        points?: Array<{
          id?: string | number;
          payload?: {
            text_block_id?: string;
            book_id?: string;
            book_slug?: string;
            volume_number?: number;
            page_number?: number;
          };
        }>;
      };
    };

    const deduped = new Map<string, QdrantVectorHit>();
    for (const item of data.result?.points || []) {
      const textBlockId = item.payload?.text_block_id || String(item.id || '');
      if (!textBlockId || deduped.has(textBlockId)) continue;
      deduped.set(textBlockId, {
        textBlockId,
        bookId: item.payload?.book_id || '',
        bookSlug: item.payload?.book_slug,
        volumeNumber: item.payload?.volume_number,
        pageNumber: item.payload?.page_number,
        score: 0.45,
      });
    }
    return Array.from(deduped.values()).slice(0, limit);
  } catch (err) {
    console.error(`[Qdrant] keyword scroll failed:`, err instanceof Error ? err.message : err);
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
  const queryTokens = normalizedQuery.split(/\s+/).filter(Boolean);

  const hits: QdrantTextScrollHit[] = [];
  let cursor: string | number | null | undefined = options.offset ?? null;
  let lastNextPageOffset: string | number | null = null;
  const MAX_SCROLL_PAGES = 5;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);

  try {
    for (let pageIdx = 0; pageIdx < MAX_SCROLL_PAGES; pageIdx++) {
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

      if (cursor !== undefined && cursor !== null && cursor !== '') {
        body.offset = cursor;
      }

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
        break;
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
      lastNextPageOffset = data.result?.next_page_offset ?? null;

      for (const pt of rawPoints) {
        const p = pt.payload || {};
        const orig = p.original_text || p.text || '';
        const norm = p.text || normalizeArabicForQdrantText(orig);

        if (options.matchDiacritics) {
          if (!orig.includes(rawQuery)) continue;
        } else if (options.mode === 'phrase') {
          if (!norm.includes(normalizedQuery)) continue;
        } else {
          // Keyword mode: require every typed word to actually exist in normalized text
          // (prevents Qdrant multilingual stemmer from returning unrelated inflections)
          const allTokensPresent = queryTokens.every((tok) => norm.includes(tok));
          if (!allTokensPresent) continue;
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

      if (!lastNextPageOffset || hits.length >= limit) {
        break;
      }
      cursor = lastNextPageOffset;
    }

    return { hits, nextPageOffset: lastNextPageOffset };
  } catch {
    return { hits, nextPageOffset: null };
  } finally {
    clearTimeout(timer);
  }
}

export interface QdrantRagAllocationOptions {
  vector: number[];
  arabicKeywords?: string[];
  bookIds: string[];
  categoryIds?: string[];
  totalBudget?: number;
  scoreThreshold?: number;
}

/**
 * Dynamic 80-chunk Qdrant RAG retrieval across all selected books:
 * 1. Allocates `initialLimit = Math.floor(80 / selectedBooks.length)` per book and runs
 *    parallel semantic vector + exact Arabic keyword queries per `book_id` (covering
 *    both main text المتن and sub-commentaries/footnotes الحواشي).
 * 2. Unused Quota Redistribution: if `totalUnique < 80`, runs a second Qdrant query
 *    across the selected books (excluding already retrieved point IDs) sorted by
 *    highest relevance score to fill `remainingSlots = 80 - totalUnique`.
 */
export async function retrieveAllocatedQdrantRagChunks(
  options: QdrantRagAllocationOptions
): Promise<QdrantVectorHit[]> {
  const { url, apiKey, collection } = getQdrantConfig();
  const bookIds = Array.from(new Set((options.bookIds || []).filter(Boolean))).slice(0, MAX_QDRANT_BOOKS);
  const defaultBudget = bookIds.length === 1 ? 30 : DEFAULT_QDRANT_LIMIT;
  const totalBudget = Math.min(Math.max(1, options.totalBudget ?? defaultBudget), DEFAULT_QDRANT_LIMIT);
  const scoreThreshold =
    typeof options.scoreThreshold === 'number'
      ? options.scoreThreshold
      : DEFAULT_QDRANT_SCORE_THRESHOLD;

  if (!url || !apiKey || bookIds.length === 0) {
    return [];
  }

  const initialLimit = Math.max(1, Math.floor(totalBudget / bookIds.length));
  const normalizedKeywords = Array.from(
    new Set(
      (options.arabicKeywords || [])
        .map((k) => normalizeArabicForQdrantText(k))
        .filter((k) => k.length >= 2)
    )
  ).slice(0, 2);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18_000);

  const postQdrant = async (path: string, body: Record<string, unknown>) => {
    const res = await fetch(`${url}/collections/${encodeURIComponent(collection)}/${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': apiKey,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return res.json().catch(() => null);
  };

  try {
    // 1. Parallel per-book queries: Semantic Vector Search + Exact Arabic Keyword Scroll
    const perBookResults = await Promise.all(
      bookIds.map(async (bookId) => {
        const bookMust: Array<Record<string, unknown>> = [
          { key: 'book_id', match: { value: bookId } },
        ];
        if (options.categoryIds && options.categoryIds.length > 0) {
          bookMust.push({ key: 'category_id', match: { any: options.categoryIds } });
        }

        const semanticPromise =
          Array.isArray(options.vector) && options.vector.length > 0
            ? postQdrant('points/search', {
                vector: options.vector,
                filter: { must: bookMust },
                limit: initialLimit,
                score_threshold: scoreThreshold,
                with_payload: ['text_block_id', 'book_id', 'book_slug', 'volume_number', 'page_number'],
                with_vector: false,
              })
            : Promise.resolve(null);

        const keywordPromise =
          normalizedKeywords.length > 0
            ? postQdrant('points/scroll', {
                filter: {
                  must: [
                    ...bookMust,
                    { key: 'text', match: { text: normalizedKeywords[0] } },
                  ],
                },
                limit: initialLimit,
                with_payload: ['text_block_id', 'book_id', 'book_slug', 'volume_number', 'page_number'],
                with_vector: false,
              })
            : Promise.resolve(null);

        const [semData, kwData] = await Promise.all([semanticPromise, keywordPromise]);

        const bookHitMap = new Map<string, QdrantVectorHit>();

        const semPoints = (semData?.result || []) as Array<{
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
        for (const item of semPoints) {
          const id = item.payload?.text_block_id || String(item.id || '');
          if (!id) continue;
          bookHitMap.set(id, {
            textBlockId: id,
            bookId: item.payload?.book_id || bookId,
            bookSlug: item.payload?.book_slug,
            volumeNumber: item.payload?.volume_number,
            pageNumber: item.payload?.page_number,
            score: typeof item.score === 'number' ? item.score : 0.5,
          });
        }

        const kwPoints = (kwData?.result?.points || []) as Array<{
          id?: string | number;
          payload?: {
            text_block_id?: string;
            book_id?: string;
            book_slug?: string;
            volume_number?: number;
            page_number?: number;
          };
        }>;
        for (const item of kwPoints) {
          const id = item.payload?.text_block_id || String(item.id || '');
          if (!id) continue;
          const existing = bookHitMap.get(id);
          if (existing) {
            // Boost chunks that match BOTH semantic meaning and exact Arabic keyword
            existing.score = Math.min(1.5, existing.score + 0.25);
          } else {
            bookHitMap.set(id, {
              textBlockId: id,
              bookId: item.payload?.book_id || bookId,
              bookSlug: item.payload?.book_slug,
              volumeNumber: item.payload?.volume_number,
              pageNumber: item.payload?.page_number,
              score: 0.65,
            });
          }
        }

        return Array.from(bookHitMap.values())
          .sort((a, b) => b.score - a.score)
          .slice(0, initialLimit);
      })
    );

    const seenIds = new Set<string>();
    const combinedHits: QdrantVectorHit[] = [];
    for (const bookHits of perBookResults) {
      for (const hit of bookHits) {
        if (seenIds.has(hit.textBlockId)) continue;
        seenIds.add(hit.textBlockId);
        combinedHits.push(hit);
      }
    }

    // 2. Unused Quota Redistribution (Rollover to 80)
    if (combinedHits.length < totalBudget && Array.isArray(options.vector) && options.vector.length > 0) {
      const remainingSlots = totalBudget - combinedHits.length;
      const rolloverMust: Array<Record<string, unknown>> = [
        { key: 'book_id', match: { any: bookIds } },
      ];
      if (options.categoryIds && options.categoryIds.length > 0) {
        rolloverMust.push({ key: 'category_id', match: { any: options.categoryIds } });
      }

      const rolloverFilter: Record<string, unknown> = { must: rolloverMust };
      if (seenIds.size > 0) {
        rolloverFilter.must_not = [{ has_id: Array.from(seenIds) }];
      }

      const rolloverData = await postQdrant('points/search', {
        vector: options.vector,
        filter: rolloverFilter,
        limit: remainingSlots,
        score_threshold: scoreThreshold,
        with_payload: ['text_block_id', 'book_id', 'book_slug', 'volume_number', 'page_number'],
        with_vector: false,
      });

      const rolloverPoints = (rolloverData?.result || []) as Array<{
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

      for (const item of rolloverPoints) {
        if (combinedHits.length >= totalBudget) break;
        const id = item.payload?.text_block_id || String(item.id || '');
        if (!id || seenIds.has(id)) continue;
        seenIds.add(id);
        combinedHits.push({
          textBlockId: id,
          bookId: item.payload?.book_id || '',
          bookSlug: item.payload?.book_slug,
          volumeNumber: item.payload?.volume_number,
          pageNumber: item.payload?.page_number,
          score: typeof item.score === 'number' ? item.score : 0.45,
        });
      }
    }

    return combinedHits.slice(0, totalBudget);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export interface QdrantCollectionTelemetry {
  configured: boolean;
  reachable: boolean;
  collection: string;
  status: string | null;
  pointsCount: number | null;
  indexedVectorsCount: number | null;
  vectorSize: number | null;
}

/**
 * Fetches live Qdrant Cloud collection status and vector counts for the Admin Console.
 * Never exposes QDRANT_URL or QDRANT_API_KEY.
 */
export async function getQdrantCollectionStatus(): Promise<QdrantCollectionTelemetry> {
  const { url, apiKey, collection } = getQdrantConfig();
  if (!url || !apiKey) {
    return {
      configured: false,
      reachable: false,
      collection,
      status: null,
      pointsCount: null,
      indexedVectorsCount: null,
      vectorSize: null,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(`${url}/collections/${encodeURIComponent(collection)}`, {
      method: 'GET',
      headers: { 'api-key': apiKey },
      signal: controller.signal,
      cache: 'no-store',
    });

    if (!res.ok) {
      return {
        configured: true,
        reachable: false,
        collection,
        status: `HTTP ${res.status}`,
        pointsCount: null,
        indexedVectorsCount: null,
        vectorSize: null,
      };
    }

    const data = (await res.json()) as {
      result?: {
        status?: string;
        points_count?: number;
        indexed_vectors_count?: number;
        config?: {
          params?: {
            vectors?: { size?: number } | Record<string, { size?: number }>;
          };
        };
      };
    };

    const result = data.result;
    let vectorSize: number | null = null;
    const vecCfg = result?.config?.params?.vectors;
    if (vecCfg && typeof vecCfg === 'object') {
      if ('size' in vecCfg && typeof vecCfg.size === 'number') {
        vectorSize = vecCfg.size;
      } else {
        const firstNamed = Object.values(vecCfg)[0];
        if (firstNamed && typeof firstNamed === 'object' && typeof firstNamed.size === 'number') {
          vectorSize = firstNamed.size;
        }
      }
    }

    return {
      configured: true,
      reachable: true,
      collection,
      status: result?.status ?? 'unknown',
      pointsCount: typeof result?.points_count === 'number' ? result.points_count : null,
      indexedVectorsCount:
        typeof result?.indexed_vectors_count === 'number' ? result.indexed_vectors_count : null,
      vectorSize,
    };
  } catch {
    return {
      configured: true,
      reachable: false,
      collection,
      status: 'unreachable',
      pointsCount: null,
      indexedVectorsCount: null,
      vectorSize: null,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Queries Qdrant Cloud for the exact number of indexed vectors/points per book_id.
 * Runs in bounded parallel batches for fast Admin Console inspection.
 */
export async function getQdrantBookVectorCounts(
  bookIds: string[]
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  const { url, apiKey, collection } = getQdrantConfig();
  if (!url || !apiKey || bookIds.length === 0) {
    return counts;
  }

  const BATCH_SIZE = 15;
  for (let i = 0; i < bookIds.length; i += BATCH_SIZE) {
    const batch = bookIds.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (bookId) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        try {
          const res = await fetch(
            `${url}/collections/${encodeURIComponent(collection)}/points/count`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'api-key': apiKey,
              },
              body: JSON.stringify({
                filter: {
                  must: [{ key: 'book_id', match: { value: bookId } }],
                },
                exact: true,
              }),
              signal: controller.signal,
              cache: 'no-store',
            }
          );
          if (res.ok) {
            const data = (await res.json()) as { result?: { count?: number } };
            counts[bookId] = typeof data.result?.count === 'number' ? data.result.count : 0;
          } else {
            counts[bookId] = 0;
          }
        } catch {
          counts[bookId] = 0;
        } finally {
          clearTimeout(timer);
        }
      })
    );
  }

  return counts;
}

/**
 * Vector count for every book in ONE request (Qdrant facet on the indexed `book_id` key).
 * Returns null when the facet endpoint is unavailable or fails, so callers can say "unknown"
 * instead of showing a timeout as "0 vectors".
 */
export async function getQdrantBookVectorCountsFast(): Promise<Record<string, number> | null> {
  const { url, apiKey, collection } = getQdrantConfig();
  if (!url || !apiKey) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(`${url}/collections/${encodeURIComponent(collection)}/facet`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'api-key': apiKey },
      body: JSON.stringify({ key: 'book_id', limit: 50000, exact: true }),
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: { hits?: { value?: unknown; count?: number }[] } };
    const hits = data.result?.hits;
    if (!Array.isArray(hits)) return null;
    const counts: Record<string, number> = {};
    for (const h of hits) {
      if (typeof h.value === 'string' && typeof h.count === 'number') counts[h.value] = h.count;
    }
    return counts;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Deletes every vector of one book from Qdrant (admin "Remove from index").
 * The book can be indexed again later with index_qdrant_vectors.py.
 */
export async function deleteQdrantBookPoints(bookId: string): Promise<{ ok: boolean; error?: string }> {
  const { url, apiKey, collection } = getQdrantConfig();
  if (!url || !apiKey) return { ok: false, error: 'Qdrant is not configured.' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const res = await fetch(
      `${url}/collections/${encodeURIComponent(collection)}/points/delete?wait=true`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'api-key': apiKey },
        body: JSON.stringify({ filter: { must: [{ key: 'book_id', match: { value: bookId } }] } }),
        signal: controller.signal,
        cache: 'no-store',
      }
    );
    if (!res.ok) return { ok: false, error: `Qdrant answered HTTP ${res.status}.` };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Could not reach Qdrant. Try again.' };
  } finally {
    clearTimeout(timer);
  }
}
