import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { writeAdminAudit } from '@/lib/admin/audit';
import { AI_PRICES_KEY, QUESTION_TOKENS_KEY, getPriceBook, getQuestionTokens } from '@/lib/ai/planStore';
import { getModelPrice, getRate, isDay, isPrice, isRate } from '@/lib/ai/pricing';
import { isQuestionTokens } from '@/lib/ai/plans';

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * POST { from, rate, prices: { model: { input, cached, output } }, standard, deep }
 * Only what differs from today's values is saved, counting from the day `from`, so older questions keep their cost.
 */
export async function POST(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) return fail('Supabase is not configured.', 503);
  if (!ctx.user || !ctx.isAdmin) return fail('Administrator access required.', 403);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const db = createServiceRoleClient();
  if (!body || !db) return fail(body ? 'SUPABASE_SERVICE_ROLE_KEY is missing.' : 'Invalid JSON request body.', body ? 503 : 400);

  const { from, rate, standard, deep } = body;
  const prices = (body.prices && typeof body.prices === 'object' ? body.prices : {}) as Record<string, Record<string, unknown>>;
  if (!isDay(from) || from < '2026-01-01' || !isRate(rate) || !isQuestionTokens(standard) || !isQuestionTokens(deep)) {
    return fail('Check the date, the dollar rate (50 to 200) and the tokens (10,000 to 20,00,000).', 400);
  }

  const book = await getPriceBook();
  const at = new Date(`${from}T00:00:00Z`);
  const changed: Record<string, unknown> = {};
  for (const [model, p] of Object.entries(prices)) {
    if (!/^[\w./-]{1,60}$/.test(model) || !isPrice(p?.input) || !isPrice(p?.cached) || !isPrice(p?.output)) {
      return fail('Each price is a number of dollars from 0 to 1000.', 400);
    }
    const now = getModelPrice(model, at, book);
    if (now && now.input === p.input && now.cached === p.cached && now.output === p.output) continue;
    const price = { from, input: p.input, cached: p.cached, output: p.output };
    book.prices[model] = [...(book.prices[model] || []).filter((x) => x.from !== from), price];
    changed[model] = price;
  }
  if (getRate(at, book) !== rate) {
    book.rates = [...book.rates.filter((r) => r.from !== from), { from, rate }];
    changed.rate = rate;
  }
  const before = await getQuestionTokens();
  if (before.standard !== standard || before.deep !== deep) changed.tokens = { standard, deep };

  const save = (key: string, value: unknown) =>
    db.from('app_settings').upsert({ key, value, updated_by: ctx.user!.id, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  for (const [key, value] of [
    [AI_PRICES_KEY, book],
    [QUESTION_TOKENS_KEY, { standard, deep }],
  ] as const) {
    const { error } = await save(key, value);
    if (error) return fail(error.message, 500);
  }
  await writeAdminAudit(db, { actorId: ctx.user.id, action: 'AI_PRICES_CHANGED', table: 'app_settings', metadata: { from, ...changed } });
  return NextResponse.json({ ok: true });
}
