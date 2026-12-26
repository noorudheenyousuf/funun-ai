// Server-only: readers whose AI an admin has stopped (they can still read and search).
// One row in app_settings holding their ids, so it needs no table of its own.

import { createServiceRoleClient } from '@/lib/supabase/admin';

export const AI_BLOCKED_KEY = 'ai_blocked_users';

/** Null when the list cannot be read. */
export async function getAiBlocked(): Promise<string[] | null> {
  const db = createServiceRoleClient();
  if (!db) return null;
  const { data, error } = await db.from('app_settings').select('value').eq('key', AI_BLOCKED_KEY).maybeSingle();
  if (error) return null;
  return Array.isArray(data?.value) ? data.value.filter((v): v is string => typeof v === 'string') : [];
}

/** An unreadable list counts as stopped: it guards money. */
export async function isAiStopped(userId: string): Promise<boolean> {
  const ids = await getAiBlocked();
  return ids === null || ids.includes(userId);
}
