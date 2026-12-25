// Server-only: the Beta 20 group and its daily questions (migration 0027). All service role.

import { createServiceRoleClient } from '@/lib/supabase/admin';

export const BETA_SEATS = 20;
export const BETA_LIMIT_KEY = 'beta_daily_limit';
export const BETA_LIMIT_DEFAULT = 5;
/** One question makes 3 calls to the helper model, and 20 people share about 500 free calls a day. */
export const BETA_LIMIT_MAX = 8;

/** Google resets its free daily quota at midnight Pacific time, so the beta day is the Pacific date. */
export function pacificDay(at = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(at);
}

export async function isBetaMember(userId: string): Promise<boolean> {
  const db = createServiceRoleClient();
  if (!db) return false;
  const { data, error } = await db.from('beta_members').select('user_id').eq('user_id', userId).maybeSingle();
  if (error) console.error('[Beta] membership not read:', error.message);
  return Boolean(data);
}

export async function getBetaLimit(): Promise<number> {
  const db = createServiceRoleClient();
  const { data } = db ? await db.from('app_settings').select('value').eq('key', BETA_LIMIT_KEY).maybeSingle() : { data: null };
  const n = Math.trunc(Number(data?.value));
  return n >= 1 && n <= BETA_LIMIT_MAX ? n : BETA_LIMIT_DEFAULT;
}

/** Counts one question. False when today's are used up, or when the count could not be saved. */
export async function consumeBetaQuestion(userId: string, day: string): Promise<boolean> {
  const db = createServiceRoleClient();
  if (!db) return false;
  const { data, error } = await db.rpc('consume_beta_question', {
    p_user: userId,
    p_day: day,
    p_limit: await getBetaLimit(),
  });
  if (error) console.error('[Beta] question not counted:', error.message);
  return data === true;
}

export async function refundBetaQuestion(userId: string, day: string): Promise<void> {
  const { error } = (await createServiceRoleClient()?.rpc('refund_beta_question', { p_user: userId, p_day: day })) ?? {};
  if (error) console.error('[Beta] question not given back:', error.message);
}
