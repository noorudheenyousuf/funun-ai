import { gunzipSync } from 'node:zlib';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { createHarakatMatcher } from '@/lib/arabic/harakatMatch';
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

// Lightweight server-side LRU cache (max 300 volumes in RAM) for instant page turns & text search
// Each parsed volume is ~7 MB of Arabic text (x2 with the normalized copy). Keep this small so a
// serverless instance never runs out of memory.
const MAX_CACHED_VOLUMES = 8;
const inflightVolumeLoads = new Map<string, Promise<CompressedVolumePayload | null>>();
const volumeCache = new Map<string, CompressedVolumePayload>();
const normalizedVolumeCache = new Map<
  string,
  Array<{ pageNumber: number; rawText: string; norm: string }>
>();

function setCachedVolume(key: string, value: CompressedVolumePayload) {
  if (volumeCache.has(key)) {
    volumeCache.delete(key);
  } else if (volumeCache.size >= MAX_CACHED_VOLUMES) {
    const oldestKey = volumeCache.keys().next().value;
    if (oldestKey) {
      volumeCache.delete(oldestKey);
      normalizedVolumeCache.delete(oldestKey);
    }
  }
  volumeCache.set(key, value);
}

function getNormalizedVolumePages(
  storagePath: string,
  payload: CompressedVolumePayload
): Array<{ pageNumber: number; rawText: string; norm: string }> {
  const cached = normalizedVolumeCache.get(storagePath);
  if (cached) return cached;

  const entries: Array<{ pageNumber: number; rawText: string; norm: string }> = [];
  for (const [pageKey, rawText] of Object.entries(payload.pages || {})) {
    if (!rawText) continue;
    const pageNumber = Number.parseInt(pageKey, 10) || 1;
    const norm = normalizeArabicForSearch(cleanShamelaPlainText(rawText));
    if (!norm) continue;
    entries.push({ pageNumber, rawText, norm });
  }
  entries.sort((a, b) => a.pageNumber - b.pageNumber);
  normalizedVolumeCache.set(storagePath, entries);
  return entries;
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
  if (!storagePath || storagePath.includes('..') || !/^[a-zA-Z0-9._/-]+$/.test(storagePath)) {
    return null;
  }

  const cached = volumeCache.get(storagePath);
  if (cached) {
    await applyPageOverrides(storagePath, cached);
    return cached;
  }

  // De-duplicate concurrent loads of the same volume (parallel searches in one request)
  const inflight = inflightVolumeLoads.get(storagePath);
  if (inflight) return inflight;

  const promise = fetchAndParseVolume(storagePath)
    .then(async (payload) => {
      if (payload) await applyPageOverrides(storagePath, payload);
      return payload;
    })
    .finally(() => {
      inflightVolumeLoads.delete(storagePath);
    });
  inflightVolumeLoads.set(storagePath, promise);
  return promise;
}

// ---------------------------------------------------------------------------
// Admin text corrections (page_text_overrides). The volume files on HuggingFace are
// read-only for the server, so an accepted correction lives in Supabase and is merged
// into the in-memory volume here. This one place covers the reader, the pages API,
// the RAG page loader and the keyword search. Re-checked at most every 30 s per
// volume per server instance so a new correction shows up quickly.
// ---------------------------------------------------------------------------
const OVERRIDE_RECHECK_MS = 30_000;
const overrideCheckedAt = new Map<string, number>();

async function applyPageOverrides(
  storagePath: string,
  payload: CompressedVolumePayload
): Promise<void> {
  const now = Date.now();
  const last = overrideCheckedAt.get(storagePath);
  if (last !== undefined && now - last < OVERRIDE_RECHECK_MS) return;
  overrideCheckedAt.set(storagePath, now);

  try {
    const admin = createServiceRoleClient();
    if (!admin || !payload.pages || !payload.book_slug) return;

    const { data: book } = await admin
      .from('books')
      .select('id')
      .eq('slug', payload.book_slug)
      .maybeSingle();
    if (!book?.id) return;

    const { data: rows } = await admin
      .from('page_text_overrides')
      .select('page_number, text')
      .eq('book_id', book.id)
      .eq('volume_number', payload.volume_number);
    if (!rows || rows.length === 0) return;

    let changed = false;
    for (const row of rows) {
      const key = String(row.page_number);
      if (typeof row.text === 'string' && payload.pages[key] !== row.text) {
        payload.pages[key] = row.text;
        changed = true;
      }
    }
    // the normalized search copy was built from the old text
    if (changed) normalizedVolumeCache.delete(storagePath);
  } catch (err) {
    console.error('[Overrides] could not apply page corrections:', err instanceof Error ? err.message : err);
  }
}

/**
 * A volume for one look through its pages: from memory when it is there, else fetched and NOT kept, so that
 * reading fifty volumes does not push the useful ones out. Corrections are not merged in: load the chosen
 * page with `loadCompressedVolume`.
 */
export async function readVolumeOnce(storagePath: string, signal?: AbortSignal): Promise<CompressedVolumePayload | null> {
  if (!storagePath || storagePath.includes('..') || !/^[a-zA-Z0-9._/-]+$/.test(storagePath)) return null;
  return volumeCache.get(storagePath) ?? fetchAndParseVolume(storagePath, { keep: false, signal });
}

async function fetchAndParseVolume(
  storagePath: string,
  options: { keep: boolean; signal?: AbortSignal } = { keep: true }
): Promise<CompressedVolumePayload | null> {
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
        signal: options.signal,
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
    if (options.keep) setCachedVolume(storagePath, parsed);
    return parsed;
  } catch (err) {
    if (options.signal?.aborted) return null;
    console.error(`[HF] Failed to load volume ${storagePath}:`, err instanceof Error ? err.message : err);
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
    /** Called after a volume was actually downloaded and scanned (skipped/timed-out volumes never fire). */
    onVolumeScanned?: (volume: CompressedVolumeDescriptor) => void;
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
      options.onVolumeScanned?.(vol);
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, volumes.length) }, () => worker()));

  hits.sort((a, b) => b.score - a.score || a.page_number - b.page_number);
  return hits.slice(0, maxResults);
}

export interface CompressedGroupedHit {
  text_block_id: string;
  book_id: string;
  book_slug: string;
  book_title_ar: string;
  author_name_ar: string | null;
  volume_number: number;
  volume_label: string | null;
  page_number: number;
  original_text: string;
  book_total_matches: number;
  book_hit_rank: number;
}

/**
 * Searches all compressed volumes (.json.gz) and returns hits grouped by book_id,
 * with exact per-book match counts and per-book pagination for the One-Card-Per-Book UI.
 */
export async function searchCompressedVolumesGrouped(
  volumes: Array<CompressedVolumeDescriptor & { author_name_ar?: string | null }>,
  rawQuery: string,
  options: {
    mode?: 'keyword' | 'phrase';
    matchDiacritics?: boolean;
    perBookLimit?: number;
    perBookOffset?: number;
    maxBooks?: number;
    timeBudgetMs?: number;
    concurrency?: number;
  } = {}
): Promise<CompressedGroupedHit[]> {
  const trimmed = (rawQuery || '').trim();
  const normalizedQuery = normalizeArabicForSearch(trimmed);
  if (volumes.length === 0 || normalizedQuery.length < 2) {
    return [];
  }

  const mode = options.mode === 'phrase' ? 'phrase' : 'keyword';
  const matchDiacritics = Boolean(options.matchDiacritics);
  const perBookLimit = Math.min(Math.max(1, options.perBookLimit ?? 5), 50);
  const perBookOffset = Math.max(0, options.perBookOffset ?? 0);
  const maxBooks = Math.min(Math.max(1, options.maxBooks ?? 100), 200);
  const timeBudgetMs = options.timeBudgetMs ?? 12000;
  const concurrency = Math.min(options.concurrency ?? 16, 20);
  const deadline = Date.now() + timeBudgetMs;

  const tokens = normalizedQuery.split(/\s+/).filter(Boolean).slice(0, 12);
  const tokenVariants = tokens.map((t) => {
    const bare = t.replace(/^(وال|بال|كال|فال|ال|لل)/, '');
    const stem = bare.length >= 3 ? bare : t;
    const list = [t];
    if (stem !== t) list.push(stem);
    if (stem.endsWith('ت') && stem.length >= 4) list.push(`${stem.slice(0, -1)}ه`);
    return Array.from(new Set(list));
  });

  const matchesHarakat = createHarakatMatcher(trimmed, mode);

  const perBookRaw = new Map<
    string,
    Array<Omit<CompressedGroupedHit, 'book_total_matches' | 'book_hit_rank'>>
  >();
  let cursor = 0;

  const worker = async () => {
    while (cursor < volumes.length && Date.now() < deadline) {
      const idx = cursor++;
      const vol = volumes[idx];
      if (!vol?.storage_path) continue;

      const payload = await loadCompressedVolume(vol.storage_path);
      if (!payload || !payload.pages) continue;

      const pages = getNormalizedVolumePages(vol.storage_path, payload);
      for (const { pageNumber, rawText, norm } of pages) {
        let matched = false;
        if (matchDiacritics) {
          // The letters are compared first (cheap); only those pages are checked for harakat
          matched =
            tokens.every((t) => norm.includes(t)) && matchesHarakat(cleanShamelaPlainText(rawText));
        } else if (mode === 'phrase') {
          matched = norm.includes(normalizedQuery);
        } else {
          matched = tokenVariants.every((variants) =>
            variants.some((v) => norm.includes(v))
          );
        }

        if (!matched) continue;

        let list = perBookRaw.get(vol.book_id);
        if (!list) {
          list = [];
          perBookRaw.set(vol.book_id, list);
        }
        list.push({
          text_block_id: `gz-${vol.book_slug}-v${vol.volume_number}-p${pageNumber}`,
          book_id: vol.book_id,
          book_slug: vol.book_slug,
          book_title_ar: vol.book_title_ar,
          author_name_ar: vol.author_name_ar ?? null,
          volume_number: vol.volume_number,
          volume_label: vol.volume_label,
          page_number: pageNumber,
          original_text: rawText,
        });
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, volumes.length) }, () => worker())
  );

  const bookEntries = Array.from(perBookRaw.entries())
    .map(([bookId, hits]) => {
      hits.sort(
        (a, b) => a.volume_number - b.volume_number || a.page_number - b.page_number
      );
      return {
        bookId,
        total: hits.length,
        title: hits[0]?.book_title_ar || '',
        hits,
      };
    })
    .sort((a, b) => b.total - a.total || a.title.localeCompare(b.title))
    .slice(0, maxBooks);

  const output: CompressedGroupedHit[] = [];
  for (const entry of bookEntries) {
    const sliced = entry.hits.slice(perBookOffset, perBookOffset + perBookLimit);
    sliced.forEach((h, i) => {
      output.push({
        ...h,
        book_total_matches: entry.total,
        book_hit_rank: perBookOffset + i + 1,
      });
    });
  }

  return output;
}
