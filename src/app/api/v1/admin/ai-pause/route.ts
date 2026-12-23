import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { writeAdminAudit } from '@/lib/admin/audit';
import { AI_PAUSED_KEY } from '@/lib/ai/pause';

/** POST { paused: boolean }: stops or restarts AI for all readers. */
export async function POST(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 });
  if (!ctx.user || !ctx.isAdmin) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as { paused?: unknown } | null;
  if (typeof body?.paused !== 'boolean') {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const db = createServiceRoleClient() ?? (await createServerSupabaseClient());
  const since = new Date().toISOString();
  const { error } = await db
    .from('app_settings')
    .upsert({ key: AI_PAUSED_KEY, value: body.paused, updated_by: ctx.user.id, updated_at: since }, { onConflict: 'key' });
  if (error) return NextResponse.json({ error: error.message || 'Could not save.' }, { status: 500 });

  await writeAdminAudit(db, {
    actorId: ctx.user.id,
    action: body.paused ? 'AI_STOPPED' : 'AI_STARTED',
    table: 'app_settings',
  });
  return NextResponse.json({ pause: { paused: body.paused, since: body.paused ? since : null } });
}
