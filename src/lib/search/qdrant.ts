// ============================================================================
// FUNUN AI (فنون AI) — Server-Only Qdrant Cloud Semantic Vector Search Client
// Uses native fetch against Qdrant REST API (< 30ms vector search, 0 MB in Supabase).
// SECURITY: Never import this module in client components.
// ============================================================================

export interface QdrantSearchFilter {
  bookIds?: string[];
  categoryIds?: string[];
  limit?: number;
  scoreThreshold?: number;
}

export interface QdrantVectorHit {
  textBlockId: string;
  bookId: string;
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
  if (options.bookIds && options.bookIds.length > 0) {
    must.push({ key: 'book_id', match: { any: options.bookIds } });
  }
  if (options.categoryIds && options.categoryIds.length > 0) {
    must.push({ key: 'category_id', match: { any: options.categoryIds } });
  }

  const body: Record<string, unknown> = {
    vector,
    limit: Math.min(Math.max(1, options.limit ?? 20), 50),
    with_payload: ['text_block_id', 'book_id'],
    with_vector: false,
  };
  if (must.length > 0) {
    body.filter = { must };
  }
  if (typeof options.scoreThreshold === 'number') {
    body.score_threshold = options.scoreThreshold;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);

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
        payload?: { text_block_id?: string; book_id?: string };
      }>;
    };

    const hits: QdrantVectorHit[] = [];
    for (const item of data.result || []) {
      const textBlockId = item.payload?.text_block_id || String(item.id || '');
      if (!textBlockId) continue;
      hits.push({
        textBlockId,
        bookId: item.payload?.book_id || '',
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
