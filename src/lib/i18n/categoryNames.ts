import type { Locale } from './locale';

/**
 * Malayalam help names for the 40 Shamela disciplines (slugs from workers/importer/category_map.py).
 * The Arabic name is always the main one; these are only the small line under it.
 */
const CATEGORY_NAMES_ML: Record<string, string> = {
  aqeedah: 'അഖീദ',
  'firaq-rudud': 'ഫിർഖകൾ, ഖണ്ഡനങ്ങൾ',
  tafsir: 'തഫ്സീർ',
  'quran-sciences': 'ഉലൂമുൽ ഖുർആൻ',
  'tajweed-qiraat': 'തജ്‌വീദ്, ഖിറാഅത്ത്',
  'sunnah-books': 'ഹദീസ് കിതാബുകൾ',
  'hadith-sharh': 'ഹദീസ് ശർഹുകൾ',
  'takhrij-atraf': 'തഖ്‌രീജ്, അത്വ്‌റാഫ്',
  'ilal-hadith': 'ഇലലുൽ ഹദീസ്',
  hadith: 'ഉലൂമുൽ ഹദീസ്',
  'usul-al-fiqh': 'ഉസ്വൂലുൽ ഫിഖ്ഹ്',
  'fiqh-qawaid': 'ഫിഖ്ഹ് ഖാഇദകൾ',
  mantiq: 'മൻത്വിഖ്',
  'hanafi-fiqh': 'ഹനഫീ ഫിഖ്ഹ്',
  'maliki-fiqh': 'മാലികീ ഫിഖ്ഹ്',
  'shafii-fiqh': 'ശാഫിഈ ഫിഖ്ഹ്',
  'hanbali-fiqh': 'ഹമ്പലീ ഫിഖ്ഹ്',
  fiqh: 'പൊതു ഫിഖ്ഹ്',
  'fiqh-masail': 'ഫിഖ്ഹ് മസ്അലകൾ',
  'siyasa-qada': 'ഭരണം, ഖളാഅ്',
  'faraid-wasaya': 'അനന്തരാവകാശം, വസ്വിയ്യത്ത്',
  fatawa: 'ഫത്‌വകൾ',
  tasawwuf: 'തസ്വവ്വുഫ്, ദിക്റുകൾ',
  sirah: 'നബിചരിത്രം',
  'islamic-history': 'ചരിത്രം',
  'tarajim-tabaqat': 'പണ്ഡിത ചരിത്രങ്ങൾ',
  ansab: 'വംശാവലി',
  'buldan-rihlat': 'നാടുകൾ, യാത്രകൾ',
  lughah: 'അറബി ഭാഷ',
  'gharib-maajim': 'നിഘണ്ടുക്കൾ',
  'arabic-grammar': 'നഹ്‌വ്, സ്വർഫ്',
  'arabic-literature': 'അറബി സാഹിത്യം',
  'arud-qawafi': 'അറബി വൃത്തശാസ്ത്രം',
  'shir-dawawin': 'അറബി കവിതകൾ',
  balagha: 'ബലാഗ',
  jawami: 'സമാഹാരങ്ങൾ',
  'fahares-adilla': 'സൂചികകൾ',
  tibb: 'വൈദ്യശാസ്ത്രം',
  'kutub-amma': 'പൊതു കിതാബുകൾ',
  'other-sciences': 'മറ്റു വിജ്ഞാനങ്ങൾ',
  'needs-review': 'തരം തിരിക്കാനുള്ളവ',
};

interface CategoryNameSource {
  slug: string;
  name_en?: string | null;
}

/** The small second line under the Arabic discipline name; null when the app is in Arabic. */
export function categoryHelpName(cat: CategoryNameSource, locale: Locale): string | null {
  if (locale === 'ar') return null;
  return (locale === 'ml' && CATEGORY_NAMES_ML[cat.slug]) || cat.name_en || null;
}

/** For searching: a discipline can be found by its Malayalam name in any interface language. */
export function categoryMatches(
  cat: CategoryNameSource & { name_ar: string },
  lowerQuery: string
): boolean {
  return [cat.name_ar, cat.name_en, CATEGORY_NAMES_ML[cat.slug]].some((n) =>
    (n || '').toLowerCase().includes(lowerQuery)
  );
}

const MADHHAB_AR: Record<string, string> = {
  shafii: 'الشافعي',
  hanafi: 'الحنفي',
  maliki: 'المالكي',
  hanbali: 'الحنبلي',
  general: 'عام',
};

/** Madhhab values are stored in English; they are shown in Arabic in every language. */
export function madhhabNameAr(value: string | null | undefined): string {
  if (!value) return '';
  return MADHHAB_AR[value.toLowerCase().replace(/[^a-z]/g, '')] || value;
}
