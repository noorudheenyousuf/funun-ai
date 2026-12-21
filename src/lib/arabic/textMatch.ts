// ============================================================================
// FUNUN AI — Harakat/whitespace-tolerant text location for reader error reports.
// Pure functions, no dependencies (also used by the admin correction flow).
//
// The reader shows text with optional harakat, cleaned markup and re-flowed
// whitespace, while the stored page text keeps raw Shamela markup. To map a
// user's selection back onto the stored text we "fold" both sides (drop
// diacritics/tatweel/bidi marks/tags, unify alef forms, collapse whitespace)
// and keep an index map from folded characters back to raw offsets.
// ============================================================================

const DROPPED_CHAR_RE =
  /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/;
const MARK_CHAR_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/;
const ALEF_VARIANT_RE = /[أإآٱ]/;
const WHITESPACE_RE = /\s/;
const TAG_RE = /^<\/?[A-Za-z][^<>]{0,80}>/;
const BLOCK_TAG_RE = /^<\/?\s*(hr|br|p|div|s\d+|title|h\d)\b/i;
const ANY_TAG_G_RE = /<\/?[A-Za-z][^<>]{0,80}>/g;

export interface FoldedText {
  /** Comparison form of the text. */
  folded: string;
  /** map[i] = offset in the raw string of folded[i]; map[folded.length] = raw.length. */
  map: number[];
}

/**
 * Folds `raw` for comparison. With `skipTags`, Shamela/HTML tags are ignored
 * (block-level tags such as <hr>/<s1> count as whitespace).
 */
export function foldArabic(raw: string, options: { skipTags?: boolean } = {}): FoldedText {
  const skipTags = Boolean(options.skipTags);
  const chars: string[] = [];
  const map: number[] = [];
  let pendingSpaceAt = -1;

  const pushChar = (ch: string, rawIdx: number) => {
    if (pendingSpaceAt !== -1 && chars.length > 0) {
      chars.push(' ');
      map.push(pendingSpaceAt);
    }
    pendingSpaceAt = -1;
    chars.push(ch);
    map.push(rawIdx);
  };

  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];

    if (skipTags && ch === '<') {
      const rest = raw.slice(i, i + 90);
      const tag = TAG_RE.exec(rest);
      if (tag) {
        if (BLOCK_TAG_RE.test(tag[0]) && pendingSpaceAt === -1) pendingSpaceAt = i;
        i += tag[0].length;
        continue;
      }
    }

    if (WHITESPACE_RE.test(ch)) {
      if (pendingSpaceAt === -1) pendingSpaceAt = i;
      i += 1;
      continue;
    }

    if (DROPPED_CHAR_RE.test(ch)) {
      i += 1;
      continue;
    }

    pushChar(ALEF_VARIANT_RE.test(ch) ? 'ا' : ch, i);
    i += 1;
  }

  map.push(raw.length);
  return { folded: chars.join(''), map };
}

/** Comparison form of a plain string (no tags). */
export function foldForCompare(text: string): string {
  return foldArabic(text).folded;
}

export interface LocatedSelection {
  /** Raw offsets [start, end) of the selection inside the stored text (end includes trailing harakat). */
  start: number;
  end: number;
  /** How many places in the page the same text occurs. */
  occurrences: number;
}

/**
 * Finds `selected` inside `rawPage`, ignoring harakat, tatweel, bidi marks,
 * markup and whitespace differences. When the text occurs more than once the
 * optional context words pick the best occurrence.
 */
export function locateSelection(
  rawPage: string,
  selected: string,
  context: { before?: string; after?: string } = {}
): LocatedSelection | null {
  const needle = foldForCompare(selected);
  if (!needle) return null;

  const page = foldArabic(rawPage, { skipTags: true });
  const hits: number[] = [];
  let from = 0;
  while (hits.length < 50) {
    const idx = page.folded.indexOf(needle, from);
    if (idx === -1) break;
    hits.push(idx);
    from = idx + 1;
  }
  if (hits.length === 0) return null;

  let best = hits[0];
  if (hits.length > 1) {
    const before = foldForCompare(context.before || '');
    const after = foldForCompare(context.after || '');
    let bestScore = -1;
    for (const idx of hits) {
      let score = 0;
      if (before && page.folded.slice(0, idx).trimEnd().endsWith(before)) score += 2;
      if (after && page.folded.slice(idx + needle.length).trimStart().startsWith(after)) score += 2;
      if (score > bestScore) {
        bestScore = score;
        best = idx;
      }
    }
  }

  const start = page.map[best];
  let end = page.map[best + needle.length - 1] + 1;
  while (end < rawPage.length && MARK_CHAR_RE.test(rawPage[end])) end += 1;
  return { start, end, occurrences: hits.length };
}

/** Removes Shamela/HTML tags, keeping text. */
export function stripMarkupTags(raw: string): string {
  return raw.replace(ANY_TAG_G_RE, ' ');
}

/**
 * A few words of context on each side of [start, end) in the raw page,
 * as plain text (tags removed, whitespace collapsed, original harakat kept).
 */
export function extractContext(
  rawPage: string,
  start: number,
  end: number,
  words = 6
): { before: string; after: string } {
  const clean = (s: string) => stripMarkupTags(s).replace(/\s+/g, ' ').trim();
  const beforeWords = clean(rawPage.slice(0, start)).split(' ').filter(Boolean);
  const afterWords = clean(rawPage.slice(end)).split(' ').filter(Boolean);
  return {
    before: beforeWords.slice(-words).join(' ').slice(-500),
    after: afterWords.slice(0, words).join(' ').slice(0, 500),
  };
}
