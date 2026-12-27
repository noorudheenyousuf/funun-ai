import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { writeAdminAudit } from '@/lib/admin/audit';
import { AI_BLOCKED_KEY, getAiBlocked } from '@/lib/ai/userStop';

/** POST { userId, stopped }: stops or restarts AI for one reader. */
export async function POST(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 });
  if (!ctx.user || !ctx.isAdmin) return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { userId?: unknown; stopped?: unknown } | null;
  const userId = typeof body?.userId === 'string' ? body.userId : '';
  if (!/^[0-9a-f-]{36}$/i.test(userId) || typeof body?.stopped !== 'boolean') {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const db = createServiceRoleClient();
  const ids = await getAiBlocked();
  if (!db || ids === null) return NextResponse.json({ error: 'Could not save.' }, { status: 500 });
  const value = body.stopped ? [...new Set([...ids, userId])] : ids.filter((id) => id !== userId);
  const { error } = await db
    .from('app_settings')
    .upsert({ key: AI_BLOCKED_KEY, value, updated_by: ctx.user.id, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (error) return NextResponse.json({ error: error.message || 'Could not save.' }, { status: 500 });

  await writeAdminAudit(db, {
    actorId: ctx.user.id,
    action: body.stopped ? 'AI_USER_STOPPED' : 'AI_USER_STARTED',
    table: 'profiles',
    recordId: userId,
  });
  return NextResponse.json({ ok: true });
}
