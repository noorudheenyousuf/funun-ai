import { gunzipSync } from 'node:zlib';
import { createServiceRoleClient } from '@/lib/supabase/admin';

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

// Lightweight server-side LRU cache (max 16 volumes in RAM) for instant page turns
const MAX_CACHED_VOLUMES = 16;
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
