/** Interface languages. Book titles, author names and discipline names always stay in Arabic. */
export type Locale = 'en' | 'ml' | 'ar';

export const LOCALE_OPTIONS: ReadonlyArray<{ id: Locale; label: string }> = [
  { id: 'en', label: 'English' },
  { id: 'ml', label: 'മലയാളം' },
  { id: 'ar', label: 'العربية' },
];

export function isLocale(value: unknown): value is Locale {
  return value === 'en' || value === 'ml' || value === 'ar';
}

export function localeDir(locale: Locale): 'ltr' | 'rtl' {
  return locale === 'ar' ? 'rtl' : 'ltr';
}

/** Inline text in the reader's language. All three are required, so none can be forgotten. */
export function pick<T>(locale: Locale, en: T, ml: T, ar: T): T {
  return locale === 'ar' ? ar : locale === 'ml' ? ml : en;
}

const DATE_TAGS: Record<Locale, string> = { en: 'en-GB', ml: 'ml-IN', ar: 'ar-u-nu-latn-ca-gregory' };

export function formatDate(value: string | number, locale: Locale): string {
  return new Date(value).toLocaleDateString(DATE_TAGS[locale], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDayMonth(value: string | number, locale: Locale): string {
  return new Date(value).toLocaleDateString(DATE_TAGS[locale], { day: 'numeric', month: 'short' });
}

/** Arabic counted noun: 1 and 2 have their own forms, 3-10 take the plural, 11-99 the singular accusative. */
function arabicCount(n: number, one: string, two: string, few: string, many: string, other: string) {
  if (n === 1) return one;
  if (n === 2) return two;
  const mod = n % 100;
  const noun = mod >= 3 && mod <= 10 ? few : mod >= 11 ? many : other;
  return `${n.toLocaleString('en')} ${noun}`;
}

export function countBooks(n: number, locale: Locale): string {
  const num = n.toLocaleString('en');
  return pick(
    locale,
    `${num} ${n === 1 ? 'book' : 'books'}`,
    `${num} കിതാബ്`,
    arabicCount(n, 'كتاب واحد', 'كتابان', 'كتب', 'كتابًا', 'كتاب')
  );
}

export function countVolumes(n: number, locale: Locale): string {
  return pick(
    locale,
    `${n} ${n === 1 ? 'vol' : 'vols'}`,
    `${n} വാല്യം`,
    arabicCount(n, 'مجلد واحد', 'مجلدان', 'مجلدات', 'مجلدًا', 'مجلد')
  );
}

export function countDisciplines(n: number, locale: Locale): string {
  return pick(
    locale,
    `${n} ${n === 1 ? 'discipline' : 'disciplines'}`,
    `${n} ഫന്ന്`,
    arabicCount(n, 'فن واحد', 'فنّان', 'فنون', 'فنًّا', 'فن')
  );
}

/** "5 minutes ago" in a short form. */
export function formatRelativeTime(timestamp: number | undefined, locale: Locale): string {
  if (!timestamp) return pick(locale, 'Recently', 'ഈയിടെ', 'مؤخرًا');
  const mins = Math.floor(Math.max(0, Date.now() - timestamp) / 60_000);
  if (mins < 1) return pick(locale, 'Just now', 'ഇപ്പോൾ', 'الآن');
  if (mins < 60) return pick(locale, `${mins}m ago`, `${mins} മിനിറ്റ് മുമ്പ്`, `قبل ${mins} د`);
  const hours = Math.floor(mins / 60);
  if (hours < 24) return pick(locale, `${hours}h ago`, `${hours} മണിക്കൂർ മുമ്പ്`, `قبل ${hours} س`);
  const days = Math.floor(hours / 24);
  if (days < 7) return pick(locale, `${days}d ago`, `${days} ദിവസം മുമ്പ്`, `قبل ${days} ي`);
  return formatDate(timestamp, locale);
}

export const LANGUAGE_NAMES = { en: 'English', ml: 'മലയാളം', ar: 'عربي' } as const;

/** '' = no particular madhhab. Values are those of `reading_preferences.madhhab`. */
export const madhhabChoices = (locale: Locale): [string, string][] => [
  ['shafii', pick(locale, 'Shafi‘i', 'ശാഫിഈ', 'الشافعي')],
  ['hanafi', pick(locale, 'Hanafi', 'ഹനഫി', 'الحنفي')],
  ['maliki', pick(locale, 'Maliki', 'മാലികി', 'المالكي')],
  ['hanbali', pick(locale, 'Hanbali', 'ഹമ്പലി', 'الحنبلي')],
  ['', pick(locale, 'No particular madhhab', 'പ്രത്യേക മദ്ഹബ് ഇല്ല', 'بلا مذهب معيّن')],
];
