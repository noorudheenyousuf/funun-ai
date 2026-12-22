/**
 * The library uses the 40 Maktaba Shamela categories one-to-one (migration 0022). The AI planner and the
 * keyword scoping still think in broad sciences ("fiqh", "hadith", ...), so each science maps to the
 * Shamela category slugs that belong to it.
 */
export const DISCIPLINE_CATEGORY_SLUGS: Record<string, string[]> = {
  fiqh: [
    'fiqh',
    'hanafi-fiqh',
    'maliki-fiqh',
    'shafii-fiqh',
    'hanbali-fiqh',
    'fiqh-masail',
    'siyasa-qada',
    'faraid-wasaya',
    'fatawa',
    'fiqh-qawaid',
  ],
  'usul-al-fiqh': ['usul-al-fiqh', 'fiqh-qawaid'],
  hadith: ['hadith', 'sunnah-books', 'hadith-sharh', 'takhrij-atraf', 'ilal-hadith'],
  tafsir: ['tafsir', 'quran-sciences', 'tajweed-qiraat'],
  aqeedah: ['aqeedah', 'firaq-rudud'],
  'arabic-grammar': ['arabic-grammar', 'lughah', 'gharib-maajim'],
  'arabic-literature': ['arabic-literature', 'arud-qawafi', 'shir-dawawin', 'balagha'],
  tasawwuf: ['tasawwuf'],
  'islamic-history': ['islamic-history', 'sirah', 'tarajim-tabaqat', 'ansab', 'buldan-rihlat'],
};

export function categorySlugsForDiscipline(discipline: string): string[] {
  return DISCIPLINE_CATEGORY_SLUGS[discipline] ?? [discipline];
}
