// ============================================================================
// FUNUN AI — Admin-only: rebuild the Qdrant points of ONE book page after a text
// correction. SERVER ONLY (uses the Qdrant + Gemini secrets). Never import from a
// client component; only call it from admin-guarded routes.
//
// Safe order: embed first -> upsert the new points (same deterministic ids, so they
// overwrite) -> delete only the stale points of that page. A failure at any step
// throws and leaves the old points in place; the caller marks the report
// `pending_reindex` so nothing is silently out of sync.
// ============================================================================

import { cleanShamelaPlainText } from '@/lib/arabic/shamelaMarkup';
import { buildPageChunks } from '@/lib/admin/reindex/chunker';

const EMBED_MODEL = 'gemini-embedding-001';
const EMBED_DIMS = 768;
const EMBED_BATCH = 32;
// Payload fields written by the backfill worker that a re-index must not lose
const CARRY_OVER_KEYS = [
  'author_name_ar',
  'volume_label',
  'printed_page_number',
  'section_title_ar',
  'madhhab',
] as const;

export interface ReindexPageInput {
  bookId: string;
  slug: string;
  titleAr: string;
  categoryId: string | null;
  volumeNumber: number;
  pageNumber: number;
  /** Full corrected raw page text (Shamela markup included). */
  rawText: string;
}

export interface ReindexPageResult {
  chunks: number;
  removedStale: boolean;
}

function qdrantConfig() {
  const url = (process.env.QDRANT_URL || '').trim().replace(/\/+$/, '');
  const apiKey = (process.env.QDRANT_API_KEY || '').trim();
  const collection = (process.env.QDRANT_COLLECTION || 'funun_pages').trim();
  if (!url || !apiKey) throw new Error('Qdrant is not configured (QDRANT_URL / QDRANT_API_KEY).');
  return { url, apiKey, collection };
}

/** Admin key first (separate quota), then the normal key — same order the query embedder uses for admins. */
function resolveEmbeddingKey(): string {
  for (const name of ['GEMINI_ADMIN_API_KEY', 'GEMINI_API_KEY']) {
    const val = (process.env[name] || '').trim();
    if (val && !val.includes('your-')) return val;
  }
  throw new Error('No Gemini API key is configured for embeddings.');
}

async function qdrantFetch<T>(path: string, init: { method: string; body?: unknown }): Promise<T> {
  const { url, apiKey } = qdrantConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const res = await fetch(`${url}${path}`, {
      method: init.method,
      headers: { 'Content-Type': 'application/json', 'api-key': apiKey },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Qdrant HTTP ${res.status}: ${text.slice(0, 200)}`);
    }
    return (await res.json().catch(() => ({}))) as T;
  } finally {
    clearTimeout(timer);
  }
}

// Qdrant (strict mode) refuses to filter on a payload field that has no index. The page filter below
// needs these three; creating an index that already exists is a harmless no-op.
let payloadIndexesEnsured = false;

async function ensurePayloadIndexes(collection: string): Promise<void> {
  if (payloadIndexesEnsured) return;
  const fields: Array<[string, string]> = [
    ['book_id', 'keyword'],
    ['volume_number', 'integer'],
    ['page_number', 'integer'],
  ];
  for (const [field, schema] of fields) {
    await qdrantFetch(`/collections/${encodeURIComponent(collection)}/index?wait=true`, {
      method: 'PUT',
      body: { field_name: field, field_schema: schema },
    });
  }
  payloadIndexesEnsured = true;
}

async function embedDocuments(texts: string[]): Promise<number[][]> {
  const key = resolveEmbeddingKey();
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += EMBED_BATCH) {
    const batch = texts.slice(i, i + EMBED_BATCH);
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${EMBED_MODEL}:batchEmbedContents?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requests: batch.map((t) => ({
            model: `models/${EMBED_MODEL}`,
            content: { parts: [{ text: t || 'نص' }] },
            taskType: 'RETRIEVAL_DOCUMENT',
            outputDimensionality: EMBED_DIMS,
          })),
        }),
      }
    );
    if (!res.ok) {
      throw new Error(`Embedding request failed (HTTP ${res.status}).`);
    }
    const data = (await res.json()) as { embeddings?: Array<{ values?: number[] }> };
    const vectors = data.embeddings || [];
    if (vectors.length !== batch.length) {
      throw new Error(`Embedding returned ${vectors.length} vectors for ${batch.length} chunks.`);
    }
    for (const v of vectors) {
      if (!v.values || v.values.length !== EMBED_DIMS) {
        throw new Error('Embedding vector has an unexpected size.');
      }
      out.push(v.values);
    }
  }
  return out;
}

function pageFilter(input: ReindexPageInput) {
  return [
    { key: 'book_id', match: { value: input.bookId } },
    { key: 'volume_number', match: { value: input.volumeNumber } },
    { key: 'page_number', match: { value: input.pageNumber } },
  ];
}

export async function reindexPage(input: ReindexPageInput): Promise<ReindexPageResult> {
  const { collection } = qdrantConfig();
  const chunks = buildPageChunks({
    slug: input.slug,
    titleAr: input.titleAr,
    volumeNumber: input.volumeNumber,
    pageNumber: input.pageNumber,
    rawPage: input.rawText,
  });

  await ensurePayloadIndexes(collection);

  // 1. Remember backfilled payload fields of the current points of this page
  const existing = await qdrantFetch<{
    result?: { points?: Array<{ payload?: Record<string, unknown> }> };
  }>(`/collections/${encodeURIComponent(collection)}/points/scroll`, {
    method: 'POST',
    body: { filter: { must: pageFilter(input) }, limit: 100, with_payload: true, with_vector: false },
  });
  const carry: Record<string, unknown> = {};
  for (const pt of existing.result?.points || []) {
    for (const key of CARRY_OVER_KEYS) {
      const val = pt.payload?.[key];
      if (carry[key] === undefined && val !== undefined && val !== null && val !== '') carry[key] = val;
    }
  }

  // 2. Embed the new chunks (nothing is written yet, so a failure changes nothing)
  const vectors = chunks.length > 0 ? await embedDocuments(chunks.map((c) => c.embedInput)) : [];

  // 3. Upsert (same ids overwrite the old chunk points)
  const originalText = cleanShamelaPlainText(input.rawText);
  if (chunks.length > 0) {
    await qdrantFetch(`/collections/${encodeURIComponent(collection)}/points?wait=true`, {
      method: 'PUT',
      body: {
        points: chunks.map((c, i) => ({
          id: c.pointId,
          vector: vectors[i],
          payload: {
            ...carry,
            text_block_id: c.textBlockId,
            book_id: input.bookId,
            book_slug: input.slug,
            book_title_ar: input.titleAr,
            category_id: input.categoryId || '',
            volume_number: c.volumeNumber,
            page_number: c.pageNumber,
            chunk_index: c.chunkIndex,
            layer: c.layer,
            text: c.normText,
            original_text: originalText,
          },
        })),
      },
    });
  }

  // 4. Delete only the stale points of this page (e.g. the page now has fewer chunks)
  const filter: Record<string, unknown> = { must: pageFilter(input) };
  if (chunks.length > 0) filter.must_not = [{ has_id: chunks.map((c) => c.pointId) }];
  await qdrantFetch(`/collections/${encodeURIComponent(collection)}/points/delete?wait=true`, {
    method: 'POST',
    body: { filter },
  });

  return { chunks: chunks.length, removedStale: true };
}
