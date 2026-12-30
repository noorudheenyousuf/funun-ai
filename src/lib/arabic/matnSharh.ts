/**
 * Display only: books that mark the matn with «ص» and the commentary with «ش» (e.g. Sharh Qatr al-Nada).
 * The stored text is never changed. A book is listed here only after its pages were checked, because
 * the same letters stand for other things elsewhere.
 */
export const MATN_SHARH_BOOKS: ReadonlySet<string> = new Set([
  'shamela-6970', // شرح قطر الندى وبل الصدى
]);

export interface MatnSharhPart {
  isMatn: boolean;
  text: string;
}

/** A «ص» or «ش» standing alone, with the ":" or "-" some editions put after it. */
const MARKER_RE = /(^|\s)([صش])(?:[ \t]*[:\-–]|(?=\s|$))/g;

/**
 * Splits the text runs of ONE page into matn and commentary, dropping the markers.
 * Each page is read by itself: when its first marker is «ش», what stands above it is the end of a matn
 * that began on the page before. Returns one list of parts per run, or null when the page has no marker.
 */
export function splitMatnSharh(runs: string[]): MatnSharhPart[][] | null {
  const first = runs.join('\n').match(new RegExp(MARKER_RE.source));
  if (!first) return null;
  let isMatn = first[2] === 'ش';

  return runs.map((run) => {
    const parts: MatnSharhPart[] = [];
    const push = (text: string) => {
      const trimmed = text.trim();
      if (trimmed) parts.push({ isMatn, text: trimmed });
    };
    let from = 0;
    for (const match of run.matchAll(MARKER_RE)) {
      push(run.slice(from, match.index));
      isMatn = match[2] === 'ص';
      from = match.index + match[0].length;
    }
    push(run.slice(from));
    return parts;
  });
}
