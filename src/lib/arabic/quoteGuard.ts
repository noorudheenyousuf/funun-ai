/**
 * Holds every «quote» of an AI answer against the pages the AI was given, without AI: words between «»
 * must be the book's own. A quote that is nearly right becomes the book's wording, one credited to the
 * wrong source gets the right number, and one that stands in no source is not shown.
 * Pure and without imports, so that `node --test` can load it.
 */

export interface GuardSource {
  text: string;
  /** Same value for all sources of one book: a moved number stays in the book when it can. */
  book: string;
}

const MARKS = /[\u064B-\u065F\u0670\u0640]/;
const ARABIC_LETTER = /[\u0621-\u064A]/;
const REF = '\\[[\\d٠-٩۰-۹]+(?:\\s*[,،]\\s*[\\d٠-٩۰-۹]+)*\\]';
const REF_GROUP = new RegExp(`${REF}(?:\\s*${REF})*`, 'g');
const NEGATIONS = new Set(['لا', 'ولا', 'فلا', 'لم', 'ولم', 'فلم', 'لن', 'ولن', 'ليس', 'وليس', 'ليست']);
const RULING =
  /^[وفبل]?(?:ال)?(?:يحرم|تحرم|حرم|حرام|تحريم|يجوز|تجوز|جاز|جواز|جائز|يحل|تحل|حل|حلال|يباح|مباح|يكره|مكروه|يجب|واجب|يسن|سنه|يندب|يستحب|يصح|يبطل|ينبغي|يمتنع)$/;
/** How far back (words) the book's sentence is followed when the AI changed the start of a quote. */
const LOOK_BACK = 25;

const latinDigits = (s: string) =>
  s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));

/** [١١] -> [11] and a line that starts with «١.» -> «1.», so that every answer has one kind of number. */
export function latinRefs(text: string): string {
  return text
    .replace(new RegExp(REF, 'g'), latinDigits)
    .replace(/^([ \t]*(?:\*\*)?)([٠-٩۰-۹]{1,2})(?=[.)])/gm, (_all, lead: string, n: string) => lead + latinDigits(n));
}

interface Word {
  w: string;
  /** Without a leading و/ف and with one kind of hamza: «وجاز» = «جاز», «اقتنائه» = «اقتناؤه». */
  near: string;
  start: number;
  end: number;
}

interface Prepared {
  text: string;
  words: Word[];
  book: string;
}

/** Tags and footnote marks out, and «(كـ) ــما» written as one word (not «اهـ» with the next). */
function clean(text: string): string {
  return text
    .replace(/<[^>]*>/g, ' ')
    .replace(/\(?¬[\d٠-٩]+\)?/g, ' ')
    .replace(/([\u0621-\u064A][\u064B-\u0652]*)[٠-٩]+/g, '$1')
    .replace(/(?<!ه)ـ\)?\s+ـ*(?=[\u0621-\u064A])/g, 'ـ');
}

function toWords(text: string): Word[] {
  const out: Word[] = [];
  let w = '';
  let start = 0;
  let end = 0;
  const push = () => {
    if (w) {
      const plain = w.length >= 3 ? w.replace(/^[وف]/, '') : w;
      out.push({ w, near: plain.replace(/[ؤئ]/g, 'ء'), start, end });
    }
    w = '';
  };
  for (let i = 0; i < text.length; i++) {
    let ch = text[i];
    if (MARKS.test(ch)) {
      if (w) end = i + 1;
      continue;
    }
    if (!/[\p{L}\p{N}]/u.test(ch)) {
      push();
      continue;
    }
    if (/[أإآٱ]/.test(ch)) ch = 'ا';
    else if (ch === 'ة') ch = 'ه';
    else if (ch === 'ى') ch = 'ي';
    if (!w) start = i;
    w += ch.toLowerCase();
    end = i + 1;
  }
  push();
  return out;
}

/** The book's own words, fit to stand between «». */
function slice(source: Prepared, from: number, to: number): string {
  return source.text
    .slice(source.words[from].start, source.words[to].end)
    .replace(/[()[\]{}«»"ـ]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([،؛.:])/g, '$1')
    .trim();
}

/** Where the words stand unbroken in the source; the first may lack its و/ف/ب/ك/ل («جاز» in «وجاز»). */
function findExact(source: Prepared, quote: Word[]): number[] {
  const out: number[] = [];
  const { words } = source;
  for (let i = 0; i + quote.length <= words.length; i++) {
    const first = words[i].w;
    if (first !== quote[0].w && !(first.endsWith(quote[0].w) && /^[وفبكل]{1,2}$/.test(first.slice(0, -quote[0].w.length)))) {
      continue;
    }
    let k = 1;
    while (k < quote.length && words[i + k].w === quote[k].w) k++;
    if (k === quote.length) out.push(i);
  }
  return out;
}

/** «يجوز كذا» cut out of «لا يجوز كذا»: true when the word before turns the meaning round. */
function isNegated(source: Prepared, at: number): boolean {
  return at > 0 && NEGATIONS.has(source.words[at - 1].w) && !/^[اأ][وم]$/.test(source.words[at - 2]?.w || '');
}

interface Alignment {
  score: number;
  from: number;
  to: number;
  /** Weight of the quote's words that were found, 0 to 1. */
  share: number;
  matched: number;
  firstQuoteWord: number;
}

const weight = (w: Word) => (w.w.length <= 3 ? 1 : 3);

/** The stretch of the source that is most like the quote: words may be missing or changed on either side. */
function align(source: Prepared, quote: Word[]): Alignment | null {
  const n = source.words.length;
  const total = quote.reduce((sum, w) => sum + weight(w), 0);
  type Cell = { score: number; from: number; got: number; matched: number; firstQ: number };
  const none: Cell = { score: 0, from: -1, got: 0, matched: 0, firstQ: -1 };
  let prev: Cell[] = new Array(n + 1).fill(none);
  let best: Alignment | null = null;
  for (let q = 0; q < quote.length; q++) {
    const row: Cell[] = new Array(n + 1).fill(none);
    const w = weight(quote[q]);
    for (let j = 1; j <= n; j++) {
      let cell = none;
      const diag = prev[j - 1];
      if (source.words[j - 1].near === quote[q].near) {
        cell = {
          score: diag.score + w,
          from: diag.score > 0 ? diag.from : j - 1,
          got: (diag.score > 0 ? diag.got : 0) + w,
          matched: (diag.score > 0 ? diag.matched : 0) + 1,
          firstQ: diag.score > 0 ? diag.firstQ : q,
        };
        if (!best || cell.score > best.score) {
          best = {
            score: cell.score,
            from: cell.from,
            to: j - 1,
            share: cell.got / total,
            matched: cell.matched,
            firstQuoteWord: cell.firstQ,
          };
        }
      } else if (diag.score > 2) {
        cell = { ...diag, score: diag.score - 2 };
      }
      if (prev[j].score - 2 > cell.score) cell = { ...prev[j], score: prev[j].score - 2 };
      if (row[j - 1].score - 0.5 > cell.score) cell = { ...row[j - 1], score: row[j - 1].score - 0.5 };
      row[j] = cell;
    }
    prev = row;
  }
  if (!best || best.matched < 3 || best.share < 0.6) return null;
  return best.to - best.from + 1 <= quote.length * 2 + 12 ? best : null;
}

const ORDINAL =
  /^و?(?:الاول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|الحادي|اولها|ثانيها|ثالثها|رابعها|خامسها|سادسها|سابعها|ثامنها|تاسعها|عاشرها)$/;

/**
 * A new chapter or the next item of a list («... الثالث غسل اليدين الرابع مسح ...») begins at this word.
 * «التشهد الأول» is no list: there the number follows a word with «ال».
 */
function beginsAnew(source: Prepared, i: number): boolean {
  const { w } = source.words[i];
  if (/^(?:فصل|باب)$/.test(w)) return true;
  return ORDINAL.test(w) && (i === 0 || !/^و?ال/.test(source.words[i - 1].w));
}

/** The AI changed how the quote begins: go back to where the book's sentence gives its ruling. */
function sentenceStart(source: Prepared, from: number): number {
  if (RULING.test(source.words[from].w) && !isNegated(source, from)) return from;
  let ruling = -1;
  for (let i = from - 1; i >= Math.max(0, from - LOOK_BACK); i--) {
    const gap = source.text.slice(source.words[i].end, source.words[i + 1].start);
    if (/[.؛؟]/.test(gap) || beginsAnew(source, i)) break;
    if (RULING.test(source.words[i].w)) {
      ruling = i;
      break;
    }
  }
  if (ruling < 0) return from;
  return isNegated(source, ruling) ? ruling - 1 : ruling;
}

const spelled = (word: string) => [...word].join('[\\u064B-\\u0652]*') + '[\\u064B-\\u0652]*';
const UNITS = 'حاد[يى]|ثان[يى]|ثالث|رابع|خامس|سادس|سابع|ثامن|تاسع|عاشر|أول|احد|أحد|الأول|الثان[يى]|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر'
  .split('|')
  .map((u) => (u.includes('[') ? spelled(u.slice(0, u.indexOf('['))) + '[يى][\\u064B-\\u0652]*' : spelled(u)))
  .join('|');
/** The book's own count at the head of an item: «٥- وخامسها: ركوع», «١٢- وثاني عشرها: قعود», «الثاني: النفع». */
const ITEM_COUNT = new RegExp(
  `^\\s*(?:[\\d٠-٩۰-۹]{1,2}\\s*[-–]\\s*)?(?:(?:و[\\u064B-\\u0652]*)?(?:(?:${UNITS})(?:\\s+${spelled('عشر')})?(?:${spelled('هما')}|${spelled('ها')})(?:\\s*:|(?=\\s))|(?:${UNITS})\\s*:)\\s*)?`
);
/** «5. » at the start of a line of the answer. */
const ITEM = /^\s*[\d٠-٩۰-۹]{1,2}[.)]\s+/;
/** An item's name is held back this far (characters) to see whether its quote only says it again. */
const NAME_LENGTH = 80;

const withoutCount = (quote: string): string => {
  // «أركان الصلاة: ١- نية»: the heading goes with the count
  const rest = quote.replace(/^[^:«»\d٠-٩]{1,40}:\s*(?=[٠-٩\d]{1,2}\s*[-–])/, '').replace(ITEM_COUNT, '');
  return ARABIC_LETTER.test(rest) ? rest : quote;
};

/** «كما في» with no book after it, straight before a quote. */
const AS_IN = /[،,]?\s*(?:وذلك\s+)?كما\s+(?:في|قال|جاء(?:\s+في)?|ورد(?:\s+في)?)\s*:?\s*$/;

const beginsWith = (quote: string, name: string): boolean => {
  const key = (t: string) => toWords(t).map((w) => w.near.replace(/^ال(?=..)/, '')).join(' ');
  return key(name) !== '' && `${key(quote)} `.startsWith(`${key(name)} `);
};

type Verdict =
  | { kind: 'keep'; source?: number }
  | { kind: 'book'; text: string; source: number }
  | { kind: 'unquote' }
  | { kind: 'drop' };

export interface QuoteGuard {
  /** Takes the next piece of the answer and returns what may be shown now. */
  push(delta: string): string;
  /** The rest, at the end of the answer. */
  flush(): string;
}

/** `names`: book titles, authors and the question; they may stand between «» without being a quote. */
export function createQuoteGuard(sources: GuardSource[], names: string[] = []): QuoteGuard {
  const cache = new Map<number, Prepared>();
  const source = (i: number): Prepared => {
    let p = cache.get(i);
    if (!p) {
      const text = clean(sources[i].text);
      p = { text, words: toWords(text), book: sources[i].book };
      cache.set(i, p);
    }
    return p;
  };
  // «النهاية» for «نهاية المحتاج»
  const title = (words: Word[]) => words.map((w) => ({ ...w, w: w.w.replace(/^ال(?=..)/, '') }));
  const known: Prepared[] = names.filter(Boolean).map((t) => ({ text: t, words: title(toWords(t)), book: '' }));
  let buffer = '';
  /** What this line already shows, to see a «لا» before a quote and to know that a line begins. */
  let shown = '';

  const judge = (quote: string, refs: number[], before: string, inList: boolean): Verdict => {
    if (!ARABIC_LETTER.test(quote)) return { kind: 'keep' };
    const parts = quote
      .split(/…|\.{2,}/)
      .map((p) => toWords(clean(p)))
      .filter((p) => p.length > 0);
    const words = parts.flat();
    if (words.length === 0) return { kind: 'keep' };
    // The credited sources first, then the same books, then the rest
    const books = new Set(refs.map((r) => sources[r].book));
    const rest = sources.map((_s, i) => i).filter((i) => !refs.includes(i));
    const others = [...rest.filter((i) => books.has(sources[i].book)), ...rest.filter((i) => !books.has(sources[i].book))];

    const exactIn = (i: number): Verdict | null => {
      const places = parts.map((p) => findExact(source(i), p));
      if (places.some((p) => p.length === 0)) return null;
      const saysNo = NEGATIONS.has(toWords(before).pop()?.w || '');
      if (parts.length === 1 && !saysNo && places[0].every((at) => isNegated(source(i), at))) {
        const at = places[0][0];
        return { kind: 'book', text: slice(source(i), at - 1, at + words.length - 1), source: i };
      }
      return { kind: 'keep', source: i };
    };
    for (const i of refs) {
      const hit = exactIn(i);
      if (hit) return hit;
    }
    if (parts.length === 1 && known.some((k) => findExact(k, title(words)).length > 0)) return { kind: 'keep' };
    // A word or two stands in many pages, so it says nothing about where it was taken from
    if (refs.length === 0 || words.length >= 3) {
      for (const i of others) {
        const hit = exactIn(i);
        if (hit) return hit;
      }
    }
    // «نية» of a list credited to the page beside its own: the nearest page of that book which has it
    if (inList && refs.length > 0 && words.length < 3) {
      const near = rest.filter((i) => books.has(sources[i].book)).sort((a, b) => Math.abs(a - refs[0]) - Math.abs(b - refs[0]));
      for (const i of near) {
        const hit = exactIn(i);
        if (hit) return hit;
      }
    }
    if (words.length >= 4) {
      for (const group of [refs, others]) {
        let best: { at: Alignment; i: number } | null = null;
        for (const i of group) {
          const at = align(source(i), words);
          if (at && (!best || at.score > best.at.score)) best = { at, i };
        }
        if (!best) continue;
        const { at, i } = best;
        const from = at.firstQuoteWord > 0 ? sentenceStart(source(i), at.from) : at.from;
        return { kind: 'book', text: slice(source(i), from, at.to), source: i };
      }
    }
    // Without a number it was no more than the AI's own words between marks
    return refs.length > 0 && words.length >= 4 ? { kind: 'drop' } : { kind: 'unquote' };
  };

  /** A piece that ends with the numbers of its quotes, or with the line. */
  const settle = (piece: string): string => {
    const text = latinRefs(piece);
    const lastQuote = text.lastIndexOf('»');
    const tail = text.slice(lastQuote + 1);
    const refs = [...tail.matchAll(new RegExp(REF, 'g'))]
      .flatMap((r) => r[0].match(/\d+/g) || [])
      .map((n) => Number(n) - 1)
      .filter((i, k, all) => i >= 0 && i < sources.length && all.indexOf(i) === k);
    const quotes = [...text.matchAll(/«([^«»]*)»/g)];
    if (quotes.length === 0) return text.includes('»') ? text : text.replace(/«/g, '');

    const marker = shown.trim() ? '' : text.match(ITEM)?.[0] ?? '';
    const inList = marker !== '' || ITEM.test(shown);
    let out = '';
    let at = 0;
    let moved: number | null = null;
    for (const m of quotes) {
      const before = inList ? text.slice(at, m.index).replace(AS_IN, ' ') : text.slice(at, m.index);
      out += before;
      at = m.index + m[0].length;
      const quote = inList ? withoutCount(m[1]) : m[1];
      const verdict = judge(quote, refs, shown + out, inList);
      // «ركوع «ركوع بانحناء»»: an item whose quote begins with its name is shown once, in the book's words
      const words = verdict.kind === 'book' ? verdict.text : quote;
      if (marker && m === quotes[0] && verdict.kind !== 'drop' && beginsWith(words, before.slice(marker.length))) out = marker;
      if (verdict.kind === 'keep' || verdict.kind === 'book') {
        out += `«${words}»`;
        if (refs.length > 0 && verdict.source !== undefined && !refs.includes(verdict.source)) {
          if (quotes.length === 1) moved = verdict.source;
          else out += ` [${verdict.source + 1}]`;
        }
      } else if (verdict.kind === 'unquote') {
        out += quote;
      } else {
        // Left out without a word
      }
    }
    if (moved !== null) {
      const right = `[${moved + 1}]`;
      let done = false;
      return out + tail.replace(REF_GROUP, (g) => (done ? g : ((done = true), right)));
    }
    // Nothing between two spaces when the last quote was left out
    return out + (/\s$/.test(shown + out) ? tail.replace(/^ /, '') : tail);
  };

  const show = (text: string): string => {
    const nl = text.lastIndexOf('\n');
    shown = nl >= 0 ? text.slice(nl + 1) : shown + text;
    return text;
  };

  /** The length of the next piece that can be shown, 0 when more text is needed first. */
  const ready = (): { length: number; settled: boolean } => {
    const nl = buffer.indexOf('\n');
    const line = nl >= 0 ? buffer.slice(0, nl + 1) : buffer;
    const mark = line.search(/[«[]/);
    const atStart = !shown.trim();
    const named = atStart && ITEM.test(line) && (mark < 0 ? nl < 0 && line.length <= NAME_LENGTH : line[mark] === '«' && mark <= NAME_LENGTH);
    if (named && mark < 0) return { length: 0, settled: false };
    if (mark < 0) {
      // «١» at the start of a line may become «1.», and «1.» begin an item
      if (nl < 0 && atStart && /^[\s*]*[\d٠-٩۰-۹]{0,2}[.)]?$/.test(line)) return { length: 0, settled: false };
      return { length: line.length, settled: false };
    }
    if (mark > 0 && !named) return { length: mark, settled: false };
    for (const m of line.matchAll(REF_GROUP)) {
      const end = m.index + m[0].length;
      // More numbers may follow, and a number inside a quote belongs to the quote
      if (line.slice(0, end).split('«').length !== line.slice(0, end).split('»').length) continue;
      const next = line.slice(end).trimStart();
      if (next && !next.startsWith('[')) return { length: end, settled: true };
    }
    return nl >= 0 ? { length: line.length, settled: true } : { length: 0, settled: true };
  };

  return {
    push(delta) {
      buffer += delta;
      let out = '';
      while (buffer) {
        const { length, settled } = ready();
        if (length === 0) break;
        const piece = buffer.slice(0, length);
        buffer = buffer.slice(length);
        out += show(settled ? settle(piece) : shown.trim() ? piece : latinRefs(piece));
      }
      return out;
    },
    flush() {
      const piece = buffer;
      buffer = '';
      return piece ? show(settle(piece)) : '';
    },
  };
}
