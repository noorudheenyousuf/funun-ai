import { NextResponse } from 'next/server';
import { isUuid, requireAdminApi } from '@/lib/admin/adminApi';
import { writeAdminAudit } from '@/lib/admin/audit';
import { getBetaOverview } from '@/lib/admin/betaMembers';
import { BETA_LIMIT_KEY, BETA_LIMIT_MAX } from '@/lib/ai/beta';
import { createServiceRoleClient } from '@/lib/supabase/admin';

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

/**
 * POST /api/v1/admin/beta (admin only)
 * { action: 'add', who } (User ID or email) | { action: 'remove', userId } | { action: 'limit', limit }
 * Returns the page's fresh data.
 */
export async function POST(request: Request) {
  const guard = await requireAdminApi();
  if ('response' in guard) return guard.response;
  const db = createServiceRoleClient();
  if (!db) return fail('Service role is not configured.', 503);

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;

  if (body?.action === 'add') {
    const who = typeof body.who === 'string' ? body.who.trim() : '';
    const code = who.match(/^(?:fn)?[\s-]*(\d+)$/i);
    if (!code && !who.includes('@')) return fail('Enter a User ID (FN-10012) or an email address.');
    const { data: person, error: findError } = await db
      .from('profiles')
      .select('id, full_name, is_active')
      .eq(code ? 'user_code' : 'email', code ? `FN-${code[1]}` : who.toLowerCase())
      .maybeSingle();
    if (findError) return fail(findError.message, 500);
    if (!person) return fail('No account with this User ID or email. They must sign in to the app once first.', 404);
    if (!person.is_active) return fail('This account is suspended.');
    const { data: admin } = await db.from('user_roles').select('user_id').eq('user_id', person.id).eq('role', 'ADMIN').maybeSingle();
    if (admin) return fail('Admins already have AI without a limit.');

    const { error } = await db.from('beta_members').insert({ user_id: person.id, added_by: guard.adminId });
    if (error?.message.includes('beta_full')) return fail('All 20 seats are taken. Remove someone first.', 409);
    if (error?.code === '23505') return fail('Already in Beta 20.', 409);
    if (error) return fail(error.message, 500);
    await writeAdminAudit(db, {
      actorId: guard.adminId,
      action: 'BETA_MEMBER_ADDED',
      table: 'profiles',
      recordId: person.id,
      metadata: { name: person.full_name },
    });
  } else if (body?.action === 'remove') {
    const userId = typeof body.userId === 'string' ? body.userId : '';
    if (!isUuid(userId)) return fail('Invalid request.');
    const { error } = await db.from('beta_members').delete().eq('user_id', userId);
    if (error) return fail(error.message, 500);
    await writeAdminAudit(db, { actorId: guard.adminId, action: 'BETA_MEMBER_REMOVED', table: 'profiles', recordId: userId });
  } else if (body?.action === 'limit') {
    const limit = Number(body.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > BETA_LIMIT_MAX) return fail(`Choose 1 to ${BETA_LIMIT_MAX} questions.`);
    const { error } = await db
      .from('app_settings')
      .upsert(
        { key: BETA_LIMIT_KEY, value: limit, updated_by: guard.adminId, updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
    if (error) return fail(error.message, 500);
    await writeAdminAudit(db, { actorId: guard.adminId, action: 'BETA_LIMIT_CHANGED', table: 'app_settings', metadata: { limit } });
  } else {
    return fail('Invalid request.');
  }

  return NextResponse.json(await getBetaOverview());
}
