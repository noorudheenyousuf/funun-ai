/**
 * Quote matching helpers shared by the server (citation storage) and the reader UI (red highlight).
 * Pure functions only: safe to import in both client and server code.
 */

export const NUMERIC_REF_RE = /\[(\d+(?:\s*[,،]\s*\d+)*)\]/g;
const ARABIC_MARKS_RE = /[\u064B-\u065F\u0670\u0640]/;

/** Normalises Arabic for quote matching (no harakat, alif/ta marbuta/ya unified) and maps back to original indices. */
export function normalizeWithIndex(text: string): { norm: string; idx: number[] } {
  const chars: string[] = [];
  const idx: number[] = [];
  let lastSpace = true;
  for (let i = 0; i < text.length; i++) {
    let ch = text[i];
    if (ARABIC_MARKS_RE.test(ch)) continue;
    if (/[أإآٱ]/.test(ch)) ch = 'ا';
    else if (ch === 'ة') ch = 'ه';
    else if (ch === 'ى') ch = 'ي';
    if (/[\p{L}\p{N}]/u.test(ch)) {
      chars.push(ch.toLowerCase());
      idx.push(i);
      lastSpace = false;
    } else if (/\s/.test(ch) && !lastSpace) {
      chars.push(' ');
      idx.push(i);
      lastSpace = true;
    }
  }
  return { norm: chars.join(''), idx };
}

/** Collects the «quotes» that the answer places before each numeric reference like [3]. */
export function extractQuotesByRef(content: string): Map<number, string[]> {
  const out = new Map<number, string[]>();
  const re = /«([^»]{3,800})»|\[(\d+(?:\s*[,،]\s*\d+)*)\]/g;
  let pending: string[] = [];
  // Adjacent badges such as [1] [2] [3] after one quote all point at that quote.
  let lastGroup: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) {
    if (m[1]) {
      pending.push(m[1]);
    } else if (m[2]) {
      const group = pending.length > 0 ? pending : lastGroup;
      for (const n of m[2].split(/[,،]/).map((x) => Number.parseInt(x.trim(), 10))) {
        if (!Number.isNaN(n)) out.set(n, [...(out.get(n) || []), ...group]);
      }
      if (pending.length > 0) lastGroup = pending;
      pending = [];
    }
  }
  return out;
}

/** Reference numbers actually cited in an answer (sorted, limited to existing citations). */
export function getCitedRefNumbers(content: string, citationCount: number): number[] {
  const found = new Set<number>();
  for (const m of content.matchAll(NUMERIC_REF_RE)) {
    for (const part of m[1].split(/[,،]/)) {
      const n = Number.parseInt(part.trim(), 10);
      if (!Number.isNaN(n) && n >= 1 && n <= citationCount) found.add(n);
    }
  }
  return Array.from(found).sort((a, b) => a - b);
}

/** Splits a passage into plain / highlighted segments for the given quotes (harakat-insensitive). */
export function splitPassageByQuotes(
  passage: string,
  quotes: string[]
): Array<{ text: string; hit: boolean }> {
  if (!passage || quotes.length === 0) return [{ text: passage, hit: false }];
  const { norm, idx } = normalizeWithIndex(passage);
  const ranges: Array<[number, number]> = [];
  for (const q of quotes) {
    for (const frag of q.split(/…|\.{3}/)) {
      const nf = normalizeWithIndex(frag).norm.trim();
      if (nf.length < 6) continue;
      const pos = norm.indexOf(nf);
      if (pos >= 0) ranges.push([idx[pos], idx[pos + nf.length - 1] + 1]);
    }
  }
  if (ranges.length === 0) return [{ text: passage, hit: false }];
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([r[0], r[1]]);
  }
  const segs: Array<{ text: string; hit: boolean }> = [];
  let cursor = 0;
  for (const [a, b] of merged) {
    if (a > cursor) segs.push({ text: passage.slice(cursor, a), hit: false });
    segs.push({ text: passage.slice(a, b), hit: true });
    cursor = b;
  }
  if (cursor < passage.length) segs.push({ text: passage.slice(cursor), hit: false });
  return segs;
}


/** Start/end (in the original passage) of the first quote fragment found, or null. */
export function findFirstQuoteRange(passage: string, quotes: string[]): [number, number] | null {
  if (!passage || quotes.length === 0) return null;
  const { norm, idx } = normalizeWithIndex(passage);
  let best: [number, number] | null = null;
  for (const q of quotes) {
    for (const frag of q.split(/…|\.{3}/)) {
      const nf = normalizeWithIndex(frag).norm.trim();
      if (nf.length < 6) continue;
      const pos = norm.indexOf(nf);
      if (pos >= 0 && (!best || idx[pos] < best[0])) best = [idx[pos], idx[pos + nf.length - 1] + 1];
    }
  }
  return best;
}
