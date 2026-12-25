import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { writeAdminAudit } from '@/lib/admin/audit';
import { NOTEBOOK_ACCESS_KEY, NOTEBOOK_ACCESS_MODES } from '@/lib/notebooks/access';

/** Sets who may use FUNOON NOTEBOOK (`mode`), or adds / removes one tester (`userId` + `tester`). */
export async function POST(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx.user || !ctx.isAdmin) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 });
  }
  const db = createServiceRoleClient();
  if (!db) return NextResponse.json({ error: 'The server is not configured.' }, { status: 503 });

  const body = (await request.json().catch(() => ({}))) as { mode?: string; userId?: string; tester?: boolean };
  const needsMigration = 'Run supabase/migrations/0032_notebook_beta.sql in the Supabase SQL Editor first.';

  const mode = NOTEBOOK_ACCESS_MODES.find((m) => m === body.mode);
  if (mode) {
    // The tables of 0032 must exist before readers are let in
    const { error: missing } = await db.from('notebook_upload_usage').select('upload_id').limit(1);
    if (missing) return NextResponse.json({ error: needsMigration }, { status: 503 });
    const { error } = await db.from('app_settings').upsert(
      { key: NOTEBOOK_ACCESS_KEY, value: mode, updated_by: ctx.user.id, updated_at: new Date().toISOString() },
      { onConflict: 'key' }
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await writeAdminAudit(db, { actorId: ctx.user.id, action: 'NOTEBOOK_ACCESS_CHANGED', table: 'app_settings', metadata: { mode } });
    return NextResponse.json({ ok: true });
  }

  if (typeof body.userId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.userId) || typeof body.tester !== 'boolean') {
    return NextResponse.json({ error: 'Nothing to change.' }, { status: 400 });
  }
  const { data: person } = await db.from('profiles').select('full_name').eq('id', body.userId).maybeSingle();
  if (!person) return NextResponse.json({ error: 'User not found.' }, { status: 404 });
  const { error } = body.tester
    ? await db.from('notebook_testers').upsert({ user_id: body.userId }, { onConflict: 'user_id' })
    : await db.from('notebook_testers').delete().eq('user_id', body.userId);
  if (error) return NextResponse.json({ error: needsMigration }, { status: 503 });
  await writeAdminAudit(db, {
    actorId: ctx.user.id,
    action: body.tester ? 'NOTEBOOK_TESTER_ADDED' : 'NOTEBOOK_TESTER_REMOVED',
    table: 'notebook_testers',
    recordId: body.userId,
    metadata: { name: person.full_name },
  });
  return NextResponse.json({ ok: true });
}
