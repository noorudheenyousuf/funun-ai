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

/** The AI changed how the quote begins: go back to where the book's sentence gives its ruling. */
function sentenceStart(source: Prepared, from: number): number {
  if (RULING.test(source.words[from].w) && !isNegated(source, from)) return from;
  let ruling = -1;
  for (let i = from - 1; i >= Math.max(0, from - LOOK_BACK); i--) {
    const gap = source.text.slice(source.words[i].end, source.words[i + 1].start);
    if (/[.؛؟]/.test(gap)) break;
    if (RULING.test(source.words[i].w)) {
      ruling = i;
      break;
    }
  }
  if (ruling < 0) return from;
  return isNegated(source, ruling) ? ruling - 1 : ruling;
}

type Verdict =
  | { kind: 'keep'; source?: number }
  | { kind: 'book'; text: string; source: number; changed: boolean }
  | { kind: 'unquote' }
  | { kind: 'drop' };

export interface QuoteGuard {
  /** Takes the next piece of the answer and returns what may be shown now. */
  push(delta: string): string;
  /** The rest, at the end of the answer. */
  flush(): string;
  /** A line for the end of the answer when a quote was changed or left out, else ''. */
  note(answer: string): string;
}

const isMalayalam = (s: string) => /[\u0D00-\u0D7F]/.test(s);
const isMostlyArabic = (s: string) => (s.match(/[\u0621-\u064A]/g) || []).length > (s.match(/[A-Za-z]/g) || []).length;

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
  let changed = 0;
  let dropped = 0;

  const judge = (quote: string, refs: number[], before: string): Verdict => {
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
        return { kind: 'book', text: slice(source(i), at - 1, at + words.length - 1), source: i, changed: true };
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
        const book = source(i).words.slice(from, at.to + 1);
        const same = book.length === words.length && book.every((w, k) => w.near === words[k].near);
        return { kind: 'book', text: slice(source(i), from, at.to), source: i, changed: !same };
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

    let out = '';
    let at = 0;
    let moved: number | null = null;
    for (const m of quotes) {
      const before = text.slice(at, m.index);
      out += before;
      at = m.index + m[0].length;
      const verdict = judge(m[1], refs, shown + out);
      if (verdict.kind === 'keep' || verdict.kind === 'book') {
        out += verdict.kind === 'book' ? `«${verdict.text}»` : m[0];
        if (verdict.kind === 'book' && verdict.changed) changed++;
        if (refs.length > 0 && verdict.source !== undefined && !refs.includes(verdict.source)) {
          if (quotes.length === 1) moved = verdict.source;
          else out += ` [${verdict.source + 1}]`;
        }
      } else if (verdict.kind === 'unquote') {
        out += m[1];
      } else {
        dropped++;
        out += isMalayalam(shown + text)
          ? '(ഉദ്ധരണി കിതാബിൽ കണ്ടെത്താനാവാത്തതിനാൽ ഒഴിവാക്കി)'
          : isMostlyArabic(shown + text)
            ? '(حُذف نقل لم يوجد في الكتاب)'
            : '(a quote not found in the book was left out)';
      }
    }
    if (moved !== null) {
      const right = `[${moved + 1}]`;
      let done = false;
      return out + tail.replace(REF_GROUP, (g) => (done ? g : ((done = true), right)));
    }
    return out + tail;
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
    if (mark < 0) {
      // «١» at the start of a line may become «1.»
      if (nl < 0 && !shown.trim() && /^[\s*]*[٠-٩۰-۹]{0,2}$/.test(line)) return { length: 0, settled: false };
      return { length: line.length, settled: false };
    }
    if (mark > 0) return { length: mark, settled: false };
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
    note(answer) {
      if (changed + dropped === 0) return '';
      if (isMalayalam(answer)) {
        return '\n\n⚠ കിതാബിലെ വാചകവുമായി ഒക്കാത്ത ഉദ്ധരണി തിരുത്തുകയോ ഒഴിവാക്കുകയോ ചെയ്തിട്ടുണ്ട്. ചുറ്റുമുള്ള വിശദീകരണം കിതാബുമായി ഒത്തുനോക്കുക.';
      }
      return isMostlyArabic(answer)
        ? '\n\n⚠ صُحِّح أو حُذف نقل لم يطابق نص الكتاب، فراجع الشرح الذي حوله على الكتاب.'
        : '\n\n⚠ A quote that did not match the book was corrected or left out. Check the explanation around it against the book.';
    },
  };
}
