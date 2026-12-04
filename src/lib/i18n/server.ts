import { cookies } from 'next/headers';
import { getDictionary, type Locale, type Dictionary } from './dictionaries';

export const LOCALE_COOKIE_NAME = 'funun_locale';

export async function getServerLocale(): Promise<Locale> {
  try {
    const cookieStore = await cookies();
    const raw = cookieStore.get(LOCALE_COOKIE_NAME)?.value;
    if (raw === 'ar' || raw === 'en') {
      return raw;
    }
  } catch {
    // Fallback during static generation or edge contexts
  }
  return 'en';
}

export async function getServerI18n(): Promise<{
  locale: Locale;
  dir: 'ltr' | 'rtl';
  dict: Dictionary;
}> {
  const locale = await getServerLocale();
  return {
    locale,
    dir: locale === 'ar' ? 'rtl' : 'ltr',
    dict: getDictionary(locale),
  };
}
