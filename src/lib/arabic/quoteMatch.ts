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

/**
 * «a» [3]، «b» [3] -> «a»، «b» [3]: one number after the last of several quotes from the same source.
 * Only a number that comes straight back within the same paragraph is dropped.
 */
export function dropRepeatedRefs(content: string): string {
  return content
    .split('\n')
    .map((line) => {
      const refs = [...line.matchAll(NUMERIC_REF_RE)];
      let out = '';
      let from = 0;
      refs.forEach((ref, i) => {
        if (refs[i + 1]?.[0] !== ref[0]) return;
        out += line.slice(from, ref.index).replace(/[ \t]+$/, '');
        from = ref.index + ref[0].length;
      });
      return out + line.slice(from);
    })
    .join('\n');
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
  // Also give every reference the quotes written on the same line (the model sometimes puts the
  // number before the quote or far from it). Only text that really exists in that source gets marked.
  for (const line of content.split('\n')) {
    const lineQuotes = Array.from(line.matchAll(/«([^»]{3,800})»/g)).map((x) => x[1]);
    if (lineQuotes.length === 0) continue;
    for (const ref of line.matchAll(NUMERIC_REF_RE)) {
      for (const n of ref[1].split(/[,،]/).map((x) => Number.parseInt(x.trim(), 10))) {
        if (Number.isNaN(n)) continue;
        const have = new Set(out.get(n) || []);
        const extra = lineQuotes.filter((q) => !have.has(q));
        if (extra.length > 0) out.set(n, [...(out.get(n) || []), ...extra]);
      }
    }
  }
  return out;
}

/**
 * Finds a quote fragment inside a normalised passage: exact match first, otherwise the longest run of
 * consecutive matching words (tolerates footnote numbers, a changed particle or a small slip).
 */
function locateFragment(
  norm: string,
  idx: number[],
  fragNorm: string
): [number, number] | null {
  const exact = norm.indexOf(fragNorm);
  if (exact >= 0) return [idx[exact], idx[exact + fragNorm.length - 1] + 1];

  const qWords = fragNorm.split(' ').filter(Boolean);
  if (qWords.length < 3) return null;
  const pWords: Array<{ w: string; start: number; end: number }> = [];
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(norm))) pWords.push({ w: m[0], start: m.index, end: m.index + m[0].length });

  let bestLen = 0;
  let bestStart = -1;
  for (let i = 0; i < pWords.length; i++) {
    for (let j = 0; j < qWords.length; j++) {
      let k = 0;
      while (i + k < pWords.length && j + k < qWords.length && pWords[i + k].w === qWords[j + k]) k++;
      if (k > bestLen) {
        bestLen = k;
        bestStart = i;
      }
    }
  }
  const need = Math.max(3, Math.ceil(qWords.length * 0.5));
  if (bestLen < need || bestStart < 0) return null;
  const start = pWords[bestStart].start;
  const end = pWords[bestStart + bestLen - 1].end;
  return [idx[start], idx[end - 1] + 1];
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
      const found = locateFragment(norm, idx, nf);
      if (found) ranges.push(found);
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
    let end = b;
    while (end < passage.length && ARABIC_MARKS_RE.test(passage[end])) end++; // keep trailing harakat
    segs.push({ text: passage.slice(a, end), hit: true });
    cursor = end;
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
      const found = locateFragment(norm, idx, nf);
      if (found && (!best || found[0] < best[0])) best = found;
    }
  }
  return best;
}
