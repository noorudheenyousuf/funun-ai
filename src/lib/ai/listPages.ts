/**
 * Where a short matn gives the list a question asks for («فروض الوضوء ستة ...»): its pages from the line
 * that names the list to the end of that chapter. No AI, no imports, so that `node --test` can load it.
 */

/** Words that name the same kind of list; the book may use another one than the question. */
const KINDS: string[][] = [
  ['فروض', 'فرايض', 'اركان', 'فرض', 'ركن'],
  ['شروط', 'شرايط', 'شرط'],
  ['نواقض', 'ينقض', 'اسباب الحدث'],
  ['مبطلات', 'يبطل', 'تبطل', 'مفسدات', 'المفطرات', 'يفطر'],
  ['موجبات', 'موجب', 'يوجب', 'اسباب'],
  ['محرمات', 'يحرم', 'المحرمات'],
  ['مكروهات', 'يكره'],
  ['واجبات'],
  ['سنن', 'يسن'],
];
const NUMBERS =
  /^(?:شييان|شرطان|اثنان|ثلاثه?|اربعه?|خمسه?|سته?|سبعه?|ثمانيه?|ثمان|تسعه?|عشره?|احد|احدي|اثنا|خصال|اشياء)$/;
const ORDINAL = /^الاول/;
const MAX_PAGES = 8;
const MAX_CHARS = 9_000;

const bare = (w: string) => {
  const s = w.replace(/^(?:وال|بال|فال|ال|لل|و|ل)(?=...)/, '');
  return s.length >= 3 ? s : w;
};

interface ListAsked {
  kind: string[];
  subject: string[];
}

/** The kind of list and its subject, read from the question in Arabic («شروط صحة الصلاة»). */
export function askedList(query: string, normalize: (s: string) => string): ListAsked | null {
  const words = normalize(query).split(/[^\p{L}]+/u).filter(Boolean);
  const at = words.findIndex((w) => KINDS.some((k) => k.includes(bare(w)) || k.includes(w)));
  if (at < 0) return null;
  const kind = KINDS.find((k) => k.includes(bare(words[at])) || k.includes(words[at]))!;
  const noise = /^(?:ما|هي|هو|كم|عدد|في|من|عند|علي|الشافعيه|الشافعي|المذهب|مذهب|جميع|كل|بيان|ذكر|صحه|وجوب)$/;
  const subject = words
    .slice(at + 1)
    .filter((w) => !noise.test(w))
    .map(bare)
    .slice(0, 2);
  return subject.length > 0 ? { kind, subject } : null;
}

/** The numbers of the pages that hold the list, in order; [] when this book does not plainly give it. */
export function findListPages(
  pages: Record<string, string>,
  query: string,
  normalize: (s: string) => string,
  countOnly = false
): number[] {
  const asked = askedList(query, normalize);
  if (!asked) return [];
  const words: Array<{ w: string; page: number }> = [];
  for (const page of Object.keys(pages).map(Number).filter(Number.isFinite).sort((a, b) => a - b)) {
    const text = (pages[String(page)] || '').replace(/<span[^>]*data-type="?title[^>]*>/g, ' ¶ ').replace(/<[^>]*>|ﷺ/g, ' ');
    for (const w of normalize(text).replace(/(^|[^\p{L}])(فصل|باب|كتاب)(?=[^\p{L}])/gu, '$1 ¶ $2 ').split(/[^\p{L}¶]+/u)) {
      if (w) words.push({ w, page });
    }
  }

  const isSubject = (w: string, s: string) => {
    const b = bare(w);
    return b === s || (b.startsWith(s) && b.length <= s.length + 2);
  };
  const isKind = (w: string) => asked.kind.includes(w) || asked.kind.includes(bare(w));
  const isNumber = (w: string) => NUMBERS.test(w) || NUMBERS.test(w.replace(/^[بلو]/, ''));
  let best: { score: number; at: number } | null = null;
  for (let i = 0; i < words.length; i++) {
    const own = bare(words[i].w).replace(/(?:ها|ه)$/, '');
    const named = isKind(words[i].w);
    if (!named && !asked.kind.includes(own)) continue;
    const after = words.slice(i + 1, i + 9).map((x) => x.w);
    const ends = after.indexOf('¶');
    if (ends >= 0) after.length = ends;
    const before = words.slice(Math.max(0, i - 12), i).map((x) => x.w);
    const head = before.lastIndexOf('¶');
    const chapter = head >= 0 ? before.slice(head + 1) : [];
    const count = (near: string[]) => asked.subject.filter((s) => near.some((w) => isSubject(w, s))).length;

    let found = named ? count(after.slice(0, 4)) : 0;
    const direct = found > 0;
    // «باب صفة الصلاة فروضها ثلاثة عشر», «يصح السلم ... خمس شرائط»
    if (!direct) found = count(chapter);
    if (found === 0) continue;
    const numbered = direct || !named ? after.some(isNumber) : isNumber(before[before.length - 1] || '');
    const isHeading = direct && head >= 0 && chapter.length <= 2;
    if (!numbered && !isHeading) continue;

    // «أركان صلاة الميت» and «زكاة التجارة» are other lists than those of «الصلاة» and «الزكاة»
    const near = direct ? after : chapter;
    const at = near.findIndex((w) => isSubject(w, asked.subject[asked.subject.length - 1]));
    const next = near[at + 1] || '';
    const narrower =
      at < 0 || (direct ? next !== '' && !/^(?:و.*|اي|قبل|هي|في)$/.test(next) && !isNumber(next) && !ORDINAL.test(next) : /^ال/.test(next));
    if (narrower || found < asked.subject.length) continue;
    const score =
      (direct && isSubject(after[0] || '', asked.subject[0]) ? 2 : 0) +
      (head >= 0 ? 2 : 0) +
      (numbered ? 1 : 0);
    if (!best || score > best.score) best = { score, at: i };
  }
  if (!best) return [];

  const first = words[best.at].page;
  if (countOnly) return [first];
  const out = [first];
  let size = (pages[String(first)] || '').length;
  for (let i = best.at + 1; i < words.length; i++) {
    if (words[i].w === '¶') break;
    const page = words[i].page;
    if (page === out[out.length - 1]) continue;
    size += (pages[String(page)] || '').length;
    if (out.length >= MAX_PAGES || size > MAX_CHARS) break;
    out.push(page);
  }
  return out;
}
