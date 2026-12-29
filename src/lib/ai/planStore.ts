// Server-only: who has a paid plan, what is left of it, and the admin's Free / Paid switch.
// Anything that cannot be read counts as "no plan", so a fault never spends money.

import { createServiceRoleClient } from '@/lib/supabase/admin';
import { isPlanId, planExpired, planTokens, questionTokens, usedThisPeriod, type PlanId, type PlanTokens, type QuestionTokens } from './plans';
import { priceBook, type PriceBook } from './pricing';
import { anthropicKey, paidGeminiKey, type AiTier } from './tier';

export const PLAN_TOKENS_KEY = 'ai_plan_tokens_v2';
export const ADMIN_PAID_KEY = 'admin_ai_paid';
export const QUESTION_TOKENS_KEY = 'ai_question_tokens';
export const AI_PRICES_KEY = 'ai_prices';

export interface UserPlan {
  plan: PlanId;
  total: number;
  left: number;
}

async function setting(key: string): Promise<unknown> {
  const db = createServiceRoleClient();
  if (!db) return null;
  const { data } = await db.from('app_settings').select('value').eq('key', key).maybeSingle();
  return data?.value ?? null;
}

export async function getPlanTokens(): Promise<PlanTokens> {
  return planTokens(await setting(PLAN_TOKENS_KEY));
}

export async function getQuestionTokens(): Promise<QuestionTokens> {
  return questionTokens(await setting(QUESTION_TOKENS_KEY));
}

export async function getPriceBook(): Promise<PriceBook> {
  return priceBook(await setting(AI_PRICES_KEY));
}

export async function getAdminPaidMode(): Promise<boolean> {
  return (await setting(ADMIN_PAID_KEY)) === true;
}

export async function getUserPlan(userId: string): Promise<UserPlan | null> {
  const db = createServiceRoleClient();
  if (!db) return null;
  const { data, error } = await db
    .from('user_plans')
    .select('plan, source, period_start, used_tokens')
    .eq('user_id', userId)
    .maybeSingle();
  if (error || !data || !isPlanId(data.plan) || planExpired(data.source, data.period_start)) return null;
  const total = (await getPlanTokens())[data.plan];
  return { plan: data.plan, total, left: Math.max(0, total - usedThisPeriod(data.period_start, Number(data.used_tokens))) };
}

/** Takes tokens from a balance. Returns what is left, or null when it could not be taken. */
export async function spendTokens(userId: string, tokens: number, total: number): Promise<number | null> {
  const db = createServiceRoleClient();
  if (!db) return null;
  const { data, error } = await db.rpc('spend_ai_tokens', { p_user: userId, p_tokens: tokens, p_limit: total });
  if (error) console.error('[AI plan] tokens not taken:', error.message);
  return error || data === null ? null : Number(data);
}

export async function refundTokens(userId: string, tokens: number): Promise<void> {
  const { error } = (await createServiceRoleClient()?.rpc('refund_ai_tokens', { p_user: userId, p_tokens: tokens })) ?? {
    error: null,
  };
  if (error) console.error('[AI plan] tokens not given back:', error.message);
}

export interface AiAccess {
  /** free = the free keys; pro = a paid plan; admin = the admin's Paid mode */
  mode: 'free' | 'pro' | 'admin';
  plan: UserPlan | null;
}

/** Which way this person's question goes. Without the billed key everyone is on the free path. */
export async function getAiAccess(user: { id: string; isAdmin: boolean }): Promise<AiAccess> {
  if (!paidGeminiKey()) return { mode: 'free', plan: null };
  if (user.isAdmin) return { mode: (await getAdminPaidMode()) ? 'admin' : 'free', plan: null };
  const plan = await getUserPlan(user.id);
  return { mode: plan ? 'pro' : 'free', plan };
}

/** A paid question runs on the billed keys; the standard one is written by Claude when its key is set. */
export function tierFor(access: AiAccess, deep: boolean): AiTier {
  const paid = access.mode !== 'free';
  const claude = paid && !deep && Boolean(anthropicKey());
  return { paid, claude, strict: claude || (paid && deep) };
}
