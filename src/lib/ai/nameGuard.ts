import { normalizeWithIndex } from '@/lib/arabic/quoteMatch';

/**
 * Commentators (Hashiyah authors) the model sometimes names from memory. If one is named in an answer
 * but appears nowhere in the retrieved sources, the answer gets a visible warning.
 */
const COMMENTATOR_NAMES = [
  'البرلسي',
  'الشبراملسي',
  'الشرواني',
  'العبادي',
  'ابن قاسم',
  'القليوبي',
  'عميرة',
  'البجيرمي',
  'الرشيدي',
  'الزيادي',
  'الشوبري',
  'الكردي',
  'الباجوري',
  'الحلبي',
  'ابن عابدين',
];

const norm = (s: string) => normalizeWithIndex(s).norm;
// Without the leading "ال" so that "للبرلسي" / "والبرلسي" are caught too.
const stem = (n: string) => n.replace(/^ال/, '');

/** Names of commentators written in the answer that the sources do not contain. */
export function findUnsupportedNames(answer: string, sourceTexts: string[]): string[] {
  const a = norm(answer);
  const src = norm(sourceTexts.join(' \n '));
  const out: string[] = [];
  for (const name of COMMENTATOR_NAMES) {
    const s = stem(norm(name));
    if (s.length < 3) continue;
    if (a.includes(s) && !src.includes(s)) out.push(name);
  }
  return out;
}

export function unsupportedNamesNote(names: string[]): string {
  if (names.length === 0) return '';
  return `\n\n⚠ تنبيه: ذُكر في الجواب اسم (${names.join('، ')}) ولم يرد في المصادر المسترجعة، فتحقّق منه قبل الاعتماد عليه. / ഉത്തരത്തിൽ പറഞ്ഞ പേര് (${names.join('، ')}) ലഭിച്ച ഉറവിടങ്ങളിൽ ഇല്ല; ഉറപ്പാക്കിയ ശേഷം മാത്രം ആശ്രയിക്കുക.`;
}
