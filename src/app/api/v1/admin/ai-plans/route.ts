import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { writeAdminAudit } from '@/lib/admin/audit';
import { ADMIN_PAID_KEY, PLAN_TOKENS_KEY } from '@/lib/ai/planStore';
import { PLANS, isPlanId, planTokens } from '@/lib/ai/plans';

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * POST, one of:
 *   { adminPaid: boolean }              the admin's own Free / Paid switch
 *   { tokens: { p99, p149, p500 } }     monthly balance of each plan
 *   { userId, plan: PlanId | null }     give or remove a person's plan
 */
export async function POST(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) return fail('Supabase is not configured.', 503);
  if (!ctx.user || !ctx.isAdmin) return fail('Administrator access required.', 403);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const db = createServiceRoleClient();
  if (!body || !db) return fail(body ? 'SUPABASE_SERVICE_ROLE_KEY is missing.' : 'Invalid JSON request body.', body ? 503 : 400);

  const saveSetting = (key: string, value: unknown) =>
    db
      .from('app_settings')
      .upsert({ key, value, updated_by: ctx.user!.id, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  const audit = (action: string, metadata: Record<string, unknown>, table = 'app_settings') =>
    writeAdminAudit(db, { actorId: ctx.user!.id, action, table, metadata });

  if (typeof body.adminPaid === 'boolean') {
    const { error } = await saveSetting(ADMIN_PAID_KEY, body.adminPaid);
    if (error) return fail(error.message, 500);
    await audit('ADMIN_AI_MODE_CHANGED', { paid: body.adminPaid });
    return NextResponse.json({ ok: true });
  }

  if (body.tokens && typeof body.tokens === 'object') {
    const tokens = planTokens(body.tokens);
    const given = body.tokens as Record<string, unknown>;
    if (PLANS.some((p) => Number(given[p.id]) !== tokens[p.id])) {
      return fail('Each plan needs a whole number of at least 35,000 tokens.', 400);
    }
    const { error } = await saveSetting(PLAN_TOKENS_KEY, tokens);
    if (error) return fail(error.message, 500);
    await audit('PLAN_TOKENS_CHANGED', tokens);
    return NextResponse.json({ ok: true });
  }

  if (typeof body.userId === 'string' && (body.plan === null || isPlanId(body.plan))) {
    // A change of plan keeps the period and what was already used
    const { error } =
      body.plan === null
        ? await db.from('user_plans').delete().eq('user_id', body.userId)
        : await db
            .from('user_plans')
            .upsert(
              { user_id: body.userId, plan: body.plan, source: 'admin', updated_at: new Date().toISOString() },
              { onConflict: 'user_id' }
            );
    if (error) {
      const missing = error.code === '42P01' || error.code === 'PGRST205';
      return fail(missing ? 'Run 0027_paid_plans.sql once in Supabase, SQL Editor.' : error.message, 500);
    }
    await audit('USER_PLAN_CHANGED', { plan: body.plan, user: body.userId }, 'user_plans');
    return NextResponse.json({ ok: true });
  }

  return fail('Invalid JSON request body.', 400);
}
