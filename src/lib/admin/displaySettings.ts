// Server helper for the two global display switches kept in public.app_settings.
// Both default to ON (current behaviour) when the table or row is missing.

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { isSupabaseConfigured } from '@/lib/supabase/client';

export const SHOW_BOOK_ENGLISH_NAMES_KEY = 'show_book_english_names';
export const SHOW_CATEGORY_LOCAL_NAMES_KEY = 'show_category_local_names';

export interface DisplaySettings {
  /** English title and author under the Arabic ones on book cards. */
  showBookEnglishNames: boolean;
  /** The small local-language name (English / Malayalam) under the Arabic discipline name. */
  showCategoryLocalNames: boolean;
  tableMissing: boolean;
}

const DEFAULTS: DisplaySettings = { showBookEnglishNames: true, showCategoryLocalNames: true, tableMissing: false };

export async function getDisplaySettings(): Promise<DisplaySettings> {
  if (!isSupabaseConfigured()) return DEFAULTS;
  try {
    const supabase = createServiceRoleClient() ?? (await createServerSupabaseClient());
    const { data, error } = await supabase
      .from('app_settings')
      .select('key, value')
      .in('key', [SHOW_BOOK_ENGLISH_NAMES_KEY, SHOW_CATEGORY_LOCAL_NAMES_KEY]);
    if (error) return { ...DEFAULTS, tableMissing: true };
    const on = (key: string) => {
      const row = (data ?? []).find((r) => r.key === key);
      return row ? row.value === true || row.value === 'true' : true;
    };
    return {
      showBookEnglishNames: on(SHOW_BOOK_ENGLISH_NAMES_KEY),
      showCategoryLocalNames: on(SHOW_CATEGORY_LOCAL_NAMES_KEY),
      tableMissing: false,
    };
  } catch {
    return { ...DEFAULTS, tableMissing: true };
  }
}
