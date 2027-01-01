// Server helper for the global display settings kept in public.app_settings.
// The switches default to ON and the card font to classic when the table or row is missing.

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { parseDisciplineColours, type DisciplineColours } from '@/lib/library/disciplineColours';

export const SHOW_BOOK_ENGLISH_NAMES_KEY = 'show_book_english_names';
export const SHOW_CATEGORY_LOCAL_NAMES_KEY = 'show_category_local_names';

export const CARD_FONT_KEY = 'card_font';
export const CATEGORY_FONT_KEY = 'category_font';
/** Off by default: only admins and test accounts see the Pro and Notebook entries. */
export const SHOW_PRO_AND_NOTEBOOK_KEY = 'show_pro_and_notebook';

/** Stops new plan purchases; plans already bought run to their end. */
export const PRO_SALES_PAUSED_KEY = 'pro_sales_paused';

/** Cover colours by category slug, chosen on the Disciplines page. */
export const DISCIPLINE_COLOURS_KEY = 'discipline_colours';

/** classic = Amiri (printed look), modern = IBM Plex Sans Arabic. */
export type CardFont = 'classic' | 'modern' | 'ruqaa';

function toFont(value: unknown, fallback: CardFont): CardFont {
  return value === 'classic' || value === 'modern' || value === 'ruqaa' ? value : fallback;
}

export interface DisplaySettings {
  /** English title and author under the Arabic ones on book cards. */
  showBookEnglishNames: boolean;
  /** The small local-language name (English / Malayalam) under the Arabic discipline name. */
  showCategoryLocalNames: boolean;
  /** Typeface of the Arabic text on book cards. */
  cardFont: CardFont;
  /** Typeface of the Arabic discipline names. */
  categoryFont: CardFont;
  showProAndNotebook: boolean;
  proSalesPaused: boolean;
  disciplineColours: DisciplineColours;
  tableMissing: boolean;
}

const DEFAULTS: DisplaySettings = {
  showBookEnglishNames: true,
  showCategoryLocalNames: true,
  cardFont: 'classic',
  categoryFont: 'modern',
  showProAndNotebook: false,
  proSalesPaused: false,
  disciplineColours: {},
  tableMissing: false,
};

export async function getDisplaySettings(): Promise<DisplaySettings> {
  if (!isSupabaseConfigured()) return DEFAULTS;
  try {
    const supabase = createServiceRoleClient() ?? (await createServerSupabaseClient());
    const { data, error } = await supabase
      .from('app_settings')
      .select('key, value')
      .in('key', [CATEGORY_FONT_KEY, SHOW_BOOK_ENGLISH_NAMES_KEY, SHOW_CATEGORY_LOCAL_NAMES_KEY, CARD_FONT_KEY, SHOW_PRO_AND_NOTEBOOK_KEY, PRO_SALES_PAUSED_KEY, DISCIPLINE_COLOURS_KEY]);
    if (error) return { ...DEFAULTS, tableMissing: true };
    const on = (key: string) => {
      const row = (data ?? []).find((r) => r.key === key);
      return row ? row.value === true || row.value === 'true' : true;
    };
    return {
      showBookEnglishNames: on(SHOW_BOOK_ENGLISH_NAMES_KEY),
      showCategoryLocalNames: on(SHOW_CATEGORY_LOCAL_NAMES_KEY),
      cardFont: toFont((data ?? []).find((r) => r.key === CARD_FONT_KEY)?.value, 'classic'),
      categoryFont: toFont((data ?? []).find((r) => r.key === CATEGORY_FONT_KEY)?.value, 'modern'),
      showProAndNotebook: (data ?? []).find((r) => r.key === SHOW_PRO_AND_NOTEBOOK_KEY)?.value === true,
      proSalesPaused: (data ?? []).find((r) => r.key === PRO_SALES_PAUSED_KEY)?.value === true,
      disciplineColours: parseDisciplineColours((data ?? []).find((r) => r.key === DISCIPLINE_COLOURS_KEY)?.value),
      tableMissing: false,
    };
  } catch {
    return { ...DEFAULTS, tableMissing: true };
  }
}
