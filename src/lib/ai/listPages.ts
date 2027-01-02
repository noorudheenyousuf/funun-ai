/**
 * Where a Shafi'i book gives the list a question asks for («فروض الوضوء ستة ...»). No AI, no imports, so
 * that `node --test` can load it. `followList` is for Fath al-Mu'in, whose lists are numbered but spread
 * over many pages; `listBlock` is for short books that give a list in one place.
 */

/** Words that name the same kind of list; the book may use another one than the question. */
const KINDS: string[][] = [
  ['فروض', 'فرايض', 'اركان', 'فرض', 'ركن'],
  ['شروط', 'شرايط', 'شرط', 'خصال', 'خصله'],
  ['نواقض', 'ينقض'],
  ['مبطلات', 'مفسدات', 'يبطل', 'تبطل', 'مفطرات', 'يفطر'],
  ['موجبات', 'موجب', 'يوجب'],
  ['محرمات', 'يحرم'],
  ['مكروهات', 'يكره'],
  ['واجبات'],
  ['سنن', 'يسن'],
];
const UNITS: Record<string, number> = {
  شييان: 2, شرطان: 2, اثنان: 2, ثلاث: 3, اربع: 4, خمس: 5, ست: 6, سبع: 7, ثمان: 8, ثمانيه: 8, تسع: 9, عشر: 10, احد: 1, احدي: 1, اثنا: 2,
};
const ORDINALS = ['', 'احد', 'ثاني', 'ثالث', 'رابع', 'خامس', 'سادس', 'سابع', 'ثامن', 'تاسع', 'عاشر'];
/** The same subject under another name or form. */
const SAME: Record<string, string> = {
  جنازه: 'ميت', صايم: 'صوم', صيام: 'صوم', قاضي: 'قضاء', شاهد: 'شهاده', شهود: 'شهاده', سارق: 'سرقه', بيع: 'مبيع', بيوع: 'مبيع',
};
const NOISE = /^(?:ما|هي|هو|كم|عدد|في|من|عند|علي|الي|به|الشافعيه|الشافعي|المذهب|مذهب|جميع|كل|بيان|ذكر|صحه|لصحه|وجوب|عقد|حد)$/;
const MAX_PAGES = 8;
const MAX_CHARS = 9_000;

type Normalize = (s: string) => string;
interface Token {
  w: string;
  page: number;
}

const bare = (w: string): string => {
  const s = w.replace(/^و(?!ضوء|قف|صيه|كاله|ديعه|اجب|قوف|ليمه|لي$)(?=...)/, '').replace(/^(?:بال|فال|ال|لل|ل)(?=...)/, '');
  return s.length >= 3 ? s : w;
};
const noun = (w: string): string => SAME[bare(w)] ?? bare(w);

function numberAt(words: string[], i: number): number {
  const unit = (w = '') => UNITS[w] ?? UNITS[w.replace(/^[وبل]/, '')] ?? UNITS[w.replace(/ه$/, '')] ?? UNITS[w.replace(/^[وبل]/, '').replace(/ه$/, '')] ?? 0;
  const n = unit(words[i]);
  if (!n || !/^عشره?$/.test(words[i + 1] || '')) return n === 1 ? 0 : n;
  return n < 10 ? n + 10 : n;
}

interface ListAsked {
  kind: string[];
  subject: string[];
  /** «شروط وجوب الصلاة» and «شروط الصلاة» are two lists */
  duty: boolean;
}

/** The kind of list and its subject, read from the question in Arabic («شروط صحة الصلاة»). */
function askedList(query: string, normalize: Normalize): ListAsked | null {
  const words = plain(query, normalize).split(/[^\p{L}]+/u).filter(Boolean);
  const at = words.findIndex((w) => KINDS.some((k) => k.includes(bare(w))));
  if (at < 0) return null;
  let kind = KINDS.find((k) => k.includes(bare(words[at])))!;
  let subject = words.slice(at + 1).filter((w) => !NOISE.test(w)).map(noun).slice(0, 2);
  // «خطبة الجمعة» is «الخطبة» in the books, and for the tayammum some say «واجبات»
  if (subject[0]?.startsWith('خطب')) subject = subject.slice(0, 1);
  if (subject[0] === 'تيمم' && kind === KINDS[0]) kind = [...kind, 'واجبات'];
  return subject.length > 0 ? { kind, subject, duty: words.includes('وجوب') } : null;
}

/** «أسباب الحدث» is what other books call «نواقض الوضوء». */
function plain(text: string, normalize: Normalize): string {
  return normalize(text.replace(/<[^>]*>|ﷺ/g, ' ')).replace(/اسباب الحدث/g, 'نواقض الوضوء');
}

const pageNumbers = (pages: Record<string, string>) =>
  Object.keys(pages).map(Number).filter(Number.isFinite).sort((a, b) => a - b);

const isSubject = (w: string, s: string) => {
  const b = noun(w);
  return b === s || (b.startsWith(s) && b.length <= s.length + 2);
};

/** True when `near` names the subject itself and not something narrower («صلاة الميت», «زكاة التجارة»). */
function namesSubject(near: string[], asked: ListAsked, strict: boolean): boolean {
  if (asked.duty && !near.includes('وجوب')) return false;
  if (!asked.subject.every((s) => near.some((w) => isSubject(w, s)))) return false;
  const last = asked.subject[asked.subject.length - 1];
  const next = near[near.findIndex((w) => isSubject(w, last)) + 1] || '';
  if (!strict) return !/^ال(?!ا$|ي$|تي$|ذي$)/.test(next);
  return next === '' || /^(?:و.*|ك.*|احد|اي|قبل|هي|مع|الاول|احدها|احدهما)$/.test(next) || numberAt([next, ''], 0) > 0;
}

/** «وثانيها» = 2, «وثاني عشرها» = 12, anything else 0. */
function ordinal(words: Token[], i: number): number {
  const w = words[i].w.replace(/^و/, '');
  if (/^عشر(?:ها|هما)$/.test(words[i + 1]?.w || '')) return w === 'حادي' ? 11 : ORDINALS.indexOf(w) > 1 ? 10 + ORDINALS.indexOf(w) : 0;
  return /(?:هما|ها)$/.test(w) ? Math.max(0, ORDINALS.indexOf(w.replace(/(?:هما|ها)$/, ''))) : 0;
}

/**
 * The pages of a numbered list that is spread over its book: from «أركان الصلاة ... أربعة عشر» along
 * «وثانيها», «وثالثها» ... to the last one. A list inside an item («شروط الوضوء» inside «شروط الصلاة»)
 * has its own numbers and is stepped over. [] when the book's own number is not reached.
 */
export function followList(pages: Record<string, string>, query: string, normalize: Normalize): number[] {
  const asked = askedList(query, normalize);
  if (!asked) return [];
  const words: Token[] = [];
  for (const page of pageNumbers(pages)) {
    // The commentary under the line repeats the matn and carries all the numbers
    const text = (pages[String(page)] || '').split(/(?:^|[\r\n])[ \t]*\u0640{2,}[ \t]*(?=[\r\n]|$)/).pop()!;
    const marked = plain(text, normalize)
      .replace(/([٠-٩]{1,2})\s*-/g, (_all, d: string) => ` #${d.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660))} `)
      .replace(/[.؟]/g, ' | ');
    for (const w of marked.split(/[^\p{L}\d#|]+/u)) if (w) words.push({ w, page });
  }

  interface Open {
    wanted: boolean;
    total: number;
    next: number;
    pages: number[];
    at: number;
    /** Its items have «٢-» only, no «وثانيها» */
    digits: boolean;
    first: boolean;
  }
  let open: Open[] = [];
  for (let i = 0; i < words.length; i++) {
    const { w, page } = words[i];
    const stem = bare(w);
    const kind = KINDS.find((k) => k.includes(stem) || k.includes(stem.replace(/(?:هما|ها|ه)$/, '')));
    if (kind && !/^[يت]/.test(stem)) {
      const after = words.slice(i + 1, i + 24).map((x) => x.w);
      const at = after.slice(0, 8).findIndex((x, k) => numberAt(after, k) > 1 && !/^(?:ال|ل)/.test(x));
      const stop = after.indexOf('|');
      if (at >= 0 && (stop < 0 || at < stop)) {
        const named = after.slice(0, at);
        // «وفروضه ستة: أحدها نية وضوء»: the subject comes with the first item
        const wanted =
          asked.kind.includes(kind[0]) &&
          named.includes('وجوب') === asked.duty &&
          (namesSubject(named, asked, true) ||
            (at === 0 && asked.subject.every((s) => words.slice(Math.max(0, i - 4), i).some((x) => /^ال/.test(x.w) && isSubject(x.w, s)))) ||
            (at === 0 && asked.subject.every((s) => after.slice(1, 8).some((x) => isSubject(x, s)))));
        const total = numberAt(after, at);
        const top = open[open.length - 1];
        // «أركان الصلاة أي فروضها أربعة عشر» is one list
        if (top && top.next === 2 && top.total === total && i - top.at <= 5) top.wanted ||= wanted;
        else open.push({ wanted, total, next: 2, pages: [page], at: i, digits: false, first: false });
        continue;
      }
    }
    const marker = w.startsWith('#');
    // «٢- وثانيها» is one number
    if (marker && words[i + 1] && ordinal(words, i + 1) > 1) continue;
    const item = marker ? Number(w.slice(1)) : ordinal(words, i);
    const top = open[open.length - 1];
    if (item === 1 && top?.next === 2) {
      if (marker) top.digits = true;
      // The first item may stand on the page after the heading
      if (!top.first && top.pages[0] !== page) top.pages.push(page);
      top.first = true;
    }
    if (item < 2) continue;
    let k = open.length - 1;
    while (k >= 0 && (open[k].next !== item || (marker && !open[k].digits))) k--;
    if (k < 0) continue;
    open = open.slice(0, k + 1);
    const list = open[k];
    if (list.pages[list.pages.length - 1] !== page) list.pages.push(page);
    list.next++;
    if (item === list.total) {
      if (list.wanted) return list.pages;
      open.pop();
    }
  }
  return [];
}

/** The pages of a list that stands in one place, to the end of its chapter, and whether the book counts it. */
export function listBlock(pages: Record<string, string>, query: string, normalize: Normalize): { pages: number[]; counted: boolean } {
  const none = { pages: [], counted: false };
  const asked = askedList(query, normalize);
  if (!asked) return none;
  const words: Token[] = [];
  for (const page of pageNumbers(pages)) {
    const text = (pages[String(page)] || '')
      .replace(/<span[^>]*data-type="?title[^>]*>([^<]*)<\/span>/g, ' ¶ $1 | ')
      // Headings of the editor, but not the numbered ones inside a list: «[شروط المبيع]», «[٢ - الحركة]»
      .replace(/\[(?![٠-٩\d]|أ-|ب-)[^[\]]{3,60}\]/g, ' ¶ $& | ');
    const split = plain(text, normalize).replace(/(^|[^\p{L}])(فصل|باب|كتاب)(?=[^\p{L}])/gu, '$1 ¶ $2 ');
    for (const w of split.split(/[^\p{L}¶|]+/u)) if (w) words.push({ w, page });
  }

  let best: { score: number; at: number; counted: boolean } | null = null;
  for (let i = 0; i < words.length; i++) {
    const stem = bare(words[i].w);
    const named = asked.kind.includes(stem);
    if (!named && !asked.kind.includes(stem.replace(/(?:ها|ه)$/, ''))) continue;
    const after = words.slice(i + 1, i + 9).map((x) => x.w);
    const ends = after.findIndex((w) => w === '¶' || w === '|');
    if (ends >= 0) after.length = ends;
    const before = words.slice(Math.max(0, i - 20), i).map((x) => x.w);
    const head = before.lastIndexOf('¶');
    const chapter = head >= 0 ? before.slice(head + 1) : [];
    const counted = after.some((_w, k) => numberAt(after, k) > 1);

    const direct = named && namesSubject(after, asked, true);
    // «باب صفة الصلاة فروضها ثلاثة عشر», «ويصح السلم ... خمس شرائط»
    const over = namesSubject(chapter, asked, false);
    const last = before.length - 1;
    const countedBefore = last >= 0 && (numberAt(before, last) > 1 || numberAt(before, last - 1) > 1);
    const heading = direct && head >= 0 && chapter.length <= 2 && after.slice(0, 2).some((w) => isSubject(w, asked.subject[0]));
    if (!(direct && (counted || heading)) && !(over && (named ? countedBefore : counted))) continue;

    // The heading gives no number itself, the words under it do: «[شروط المبيع]: للمبيع شروط خمسة»
    const below = words.slice(i + 1, i + 14).map((x) => x.w);
    const number = direct ? counted || (heading && below.some((_w, k) => numberAt(below, k) > 1)) : true;
    const other = !asked.duty && (direct ? after : [...after, ...chapter]).includes('وجوب');
    const score = (direct ? 4 : 0) + (head >= 0 ? 2 : 0) + (number ? 1 : 0) - (other ? 5 : 0);
    if (!best || score > best.score) best = { score, at: i, counted: number && !other };
  }
  if (!best) return none;

  const first = words[best.at].page;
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
  return { pages: out, counted: best.counted };
}

interface Book {
  pages: Record<string, string>;
}

/** One book's list: the numbered book when its list is whole, then the first short one that counts it, then any. */
export function chooseList<B extends Book>(
  numbered: B | null,
  short: Array<B | null>,
  query: string,
  normalize: Normalize
): { book: B; pages: number[]; counted: boolean } | null {
  const followed = numbered ? followList(numbered.pages, query, normalize) : [];
  if (numbered && followed.length > 0) return { book: numbered, pages: followed, counted: true };
  const found = short.flatMap((book) => {
    const list = book && listBlock(book.pages, query, normalize);
    return book && list && list.pages.length > 0 ? [{ book, ...list }] : [];
  });
  return found.find((f) => f.counted) ?? found[0] ?? null;
}
