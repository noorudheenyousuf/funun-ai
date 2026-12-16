// ============================================================================
// FUNUN AI — Server Helper for Global Display Settings
// Reads `public.app_settings` safely with fallback defaults.
// ============================================================================

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { isSupabaseConfigured } from '@/lib/supabase/client';

export const SHOW_BOOK_ENGLISH_NAMES_KEY = 'show_book_english_names';

export async function getShowBookEnglishNames(): Promise<{
  enabled: boolean;
  tableMissing: boolean;
}> {
  if (!isSupabaseConfigured()) {
    return { enabled: true, tableMissing: false };
  }

  try {
    const supabase = createServiceRoleClient() ?? (await createServerSupabaseClient());
    const { data, error } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', SHOW_BOOK_ENGLISH_NAMES_KEY)
      .maybeSingle();

    if (error) {
      return { enabled: true, tableMissing: true };
    }

    if (!data) {
      return { enabled: true, tableMissing: false };
    }

    return {
      enabled: data.value === true || data.value === 'true',
      tableMissing: false,
    };
  } catch {
    return { enabled: true, tableMissing: true };
  }
}
