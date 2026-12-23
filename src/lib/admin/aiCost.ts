// Server-only: what AI Search questions cost, for the admin AI cost page.

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { costInr, getModelPrice, PRICES_CHECKED_ON, USD_TO_INR, type ModelPrice, type UsageByModel } from '@/lib/ai/pricing';

export interface CostRow {
  at: string;
  admin: boolean;
  /** Rupees per model */
  cost: Record<string, number>;
}

export interface AiCost {
  /** One entry per question of the last 31 days, newest first */
  rows: CostRow[];
  prices: { model: string; price: ModelPrice }[];
  /** Models that were used but have no price, so they are missing from the totals */
  unpriced: string[];
  usdToInr: number;
  checkedOn: string;
  state: 'ok' | 'failed' | 'no-table';
}

const PAGE = 1000;
const MAX_PAGES = 20;

export async function getAiCost(configured: boolean): Promise<AiCost> {
  const rows: CostRow[] = [];
  const used = new Set<string>();
  const unpriced = new Set<string>();
  let state: AiCost['state'] = 'ok';

  if (configured) {
    const supabase = await createServerSupabaseClient();
    const since = new Date(Date.now() - 31 * 86_400_000).toISOString();
    // Supabase returns at most 1000 rows per request
    for (let page = 0; page < MAX_PAGES; page++) {
      const { data, error } = await supabase
        .from('ai_usage')
        .select('created_at, is_admin, usage')
        .gte('created_at', since)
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
        const cost: Record<string, number> = {};
        for (const [model, tokens] of Object.entries((r.usage || {}) as UsageByModel)) {
          const inr = costInr(model, tokens, at);
          if (inr === null) unpriced.add(model);
          else {
            cost[model] = inr;
            used.add(model);
          }
        }
        rows.push({ at: r.created_at, admin: Boolean(r.is_admin), cost });
      }
      if ((data || []).length < PAGE) break;
    }
  }

  const now = new Date();
  return {
    rows,
    prices: [...used].sort().map((model) => ({ model, price: getModelPrice(model, now)! })),
    unpriced: [...unpriced],
    usdToInr: USD_TO_INR,
    checkedOn: PRICES_CHECKED_ON,
    state,
  };
}
