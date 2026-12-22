// Word-by-word difference between a reported text and its suggested correction (admin feedback page).

export interface DiffPart {
  type: 'same' | 'del' | 'ins';
  text: string;
}

/** Longest-common-subsequence table size above which a diff is not worth its cost */
const MAX_CELLS = 1_000_000;
const words = (s: string) => s.split(/\s+/).filter(Boolean);
const bare = (w: string) => w.replace(/[،؛؟.,:;!?«»"()[\]]/g, '');

function lcsDiff(a: string[], b: string[], same: (x: string, y: string) => boolean): DiffPart[] {
  const w = b.length + 1;
  const L = new Uint16Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      L[i * w + j] = same(a[i], b[j]) ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
    }
  }
  const out: DiffPart[] = [];
  const push = (type: DiffPart['type'], text: string) => {
    const last = out[out.length - 1];
    if (last?.type === type) last.text += ` ${text}`;
    else out.push({ type, text });
  };
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && same(a[i], b[j])) {
      push('same', b[j]);
      i++;
      j++;
    } else if (i < a.length && (j === b.length || L[(i + 1) * w + j] >= L[i * w + j + 1])) {
      push('del', a[i++]);
    } else {
      push('ins', b[j++]);
    }
  }
  return out;
}

/**
 * Punctuation is ignored at first, since a comma next to a changed word is only noise; when nothing
 * else changed, the punctuation itself is the correction and is shown.
 * Returns null when the texts have the same words, or are too long to compare.
 */
export function wordDiff(before: string, after: string): DiffPart[] | null {
  const a = words(before);
  const b = words(after);
  if ((a.length + 1) * (b.length + 1) > MAX_CELLS) return null;
  if (a.join(' ') === b.join(' ')) return null;
  const loose = lcsDiff(a, b, (x, y) => x === y || (bare(x) !== '' && bare(x) === bare(y)));
  if (loose.some((p) => p.type !== 'same')) return loose;
  return lcsDiff(a, b, (x, y) => x === y);
}
