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
  if (/എത്ര|എന്തെല്ലാം|ഏതെല്ലാം|ഏതൊക്കെ|എന്തൊക്കെ|كم |عدد|ما هي|ما فروض|فروض|فرائض|أركان|اركان|شروط|نواقض|مبطلات|سنن|how many|what are|list/.test(q))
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

/**
 * One page per group of books: the one naming most of the asked words (the better ranked on a tie).
 * A group with no page naming any of them is left out. `extra` adds pages of other books that name them.
 */
export function chooseFocusRows<T extends { book_id: string }>(
  ranked: T[],
  groups: string[][],
  score: (row: T) => number,
  extra: number
): T[] {
  const chosen: T[] = [];
  for (const group of groups) {
    let best: T | null = null;
    for (const row of ranked) {
      if (group.includes(row.book_id) && score(row) > (best ? score(best) : 0)) best = row;
    }
    if (best) chosen.push(best);
  }
  const listed = new Set(groups.flat());
  for (const row of ranked) {
    if (extra <= 0) break;
    if (listed.has(row.book_id) || score(row) === 0 || chosen.some((c) => c.book_id === row.book_id)) continue;
    chosen.push(row);
    extra -= 1;
  }
  return chosen;
}
