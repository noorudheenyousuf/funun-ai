// Server-only: what AI Search questions cost and what readers paid, for the admin AI cost page.

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { getAiPause, type AiPause } from '@/lib/ai/pause';
import { getDeepGeminiModel, getPrimaryGeminiModel, getUtilityGeminiModel } from '@/lib/ai/providers';
import { getPlanTokens, getPriceBook, getQuestionTokens } from '@/lib/ai/planStore';
import type { PlanTokens, QuestionTokens } from '@/lib/ai/plans';
import { anthropicKey } from '@/lib/ai/tier';
import { getClaudeModel } from '@/lib/ai/claude';
import {
  costInr,
  getModelPrice,
  getRate,
  listedModels,
  nextPrice,
  PRICES_CHECKED_ON,
  type ModelPrice,
  type PriceBook,
  type UsageByModel,
} from '@/lib/ai/pricing';

export interface CostRow {
  id: string;
  at: string;
  /** null when the account was deleted */
  user: string | null;
  admin: boolean;
  /** Asked on the billed keys, so this money is really spent */
  paid: boolean;
  /** Answered by the dearer deep model */
  deep: boolean;
  /** Rupees at paid prices; real money only when `paid` */
  cost: number;
}

/** A real (not test) plan payment */
export interface Payment {
  id: string;
  user: string | null;
  rupees: number;
  at: string;
}

export interface AiCost {
  /** One entry per question since the start of last month (at least), newest first */
  rows: CostRow[];
  payments: Payment[];
  /** Names of the people in `rows` and `payments`, by id */
  people: Record<string, string>;
  pause: AiPause;
  /** Models that were used but have no price, so they are missing from the totals */
  unpriced: string[];
  checkedOn: string;
  settings: PriceSettings;
  state: 'ok' | 'failed' | 'no-table';
}

export interface PriceSettings {
  /** Today's price per model, and an already listed later one */
  models: { model: string; price: ModelPrice; next: ModelPrice | null }[];
  rate: number;
  tokens: QuestionTokens;
  plans: PlanTokens;
  /** Which model writes a standard paid answer, a deep one, and picks pages */
  answer: { standard: string; deep: string; utility: string };
}

function priceSettings(book: PriceBook, tokens: QuestionTokens, plans: PlanTokens): PriceSettings {
  const now = new Date();
  const answer = {
    standard: anthropicKey() ? getClaudeModel() : getPrimaryGeminiModel(),
    deep: getDeepGeminiModel(true),
    utility: getUtilityGeminiModel(),
  };
  const models = [...new Set([...Object.values(answer), ...listedModels(), ...Object.keys(book.prices)])].flatMap((model) => {
    const price = getModelPrice(model, now, book);
    // Groq is only used on the free path
    return price && !model.startsWith('openai/') ? [{ model, price, next: nextPrice(model, now, book) }] : [];
  });
  return { models, rate: getRate(now, book), tokens, plans, answer };
}

const PAGE = 1000;
const MAX_PAGES = 20;
/** Covers this month and the whole of the one before */
const DAYS_BACK = 63;

/** With `after`, only questions saved later than that moment (the live page asks for those). */
export async function getAiCost(configured: boolean, after?: string): Promise<AiCost> {
  const pausePromise: Promise<AiPause> = configured ? getAiPause() : Promise.resolve({ paused: null, since: null });
  const people: Record<string, string> = {};
  const rows: CostRow[] = [];
  const payments: Payment[] = [];
  const unpriced = new Set<string>();
  let state: AiCost['state'] = 'ok';
  const [book, tokens, plans] = await Promise.all([getPriceBook(), getQuestionTokens(), getPlanTokens()]);

  if (configured) {
    const supabase = await createServerSupabaseClient();
    const since = new Date(Date.now() - DAYS_BACK * 86_400_000).toISOString();
    const deepModels = [getDeepGeminiModel(false), getDeepGeminiModel(true)];
    // Supabase returns at most 1000 rows per request
    for (let page = 0; page < MAX_PAGES; page++) {
      let query = supabase.from('ai_usage').select('*').gte('created_at', since);
      if (after) query = query.gt('created_at', after);
      const { data, error } = await query
        .order('created_at', { ascending: false })
        .order('id')
        .range(page * PAGE, (page + 1) * PAGE - 1);
      if (error) {
        // 42P01 / PGRST205: migration 0026 has not been run yet
        state = error.code === '42P01' || error.code === 'PGRST205' ? 'no-table' : 'failed';
        break;
      }
      for (const r of data || []) {
        const at = new Date(r.created_at);
        const usage = (r.usage || {}) as UsageByModel;
        let cost = 0;
        for (const [model, used] of Object.entries(usage)) {
          const inr = costInr(model, used, at, book);
          if (inr === null) unpriced.add(model);
          else cost += inr;
        }
        rows.push({
          id: r.id,
          user: r.user_id,
          at: r.created_at,
          admin: Boolean(r.is_admin),
          paid: Boolean(r.paid),
          deep: deepModels.some((m) => m in usage),
          cost,
        });
      }
      if ((data || []).length < PAGE) break;
    }

    // Payments are readable only with the service role; both callers have checked for an admin
    const paid = await createServiceRoleClient()
      ?.from('razorpay_payments')
      .select('payment_id, user_id, amount_inr, created_at')
      .eq('test', false)
      .gte('created_at', since);
    if (!paid || paid.error) state = state === 'ok' ? 'failed' : state;
    for (const p of paid?.data || []) payments.push({ id: p.payment_id, user: p.user_id, rupees: Number(p.amount_inr), at: p.created_at });

    const ids = [...new Set([...rows, ...payments].flatMap((r) => (r.user ? [r.user] : [])))];
    if (ids.length > 0) {
      const { data } = await supabase.from('profiles').select('id, full_name, user_code').in('id', ids);
      for (const p of data || []) people[p.id] = [p.full_name || 'Reader', p.user_code].filter(Boolean).join(' · ');
    }
  }

  return {
    rows,
    payments,
    people,
    pause: await pausePromise,
    unpriced: [...unpriced],
    checkedOn: [PRICES_CHECKED_ON, ...book.rates.map((r) => r.from), ...Object.values(book.prices).flatMap((l) => l.map((p) => p.from!))].sort().pop()!,
    settings: priceSettings(book, tokens, plans),
    state,
  };
}
