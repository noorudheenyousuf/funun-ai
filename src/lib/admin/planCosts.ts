// Server-only: per paid reader, what the plan cost them and what their questions cost us this period.

import { createServiceRoleClient } from '@/lib/supabase/admin';
import { costInr, type UsageByModel } from '@/lib/ai/pricing';
import { PERIOD_DAYS, PLANS, isPlanId, planExpired, usedThisPeriod } from '@/lib/ai/plans';
import { getPlanTokens, getPriceBook, getQuestionTokens } from '@/lib/ai/planStore';

export interface PlanCost {
  plan: 'p99' | 'p500';
  /** Real money from this person for this plan; 0 for a plan the admin gave and for test payments */
  received: number;
  /** Rupees spent on the billed keys for their questions this period (an estimate) */
  spent: number;
  /** Share of the token balance used, 0 to 1 */
  used: number;
  /** Not enough left for another question */
  out: boolean;
}

const PERIOD_MS = PERIOD_DAYS * 86_400_000;
const PAGE = 1000;

/** Null when it cannot be read. */
export async function getPlanCosts(): Promise<Record<string, PlanCost> | null> {
  const db = createServiceRoleClient();
  if (!db) return null;
  const [plans, amounts, payments, question, book] = await Promise.all([
    db.from('user_plans').select('user_id, plan, source, period_start, used_tokens'),
    getPlanTokens(),
    db.from('razorpay_payments').select('user_id, plan, amount_inr, created_at').eq('test', false).order('created_at', { ascending: false }),
    getQuestionTokens(),
    getPriceBook(),
  ]);
  if (plans.error || payments.error) return null;

  const out: Record<string, PlanCost> = {};
  const since: Record<string, number> = {};
  const now = Date.now();
  for (const row of plans.data || []) {
    if (!isPlanId(row.plan) || planExpired(row.source, row.period_start, now)) continue;
    const total = amounts[row.plan];
    const used = usedThisPeriod(row.period_start, Number(row.used_tokens), now);
    const paid = row.source === 'payment' ? (payments.data || []).find((p) => p.user_id === row.user_id && p.plan === row.plan) : null;
    const start = Date.parse(row.period_start);
    since[row.user_id] = start + Math.floor((now - start) / PERIOD_MS) * PERIOD_MS;
    out[row.user_id] = {
      plan: PLANS.find((p) => p.id === row.plan)!.id,
      received: paid?.amount_inr ?? 0,
      spent: 0,
      used: Math.min(1, used / total),
      out: total - used < question.standard,
    };
  }

  const ids = Object.keys(out);
  if (ids.length === 0) return out;
  const oldest = new Date(Math.min(...Object.values(since))).toISOString();
  for (let page = 0; page < 20; page++) {
    const { data, error } = await db
      .from('ai_usage')
      .select('user_id, usage, created_at')
      .eq('paid', true)
      .in('user_id', ids)
      .gte('created_at', oldest)
      .order('created_at', { ascending: false })
      .order('id')
      .range(page * PAGE, (page + 1) * PAGE - 1);
    if (error) return null;
    for (const row of data || []) {
      const at = new Date(row.created_at);
      if (at.getTime() < since[row.user_id]) continue;
      for (const [model, tokens] of Object.entries((row.usage || {}) as UsageByModel)) {
        out[row.user_id].spent += costInr(model, tokens, at, book) ?? 0;
      }
    }
    if ((data || []).length < PAGE) break;
  }
  return out;
}
