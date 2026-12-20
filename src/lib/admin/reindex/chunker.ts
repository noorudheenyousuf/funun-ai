// ============================================================================
// FUNUN AI — TypeScript port of the page chunker used by
// workers/importer/index_qdrant_vectors.py (keep the two in sync!).
//
// A page is split per layer (Matn / Hashiyah) into ~1800-char chunks with 200
// chars of overlap; chunks never span pages. Point ids are deterministic
// (uuid5 of slug/volume/page/chunk), so re-indexing a page overwrites the same
// points. Pure functions, no I/O.
// ============================================================================

import { createHash } from 'node:crypto';

export const CHUNK_SIZE = 1800;
export const CHUNK_OVERLAP = 200;

const HTML_TAG_RE = /<[^>]+>/g;
const LAYER_SPLIT_RE = /<hr\s*\/?>\s*(?:<s\d+>)?|<s\d+>/gi;
const WHITESPACE_RE = /\s+/g;
const HARAKAT_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const TATWEEL_RE = /\u0640/g;
const ALEF_RE = /[أإآٱ]/g;

/** Python `clean_plain_text`: tags -> space, collapse whitespace. */
export function cleanPlainText(raw: string): string {
  if (!raw) return '';
  return raw.replace(HTML_TAG_RE, ' ').replace(WHITESPACE_RE, ' ').trim();
}

/** Python `normalize_arabic_for_qdrant` — must match lib/arabic/normalize.ts and the worker. */
export function normalizeArabicForQdrant(raw: string): string {
  if (!raw) return '';
  let text = cleanPlainText(raw);
  text = text.replace(HARAKAT_RE, '').replace(TATWEEL_RE, '');
  text = text.replace(ALEF_RE, 'ا');
  text = text.replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  return text.replace(WHITESPACE_RE, ' ').trim();
}

/** Python `split_page_into_layered_chunks` -> [layer, chunk text] pairs. */
export function splitPageIntoLayeredChunks(
  rawPage: string,
  chunkSize = CHUNK_SIZE,
  overlap = CHUNK_OVERLAP
): Array<[string, string]> {
  if (!rawPage) return [];

  const rawLayers = rawPage.split(LAYER_SPLIT_RE);
  const results: Array<[string, string]> = [];
  const step = Math.max(400, chunkSize - overlap);

  rawLayers.forEach((rawLayer, layerIdx) => {
    const cleaned = cleanPlainText(rawLayer);
    if (cleaned.length < 15) return;
    const layerName = layerIdx === 0 ? 'matn' : `hashiyah_${layerIdx}`;
    if (cleaned.length <= chunkSize) {
      results.push([layerName, cleaned]);
      return;
    }
    let start = 0;
    while (start < cleaned.length) {
      const piece = cleaned.slice(start, start + chunkSize).trim();
      if (piece.length >= 25) results.push([layerName, piece]);
      if (start + chunkSize >= cleaned.length) break;
      start += step;
    }
  });

  if (results.length === 0) {
    const fallback = cleanPlainText(rawPage);
    if (fallback) results.push(['matn', fallback.slice(0, chunkSize)]);
  }
  return results;
}

// uuid5(NAMESPACE_URL, name) — RFC 4122 v5, same bytes as Python's uuid.uuid5
const NAMESPACE_URL_BYTES = Buffer.from('6ba7b8119dad11d180b400c04fd430c8', 'hex');

export function uuid5Url(name: string): string {
  const hash = createHash('sha1')
    .update(NAMESPACE_URL_BYTES)
    .update(Buffer.from(name, 'utf8'))
    .digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function makePointId(slug: string, volume: number, page: number, chunkIdx: number): string {
  return uuid5Url(`funun:${slug}:v${volume}:p${page}:c${chunkIdx}`);
}

export interface PageChunkRecord {
  pointId: string;
  textBlockId: string;
  volumeNumber: number;
  pageNumber: number;
  chunkIndex: number;
  layer: string;
  /** Text sent to the embedding model: "<title> — <chunk>". */
  embedInput: string;
  /** Diacritic-free text stored in Qdrant payload `text`. */
  normText: string;
  /** Chunk text with harakat kept (payload `original_text`). */
  plainText: string;
}

/** Builds the chunk records for one page exactly like the Python indexer does. */
export function buildPageChunks(params: {
  slug: string;
  titleAr: string;
  volumeNumber: number;
  pageNumber: number;
  rawPage: string;
}): PageChunkRecord[] {
  const { slug, titleAr, volumeNumber, pageNumber, rawPage } = params;
  const records: PageChunkRecord[] = [];
  splitPageIntoLayeredChunks(rawPage).forEach(([layer, chunkText], chunkIdx) => {
    const normText = normalizeArabicForQdrant(chunkText);
    if (normText.length < 10) return;
    records.push({
      pointId: makePointId(slug, volumeNumber, pageNumber, chunkIdx),
      textBlockId: `gz-${slug}-v${volumeNumber}-p${pageNumber}`,
      volumeNumber,
      pageNumber,
      chunkIndex: chunkIdx,
      layer,
      embedInput: `${titleAr} — ${chunkText}`,
      normText,
      plainText: chunkText,
    });
  });
  return records;
}
