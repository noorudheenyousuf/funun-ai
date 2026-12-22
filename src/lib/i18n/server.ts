import { cookies } from 'next/headers';
import { getDictionary, type Dictionary } from './dictionaries';
import { isLocale, localeDir, type Locale } from './locale';

export const LOCALE_COOKIE_NAME = 'funun_locale';

export async function getServerLocale(): Promise<Locale> {
  try {
    const cookieStore = await cookies();
    const raw = cookieStore.get(LOCALE_COOKIE_NAME)?.value;
    if (isLocale(raw)) {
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
    dir: localeDir(locale),
    dict: getDictionary(locale),
  };
}
