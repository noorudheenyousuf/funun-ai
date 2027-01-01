// What kind of fiqh question this is, which madhhab(s) it is about, and which books to open first.
// Pure functions (no imports) so `npm test` can run them directly.

export type Madhhab = 'shafii' | 'hanafi' | 'maliki' | 'hanbali';
export type QuestionType = 'list' | 'definition' | 'ruling' | 'khilaf' | 'other';

export const ALL_MADHHABS: Madhhab[] = ['shafii', 'hanafi', 'maliki', 'hanbali'];

export const MADHHAB_CATEGORY: Record<Madhhab, string> = {
  shafii: 'shafii-fiqh',
  hanafi: 'hanafi-fiqh',
  maliki: 'maliki-fiqh',
  hanbali: 'hanbali-fiqh',
};

const MADHHAB_PATTERNS: Record<Madhhab, RegExp> = {
  shafii: /ശാഫി|ഷാഫി|shafi|شافع/i,
  hanafi: /ഹനഫി|hanafi|حنفي|حنفيه|حنفية|الأحناف|ابي حنيف|أبي حنيف|أبو حنيف/i,
  maliki: /മാലികി|മാലിക്|maliki|المالكي|مالكيه|مالكية|مذهب مالك/i,
  hanbali: /ഹമ്പലി|ഹൻബലി|ഹംബലി|hanbali|حنبل|حنابل/i,
};

/** A saved or submitted value, if it is one of the four. */
export function asMadhhab(value: unknown): Madhhab | null {
  return ALL_MADHHABS.find((m) => m === value) ?? null;
}

/**
 * Whether the question names this author, both normalized. A whole word only («الشافعيه» is not the man
 * «الشافعي»), and not as the name of a school («المذهب الشافعي», «مذهب الشافعي»).
 */
export function namesAuthor(question: string, author: string): boolean {
  const name = author.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // «للشافعي» drops the alif of «ال»
  const forms = name.startsWith('ال') ? `(?:[وفبك]?${name}|[وف]?لل${name.slice(2)})` : `[وفبكل]?${name}`;
  const school = '(?<!(?:مذهب|فقه)(?: الامام)? )';
  return new RegExp(`${school}(?<!\\p{L})${forms}(?!\\p{L})`, 'u').test(question);
}

/** Madhhabs the user named. Empty = none named (answer all four). */
export function detectMadhhabs(question: string): Madhhab[] {
  if (/(4|നാല്|നാലു)\s*മദ്ഹബ|المذاهب الأربعة|(four|4) (madhhabs|schools)/i.test(question)) return [...ALL_MADHHABS];
  return ALL_MADHHABS.filter((m) => MADHHAB_PATTERNS[m].test(question));
}

const DETAIL_RE = /വിശദ|വിവരിച്ച|in detail|more detail|explain|بالتفصيل|التفصيل|فص[ّ]?ل|اشرح|وضّ?ح/i;
const DETAIL_FILLER_RE =
  /വിശദമാക്ക(?:ൂ|ുക|ാമോ)|വിശദീകരി(?:ക്കൂ|ക്കുക|ക്കാമോ)|വിശദീകരണം|വിശദമായി|വിശദാംശം|പറയ(?:ൂ|ുക|ാമോ)|വേണം|തരൂ|തരാമോ|ഒന്ന്|ഇത്|അത്|explain|in detail|more details?|details?|please|this|that|it|فص[ّ]?ل|الجواب|المسألة|بالتفصيل|التفصيل|اشرح|وضّ?ح|أكثر|اكثر|من فضلك|[\s.,!?؟،]+/gi;

/** The user wants a full explanation. */
export function wantsDetail(question: string): boolean {
  return DETAIL_RE.test(question);
}

/** "Explain" with no new topic of its own: it is about the question asked before. */
export function isBareDetailRequest(question: string): boolean {
  return wantsDetail(question) && question.replace(DETAIL_FILLER_RE, '') === '';
}

export function classifyQuestion(question: string): QuestionType {
  const q = question.toLowerCase().replace(/[\u064B-\u0652\u0670]/g, '');
  if (/ഖിലാഫ്|അഭിപ്രായ\s*വ്യത്യാസ|تحقيق الخلاف|خلاف|khilaf|disagree|difference of opinion/.test(q)) return 'khilaf';
  if (/എത്ര|എന്തെല്ലാം|ഏതെല്ലാം|ഏതൊക്കെ|എന്തൊക്കെ|(?<!\p{L})[وب]?كم |عدد|ما هي|ما فروض|فروض|فرائض|أركان|اركان|شروط|نواقض|مبطلات|سنن|how many|what are|list/u.test(q))
    return 'list';
  if (/വിധി|ഹുക്മ്|ഹറാം|ഹലാൽ|ജാഇസ്|അനുവദനീയ|പറ്റുമോ|ആകുമോ|حكم|هل |يجوز|ruling|permissible|halal|haram|can i|is it/.test(q))
    return 'ruling';
  if (/നിർവചന|എന്ന(ാൽ|ു പറഞ്ഞാൽ) എന്ത|എന്താണ്|تعريف|ما معنى|ما هو|what is|define|meaning of/.test(q)) return 'definition';
  return 'other';
}

interface Shelf {
  /** Short books that state rulings and counts plainly */
  basic: string[];
  /** The relied-upon references */
  major: string[];
  /** Consulted when the two above are silent */
  support: string[];
}

// Each entry is the start (or a distinctive part) of a book title inside that madhhab's category
const SHELVES: Record<Madhhab, Shelf> = {
  shafii: {
    basic: ['متن أبي شجاع', 'فتح القريب', 'فتح المعين'],
    major: ['تحفة المحتاج', 'نهاية المحتاج'],
    support: ['مغني المحتاج', 'الفتاوى الكبرى الفقهية', 'أسنى المطالب', 'إعانة الطالبين'],
  },
  hanafi: { basic: ['الهداية في شرح بداية'], major: ['رد المحتار'], support: ['البحر الرائق', 'بدائع الصنائع'] },
  maliki: { basic: ['الشرح الصغير', 'حاشية الصاوي'], major: ['الشرح الكبير'], support: ['حاشية الدسوقي'] },
  hanbali: { basic: ['الروض المربع'], major: ['كشاف القناع'], support: ['شرح منتهى الإرادات'] },
};

const fold = (s: string) =>
  s.replace(/[\u064B-\u0652\u0670\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');

/** Title patterns to open for one question, grouped by madhhab, most useful first. */
export function priorityShelf(madhhabs: Madhhab[], type: QuestionType): Array<{ madhhab: Madhhab; titles: string[] }> {
  const asked = madhhabs.length > 0 ? madhhabs : ALL_MADHHABS;
  const simple = type === 'list' || type === 'definition';
  return asked.map((madhhab) => {
    const { basic, major, support } = SHELVES[madhhab];
    const titles = simple ? [...basic, ...major, ...support] : [...major, ...basic, ...support];
    // One madhhab: go deep. Several: a few books each, or the search runs out of time.
    const count = asked.length === 1 ? 6 : madhhab === 'shafii' ? 3 : 2;
    return { madhhab, titles: titles.slice(0, count) };
  });
}

/** All the madhhab's books in the order to turn to them when those opened first are silent. */
export function nextTitles(madhhab: Madhhab): string[] {
  const { basic, major, support } = SHELVES[madhhab];
  return [...support, ...major, ...basic];
}

/** The book matching a title pattern: a title that starts with it wins over one that only contains it. */
export function pickByTitle<T extends { title_ar: string }>(books: T[], pattern: string): T | null {
  const p = fold(pattern);
  const starts = books.filter((b) => fold(b.title_ar).startsWith(p));
  const pool = starts.length > 0 ? starts : books.filter((b) => fold(b.title_ar).includes(p));
  return pool.sort((a, b) => a.title_ar.length - b.title_ar.length)[0] ?? null;
}

/** Books whose upper text on a page is ANOTHER book: title of the Hashiyah, then the book it annotates. */
const MATN_OWNERS: Array<[RegExp, string]> = [
  [/ترشيح المستفيدين|[إا]عانة الطالبين/, 'فتح المعين للمليباري (وفي ضمنه متنه قرة العين)'],
  [/البجيرمي على الخطيب|تحفة الحبيب على شرح الخطيب/, 'الإقناع للخطيب الشربيني (وفي ضمنه متن أبي شجاع)'],
  [/البجيرمي على (شرح )?المنهج|التجريد لنفع العبيد|حاشية الجمل|فتوحات الوهاب/, 'شرح المنهج لزكريا الأنصاري (وفي ضمنه متنه المنهج)'],
  [/حاشية (الباجوري|البيجوري) على (شرح )?(ابن قاسم|فتح القريب)/, 'فتح القريب لابن قاسم الغزي (وفي ضمنه متن أبي شجاع)'],
  [/قليوبي وعميرة/, 'شرح المحلي (وفي ضمنه المنهاج للنووي)'],
  [/الشرقاوي على (تحفة الطلاب|التحرير|شرح التحرير)/, 'تحفة الطلاب لزكريا الأنصاري'],
  [/رد المحتار/, 'الدر المختار للحصكفي'],
  [/حاشية الدسوقي/, 'الشرح الكبير للدردير'],
  [/بلغة السالك|حاشية الصاوي على الشرح الصغير/, 'الشرح الصغير للدردير'],
  [/حاشية العدوي على كفاية الطالب/, 'كفاية الطالب الرباني لأبي الحسن'],
];

export function matnOwner(bookTitle: string): string | null {
  return MATN_OWNERS.find(([title]) => title.test(bookTitle))?.[1] ?? null;
}

/** The other way round: the matn stands above the line and what stands below it is the book itself. */
const MATN_ABOVE: Array<[RegExp, string]> = [
  [/^مغني المحتاج/, 'منهاج الطالبين للنووي'],
  [/^فتح المعين/, 'قرة العين للمليباري'],
];

/** The matn printed above the line on the pages of such a book, or null for any other book. */
export function matnAbove(bookTitle: string): string | null {
  return MATN_ABOVE.find(([title]) => title.test(bookTitle))?.[1] ?? null;
}

/** What a layer of a page is called, and whether it is a commentator's words on the book rather than the book's own. */
export function layerName(
  bookTitle: string,
  layer: { key: string; labelAr: string; isHashiyah: boolean }
): { label: string; isHashiyah: boolean } {
  const matn = matnAbove(bookTitle);
  if (matn && !layer.isHashiyah) return { label: `المتن: ${matn}`, isHashiyah: false };
  if (matn && layer.key === 's0') return { label: 'الشرح', isHashiyah: false };
  return { label: layer.isHashiyah ? layer.labelAr : 'المتن / الشرح', isHashiyah: layer.isHashiyah };
}

/**
 * Keeps whole sources up to a character budget (a page is never cut in half). Each preferred book gets
 * its first source kept before the rest are filled in order.
 */
export function fitToBudget<T extends { book_id: string }>(
  items: T[],
  preferred: Set<string>,
  budget: number,
  maxItems: number,
  sizeOf: (item: T) => number,
  isKey: (item: T) => boolean = () => false
): T[] {
  const chosen = new Set<T>();
  const seenBooks = new Set<string>();
  let used = 0;
  const take = (item: T) => {
    if (chosen.has(item) || chosen.size >= maxItems) return;
    const size = sizeOf(item);
    if (used + size > budget && chosen.size > 0) return;
    chosen.add(item);
    used += size;
  };
  // A preferred book's source that names the subject goes in before its others
  for (const item of [...items.filter(isKey), ...items]) {
    if (!preferred.has(item.book_id) || seenBooks.has(item.book_id)) continue;
    seenBooks.add(item.book_id);
    take(item);
  }
  for (const item of items) take(item);
  return items.filter((i) => chosen.has(i));
}

/** The three books a Shafi'i ruling is read from. */
export const SHAFII_READING = ['تحفة المحتاج', 'نهاية المحتاج', 'مغني المحتاج'];

/** The books a ruling is read from in each madhhab, each on its own, when the question is about several. */
const READING: Record<Madhhab, string[]> = {
  shafii: [...SHAFII_READING, 'فتح المعين'],
  hanafi: ['رد المحتار', 'الهداية في شرح بداية'],
  maliki: ['الشرح الكبير', 'حاشية الصاوي'],
  hanbali: ['كشاف القناع', 'الروض المربع'],
};
export function readingTitles(madhhab: Madhhab): string[] {
  return READING[madhhab];
}

/** Candidate pages looked at per book before one is chosen. */
export const PAGE_CANDIDATES = 5;

// Endings a short word may take and still be itself («كلبا», «كلبه»); anything longer is another word
const SHORT_ENDING = '(?:ا|ه|ها|هم|هما|ك|ي|ان|ين|ون|ات|ين)?(?!\\p{L})';

/**
 * A verbal noun and its verb are one word to a reader: «اتخاذ», «اتخذ», «يتخذ»; «اقتناء», «اقتنى», «يقتني».
 * For a word of that shape, the letters all its forms share (`body`) and the last one, before which an alif may stand.
 */
function verbForms(word: string): { body: string; last: string } | null {
  const defective = word.match(/^ا([^اويء]{3,})(?:اء|ا|ي)$/);
  if (defective) return { body: defective[1], last: '' };
  const sound = word.match(/^ا([^اويءه]{2,}?)ا?([^اويءه])$/);
  return sound ? { body: sound[1], last: sound[2] } : null;
}
const VERB_START = '[اينتم]';

/** One normalized Arabic word as it is met in a text: with «ال», و/ف/ب/ك/ل in front, and its endings. */
function wordPattern(word: string): string {
  const bare = word.length >= 5 && word.startsWith('ال') ? word.slice(2) : word;
  const verb = verbForms(bare);
  if (verb) return `(?<!\\p{L})[وفبكل]{0,2}(?:ال)?${VERB_START}${verb.body}${verb.last && `ا?${verb.last}`}`;
  const body = bare
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/ه$/, '[هت]')
    .replace(/ء$/, '[ءوي]');
  return `(?<!\\p{L})[وفبكل]{0,2}(?:ال)?${body}${bare.length <= 3 ? SHORT_ENDING : ''}`;
}

/** Letters that normalization folds together, as they stand in the printed text. */
const RAW_LETTER: Record<string, string> = { ا: '[اأإآٱ]', ه: '[هة]', ي: '[يىئ]', و: '[وؤ]', ء: '[ءؤئ]' };

/**
 * A quick test for a page as printed (harakat and all), so that only pages naming the subject, and what is
 * done with it, are normalized and scored. It may let too much through, never too little.
 */
export function rawTopicTest(subject: string[], action: string[]): (text: string) => boolean {
  const mark = '[\\u064B-\\u065F\\u0670\\u06D6-\\u06ED\\u0640]*';
  // A final ة turns into ت before a suffix («هرة», «هرته»)
  const letters = (w: string) =>
    [...w].map((c, i) => (c === 'ه' && i === w.length - 1 ? '[هةت]' : RAW_LETTER[c] ?? c.replace(/[^\p{L}]/u, '.'))).join(mark);
  const ownWord = new RegExp(`(?:^|[^\\p{L}\\p{M}\\u0640])(?:[وفبكل]${mark}){0,2}(?:${letters('ال')}${mark})?$`, 'u');
  const any = (terms: string[]): ((text: string) => boolean) | null => {
    const words = terms.map((t) => t.split(/\s+/).sort((a, b) => b.length - a.length)[0]).filter((w) => w.length >= 2);
    if (words.length === 0) return null;
    const long = words.filter((w) => w.length > 3).map((w) => {
      const bare = w.length >= 5 && w.startsWith('ال') ? w.slice(2) : w;
      const verb = verbForms(bare);
      if (!verb) return letters(bare);
      return `[اأإآٱينتم]${mark}${letters(verb.body)}${mark}${verb.last && `(?:ا${mark})?${letters(verb.last)}`}`;
    });
    // Short words («هر», «هرة») stand inside thousands of others («ظاهره»): only the word by itself counts.
    // What comes before it is looked at afterwards; as part of the pattern it made the reading much slower.
    const short = words
      .filter((w) => w.length <= 3)
      .map((w) => letters(w) + (w.length === 2 ? `${mark}(?:[اهةتكيونم]${mark}){0,3}(?!\\p{L})` : ''));
    const longRe = long.length > 0 ? new RegExp(long.join('|'), 'u') : null;
    const shortRe = short.length > 0 ? new RegExp(short.join('|'), 'gu') : null;
    return (text) => {
      if (longRe?.test(text)) return true;
      if (!shortRe) return false;
      for (const m of text.matchAll(shortRe)) {
        if (ownWord.test(text.slice(Math.max(0, m.index - 16), m.index))) return true;
      }
      return false;
    };
  };
  const a = any(subject);
  const b = any(action);
  return (text) => a !== null && a(text) && (b === null || b(text));
}

/** How far apart (in characters) the subject and what is done with it may stand to be one statement. */
const NEAR = 80;
/** `topicScore` of a page that speaks of the subject and what is done with it in one place. */
export const TOPIC_TOGETHER = 4;
const RULING_WORD =
  /(?<!\p{L})[وفبكل]{0,2}(?:ال)?(?:يجوز|تجوز|جاز|جواز|جايز|يحرم|تحرم|حرم|حرمه|حرام|محرم|تحريم|يحل|تحل|حل|حلال|يباح|تباح|مباح|اباحه|يكره|تكره|كره|كراهه|مكروه|باس|ينبغي|يجب|تجب|يسن|تسن|يندب|يستحب|يمتنع|يصح|تصح)(?!\p{L})/gu;

/**
 * Matters in which the subject comes up without being ruled on itself: a bequest of it, what it destroyed,
 * its theft, an admission of owing it. Such a page often holds the asked words too, so it stands behind one that has them plainly.
 */
const SIDE_MATTER = /(?<!\p{L})[وفبكل]{0,2}(?:ال)?(?:وصي[هت]|موصي|اوصي|دي[هت]|ضمان|ضمن|يضمن|ضامن|جناي[هت]|قصاص|سرق[هت]?|سارق|غصب|غاصب|اقرار|المقر|تفسير|فسر|متمول|يتمول)(?:ه|ها)?(?!\p{L})/gu;

/**
 * Scores a page for what the question is about: 0 when the subject (any of its names) is not on it, however
 * often the other words are; 1 = the subject alone, 2 = also what is done with it, 4 to 10 = both in one place:
 * more when they stand side by side («اقتناء الكلب») and when a ruling word («يجوز», «يحرم») goes with them, most of all right before
 * what is done («يحرم اقتناء»).
 * Both met only in talk of another matter (`SIDE_MATTER`, unless it is what is asked) count 2 less.
 * The fraction (how often) only orders equal pages. Terms and text must be normalized.
 */
export function topicScorer(subject: string[], action: string[]): (text: string) => number {
  // A name of several words counts where all of them are on the page: its first word gives the place
  const names = subject
    .map((term) => term.split(/\s+/).filter((w) => w.length >= 2).map((w) => new RegExp(wordPattern(w), 'gu')))
    .filter((words) => words.length > 0);
  const actions = action
    .flatMap((term) => term.split(/\s+/))
    .filter((w) => w.length >= 2)
    .map((w) => new RegExp(wordPattern(w), 'gu'));
  const asked = [...subject, ...action].some((term) => term.search(SIDE_MATTER) >= 0);
  type Place = { from: number; to: number };
  const places = (text: string, re: RegExp): Place[] =>
    Array.from(text.matchAll(re), (m) => ({ from: m.index ?? 0, to: (m.index ?? 0) + m[0].length }));
  const gap = (a: Place, b: Place) => Math.max(0, Math.max(a.from, b.from) - Math.min(a.to, b.to));
  return (text) => {
    const at = names.flatMap((words) => {
      const found = words.map((re) => places(text, re));
      return found.every((f) => f.length > 0) ? found[0] : [];
    });
    if (at.length === 0) return 0;
    const done = actions.flatMap((re) => places(text, re));
    if (done.length === 0) return 1 + Math.min(at.length, 9) / 100;
    const rulings = places(text, RULING_WORD);
    const aside = asked ? [] : places(text, SIDE_MATTER);
    let best = 0;
    let pairs = 0;
    for (const a of at) {
      for (const b of done) {
        const apart = gap(a, b);
        if (apart > NEAR) continue;
        pairs++;
        const pair = { from: Math.min(a.from, b.from), to: Math.max(a.to, b.to) };
        const ruled = rulings.some((r) => gap(r, pair) <= NEAR / 2);
        // «يحرم اقتناء», «ويجوز اتخاذه»: the ruling is given on the very thing asked
        const direct = rulings.some((r) => r.to <= b.from && b.from - r.to <= 2);
        const beside = aside.some((r) => gap(r, pair) <= NEAR * 2);
        best = Math.max(best, TOPIC_TOGETHER + (apart <= 8 ? 2 : apart <= 40 ? 1 : 0) + (ruled ? 2 : 0) + (direct ? 2 : 0) - (beside ? 2 : 0));
      }
    }
    return best > 0 ? best + Math.min(pairs, 9) / 20 : 2 + Math.min(at.length, 9) / 100;
  };
}

/** Words that forbid or discourage; the other ruling words allow, unless a negation stands before them. */
const FORBIDS = /^[وفبكل]{0,2}(?:ال)?(?:يحرم|تحرم|حرم|حرمه|حرام|محرم|تحريم|يكره|تكره|كره|كراهه|مكروه|يمتنع)$/;
const NEGATION_BEFORE = /(?<!\p{L})[وف]?(?:لا|لم|لن|ليس|غير) $/u;
/** The longest stretch of the book given as one ruling. */
const RULING_LENGTH = 320;

/**
 * The sentences of a source that rule on the very thing asked, in the book's words, most direct first and with both
 * sides when it has them («يحرم …» and «ويجوز …»). For the prompt only: a small model passes over them in a long
 * page. `normalize` must keep the words apart as they are. The terms must be normalized.
 */
export function rulingLines(
  raw: string,
  subject: string[],
  action: string[],
  normalize: (word: string) => string,
  max = 3
): string[] {
  const words: { from: number; to: number; at: number }[] = [];
  let text = '';
  for (const m of raw.matchAll(/[\p{L}\p{M}\u0640]+/gu)) {
    const w = normalize(m[0]);
    if (!w) continue;
    words.push({ from: m.index, to: m.index + m[0].length, at: text.length });
    text += `${w} `;
  }
  const patterns = (terms: string[]) =>
    terms.flatMap((t) => t.split(/\s+/)).filter((w) => w.length >= 2).map((w) => new RegExp(wordPattern(w) + '\\p{L}*', 'gu'));
  const places = (re: RegExp) => Array.from(text.matchAll(re), (m) => ({ from: m.index, to: m.index + m[0].length, word: m[0] }));
  const names = patterns(subject).flatMap(places);
  const done = patterns(action).flatMap(places);
  if (names.length === 0 || done.length === 0) return [];
  const aside = [...subject, ...action].some((t) => t.search(SIDE_MATTER) >= 0) ? [] : places(SIDE_MATTER);
  const wordAt = (at: number) => {
    let lo = 0;
    let hi = words.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (words[mid].at <= at) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };

  type Found = { from: number; to: number; score: number; forbids: boolean };
  const found: Found[] = [];
  /** `since`: where the thing was named, when the ruling only says «it». */
  const add = (at: number, score: number, forbids: boolean, since = at) => {
    let first = wordAt(at);
    const start = wordAt(since);
    if (since < at && !/[.؟]/.test(raw.slice(words[start].from, words[first].from))) first = start;
    // «لا», «وإنما», «إلا أنه لا»: the word before belongs to the ruling
    if (first > 0 && /^[وف]?(?:لا|لم|لن|ليس|غير|انما)$/.test(text.slice(words[first - 1].at, words[first].at - 1))) first--;
    const from = words[first].from;
    let last = first;
    while (last + 1 < words.length && words[last + 1].to - from <= RULING_LENGTH) {
      if (last - first >= 5 && /[.؟]/.test(raw.slice(words[last].to, words[last + 1].from))) break;
      last++;
    }
    const beside = aside.some((p) => Math.abs(p.from - at) <= NEAR * 2);
    found.push({ from, to: words[last].to, score: score - (beside ? 3 : 0), forbids });
  };
  for (const b of done) {
    // «اقتناء الكلب», or «اقتناؤه» with the subject named shortly before
    const named = names.some((a) => a.from >= b.to && a.from - b.to <= NEAR / 2);
    const pronoun = /(?:ه|ها|هم|هما|هن)$/.test(b.word) && names.some((a) => a.to <= b.from && b.from - a.to <= NEAR * 4);
    if (!named && !pronoun) continue;
    const it = named ? undefined : names.filter((a) => a.to <= b.from && b.from - a.to <= NEAR).pop()?.from;
    if (NEGATION_BEFORE.test(text.slice(0, b.from))) {
      add(b.from, 3, true, it);
      continue;
    }
    const ruling = places(RULING_WORD)
      .filter((r) => r.to <= b.from && b.from - r.to <= NEAR / 2)
      .pop();
    if (!ruling) {
      if (named) add(b.from, 1, false);
      continue;
    }
    const negated = NEGATION_BEFORE.test(text.slice(0, ruling.from));
    add(ruling.from, b.from - ruling.to <= 2 ? 4 : 2, FORBIDS.test(ruling.word) !== negated, Math.min(it ?? ruling.from, ruling.from));
  }
  found.sort((x, y) => y.score - x.score || x.from - y.from);
  const chosen: Found[] = [];
  const take = (f: Found | undefined) => {
    if (!f || chosen.includes(f)) return;
    const near = chosen.find((c) => f.from < c.to && c.from < f.to);
    if (!near) {
      if (chosen.length < max) chosen.push(f);
      return;
    }
    // «ويجوز … ولا يجوز …» in one breath is one line
    const [from, to] = [Math.min(near.from, f.from), Math.max(near.to, f.to)];
    if (to - from <= RULING_LENGTH * 2) [near.from, near.to] = [from, to];
  };
  // Words about another matter are no ruling on this one, and the bare words count only where nothing rules
  const ruled = found.filter((f) => f.score >= 2);
  const plain = ruled.length > 0 ? ruled : found.filter((f) => f.score > 0).slice(0, 1);
  take(plain.find((f) => f.forbids));
  take(plain.find((f) => !f.forbids));
  plain.forEach(take);
  return chosen
    .filter((f) => !chosen.some((c) => c !== f && c.from <= f.from && f.to <= c.to))
    .sort((x, y) => x.from - y.from)
    .map((f) => raw.slice(f.from, f.to).replace(/\s+/g, ' ').trim());
}

/**
 * Candidate pages of each group of books: up to 3 the search ranked best among those naming the asked
 * words, then those a direct reading of the book scores highest. A group naming none of them is left out.
 * `extra` adds that many other books that name them. `searchedFirst` 0 = the whole books were read, so the
 * score alone decides.
 */
export function focusCandidates<T extends { book_id: string; volume_number?: number | null; page_number: number }>(
  ranked: T[],
  scanned: T[],
  groups: string[][],
  score: (row: T) => number,
  extra: number,
  searchedFirst = 3,
  perGroup = PAGE_CANDIDATES
): T[][] {
  const key = (r: T) => `${r.book_id}:${r.volume_number || 1}:${r.page_number}`;
  const listed = new Set(groups.flat());
  const others: string[][] = [];
  for (const row of ranked) {
    if (others.length >= extra) break;
    if (!listed.has(row.book_id) && score(row) > 0 && !others.some((g) => g[0] === row.book_id)) {
      others.push([row.book_id]);
    }
  }
  return [...groups, ...others].flatMap((group) => {
    const mine = (rows: T[]) => rows.filter((r) => group.includes(r.book_id) && score(r) > 0);
    const searched = mine(ranked).sort((a, b) => score(b) - score(a));
    const read = mine(scanned).sort((a, b) => score(b) - score(a));
    const out: T[] = [];
    const seen = new Set<string>();
    for (const row of [...searched.slice(0, searchedFirst), ...read, ...searched.slice(searchedFirst)]) {
      if (out.length >= perGroup) break;
      if (!seen.has(key(row))) out.push(row);
      seen.add(key(row));
    }
    return out.length > 0 ? [out] : [];
  });
}

/**
 * The pages to open of each group, from the model's reply (a JSON array of candidate numbers, counted from
 * 1 across all groups): at most two a group. A group it chose nothing from stays empty, so it can be searched
 * again; a reply that holds no array at all is a failure and gives every group its first candidate.
 */
export function choosePages<T>(candidates: T[][], reply: string): T[][] {
  const list = reply.match(/\[[\d\s,]*\]/)?.[0];
  if (list === undefined) return candidates.map((rows) => rows.slice(0, 1));
  const picked = [...new Set((list.match(/\d+/g) || []).map(Number))];
  let next = 1;
  return candidates.map((rows) => {
    const first = next;
    next += rows.length;
    return picked.filter((n) => n >= first && n < next).map((n) => rows[n - first]).slice(0, 2);
  });
}

/**
 * The pages of a question about several madhhabs, fairly shared: each madhhab's first page, then everyone's
 * second, and so on, at most `perMadhhab` each. Every element of `madhhabs` holds the chosen pages by book.
 */
export function shareAmongMadhhabs<T>(madhhabs: T[][][], perMadhhab: number): T[] {
  const queues = madhhabs.map((books) => firstPagesFirst(books).slice(0, perMadhhab));
  return Array.from({ length: perMadhhab }, (_, i) => queues.flatMap((q) => q.slice(i, i + 1))).flat();
}

/**
 * The page the direct reading ranks first in each book, put before the ones the small model chose there when it
 * states a ruling on the very thing asked: that model sees only excerpts and has passed over such pages.
 */
export function withBestPages<T>(chosen: T[][], candidates: T[][], score: (row: T) => number, enough: number): T[][] {
  const picked = new Set(chosen.flat());
  const missing = candidates.flatMap((rows) => {
    const best = [...rows].sort((a, b) => score(b) - score(a))[0];
    return best !== undefined && score(best) >= enough && !picked.has(best) ? [[best]] : [];
  });
  return [...missing, ...chosen];
}

/** Every group's first page before anyone's second, so a second place is what gets dropped when room runs out. */
export function firstPagesFirst<T>(groups: T[][]): T[] {
  return [...groups.flatMap((g) => g.slice(0, 1)), ...groups.flatMap((g) => g.slice(1))];
}
