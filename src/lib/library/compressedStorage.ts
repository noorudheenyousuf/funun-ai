import { gunzipSync } from 'node:zlib';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { normalizeArabicForSearch } from '@/lib/arabic/normalize';
import { cleanShamelaPlainText } from '@/lib/arabic/shamelaMarkup';

export interface CompressedPageBlock {
  id: string;
  block_position: number;
  original_text: string;
  block_type: string;
}

export interface CompressedVolumePayload {
  book_slug: string;
  volume_number: number;
  pages: Record<string, string>; // key: stringified page_number -> verbatim original_text
}

// Lightweight server-side LRU cache (max 32 volumes in RAM) for instant page turns & AI search
const MAX_CACHED_VOLUMES = 32;
const volumeCache = new Map<string, CompressedVolumePayload>();

function setCachedVolume(key: string, value: CompressedVolumePayload) {
  if (volumeCache.has(key)) {
    volumeCache.delete(key);
  } else if (volumeCache.size >= MAX_CACHED_VOLUMES) {
    const oldestKey = volumeCache.keys().next().value;
    if (oldestKey) volumeCache.delete(oldestKey);
  }
  volumeCache.set(key, value);
}

/**
 * Fetches and gunzips a compressed volume (.json.gz) from either:
 * 1. Cloudflare R2 (if BOOK_STORAGE_CDN_URL env var is configured), OR
 * 2. Supabase Storage bucket `book-texts` (default, 1 GB Free).
 *
 * Preserves 100% verbatim Arabic original_text & Harakat.
 */
export async function loadCompressedVolume(
  storagePath: string
): Promise<CompressedVolumePayload | null> {
  if (!storagePath) return null;

  const cached = volumeCache.get(storagePath);
  if (cached) return cached;

  try {
    let compressedBuffer: Buffer | null = null;

    // Primary CDN: BOOK_STORAGE_CDN_URL (Cloudflare R2 or HuggingFace), falling back to our public HuggingFace library dataset
    const DEFAULT_HF_CDN =
      'https://huggingface.co/datasets/noorudheenmuzammil09/funun-library/resolve/main';
    const cdnBase = (process.env.BOOK_STORAGE_CDN_URL || DEFAULT_HF_CDN)
      .trim()
      .replace(/\/+$/, '');
    if (cdnBase) {
      const headers: Record<string, string> = {};
      const hfToken = (process.env.HF_TOKEN || '').trim();
      if (hfToken && cdnBase.includes('huggingface.co')) {
        headers.Authorization = `Bearer ${hfToken}`;
      }
      const res = await fetch(`${cdnBase}/${storagePath.replace(/^\/+/, '')}`, {
        headers,
        redirect: 'follow',
        cache: 'no-store',
      });
      if (res.ok) {
        compressedBuffer = Buffer.from(await res.arrayBuffer());
      }
    }

    // Default: Supabase Storage private bucket `book-texts`
    if (!compressedBuffer) {
      const admin = createServiceRoleClient();
      if (!admin) return null;

      const { data, error } = await admin.storage
        .from('book-texts')
        .download(storagePath);

      if (error || !data) return null;
      compressedBuffer = Buffer.from(await data.arrayBuffer());
    }

    const jsonStr = gunzipSync(compressedBuffer).toString('utf-8');
    const parsed = JSON.parse(jsonStr) as CompressedVolumePayload;
    setCachedVolume(storagePath, parsed);
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Loads verbatim text blocks for a single page from a compressed volume.
 */
export async function loadPageBlocksFromStorage(
  storagePath: string | null | undefined,
  pageNumber: number
): Promise<CompressedPageBlock[]> {
  if (!storagePath) return [];
  const vol = await loadCompressedVolume(storagePath);
  if (!vol || !vol.pages) return [];

  const text = vol.pages[String(pageNumber)];
  if (!text) return [];

  return [
    {
      id: `gz-${vol.book_slug}-v${vol.volume_number}-p${pageNumber}`,
      block_position: 1,
      original_text: text,
      block_type: 'body',
    },
  ];
}

export interface CompressedVolumeDescriptor {
  book_id: string;
  book_slug: string;
  book_title_ar: string;
  volume_number: number;
  volume_label: string | null;
  storage_path: string;
}

export interface CompressedSearchHit {
  text_block_id: string;
  book_id: string;
  book_slug: string;
  book_title_ar: string;
  volume_number: number;
  volume_label: string | null;
  page_number: number;
  original_text: string;
  score: number;
}

/**
 * Searches directly inside compressed HuggingFace (.json.gz) volumes in RAM
 * with full Arabic normalization, prefix tolerance, proximity scoring, and a strict
 * time budget so Vercel never times out — using 0 MB in Supabase text_blocks!
 */
export async function searchCompressedVolumes(
  volumes: CompressedVolumeDescriptor[],
  normalizedPhrase: string,
  normalizedTokens: string[],
  options: {
    maxResults?: number;
    timeBudgetMs?: number;
    concurrency?: number;
  } = {}
): Promise<CompressedSearchHit[]> {
  if (volumes.length === 0 || (normalizedPhrase.length < 2 && normalizedTokens.length === 0)) {
    return [];
  }

  const maxResults = options.maxResults ?? 24;
  const timeBudgetMs = options.timeBudgetMs ?? 6500;
  const concurrency = Math.min(options.concurrency ?? 6, 8);
  const deadline = Date.now() + timeBudgetMs;

  // Build bare stems for Arabic prefix tolerance (ال / وال / بال / كال / لل / فال / و)
  const stems = Array.from(
    new Set(
      normalizedTokens
        .map((t) => {
          const s = t.replace(/^(وال|بال|كال|فال|ال|لل)/, '');
          return s.length >= 3 ? s : t;
        })
        .filter((s) => s.length >= 2)
    )
  );
  // Also repair common Arabic typo ت -> ه (e.g., السلحفات -> سلحفاه)
  const expandedStems = Array.from(
    new Set(
      stems.flatMap((s) => (s.endsWith('ت') && s.length >= 4 ? [s, `${s.slice(0, -1)}ه`] : [s]))
    )
  );

  const hits: CompressedSearchHit[] = [];
  let cursor = 0;

  const worker = async () => {
    while (cursor < volumes.length && Date.now() < deadline) {
      const idx = cursor++;
      const vol = volumes[idx];
      if (!vol?.storage_path) continue;

      const payload = await loadCompressedVolume(vol.storage_path);
      if (!payload || !payload.pages) continue;

      for (const [pageKey, rawText] of Object.entries(payload.pages)) {
        if (!rawText) continue;
        const norm = normalizeArabicForSearch(cleanShamelaPlainText(rawText));
        if (!norm) continue;

        let score = 0;
        if (normalizedPhrase.length >= 3 && norm.includes(normalizedPhrase)) {
          score += 140;
        }

        const positions: number[] = [];
        let matchedDistinctStems = 0;

        for (const stem of expandedStems) {
          const pos = norm.indexOf(stem);
          if (pos !== -1) {
            matchedDistinctStems += 1;
            positions.push(pos);
            let count = 0;
            let c = pos;
            while (c !== -1 && count < 5) {
              count += 1;
              c = norm.indexOf(stem, c + stem.length);
            }
            score += count * 10;
          }
        }

        if (score === 0) continue;

        // Strong bonus when multiple query stems appear on the same page & close together
        if (expandedStems.length >= 2 && matchedDistinctStems >= 2) {
          score += 45;
          const spread = Math.max(...positions) - Math.min(...positions);
          if (spread <= 100) score += 65;
          else if (spread <= 250) score += 35;
          else if (spread <= 500) score += 15;
        } else if (expandedStems.length >= 2 && matchedDistinctStems === 1 && score < 20) {
          // Skip weak single-mention noise when the user asked a 2+ word query
          continue;
        }

        const pageNumber = Number.parseInt(pageKey, 10) || 1;
        hits.push({
          text_block_id: `gz-${vol.book_slug}-v${vol.volume_number}-p${pageNumber}`,
          book_id: vol.book_id,
          book_slug: vol.book_slug,
          book_title_ar: vol.book_title_ar,
          volume_number: vol.volume_number,
          volume_label: vol.volume_label,
          page_number: pageNumber,
          original_text: rawText,
          score,
        });
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, volumes.length) }, () => worker()));

  hits.sort((a, b) => b.score - a.score || a.page_number - b.page_number);
  return hits.slice(0, maxResults);
}
