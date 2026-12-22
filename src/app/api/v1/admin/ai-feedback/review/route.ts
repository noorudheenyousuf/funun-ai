import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { isUuid, requireAdminApi } from '@/lib/admin/adminApi';
import { writeAdminAudit } from '@/lib/admin/audit';

/**
 * POST /api/v1/admin/ai-feedback/review  { id?: string, all?: boolean, undo?: boolean }  (admin only)
 * Marks one thumbs-down (or every open one) as reviewed, or reopens it with undo.
 */
export async function POST(request: Request) {
  const guard = await requireAdminApi();
  if ('response' in guard) return guard.response;

  let body: { id?: unknown; all?: unknown; undo?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const admin = createServiceRoleClient();
  if (!admin) return NextResponse.json({ error: 'Service role is not configured.' }, { status: 503 });

  const patch = body.undo === true
    ? { reviewed_at: null, reviewed_by: null }
    : { reviewed_at: new Date().toISOString(), reviewed_by: guard.adminId };

  let query = admin.from('ai_feedback').update(patch);
  if (body.all === true) {
    query = query.eq('rating', 'down').is('reviewed_at', null);
  } else if (typeof body.id === 'string' && isUuid(body.id)) {
    query = query.eq('id', body.id);
  } else {
    return NextResponse.json({ error: 'Send an id or all: true.' }, { status: 400 });
  }

  const { error } = await query;
  if (error) {
    return NextResponse.json(
      { error: /reviewed_at/.test(error.message) ? 'Run migration 0021 first.' : error.message },
      { status: 500 }
    );
  }
  await writeAdminAudit(admin, {
    actorId: guard.adminId,
    action: body.undo === true ? 'FEEDBACK_REOPENED' : 'FEEDBACK_REVIEWED',
    table: 'ai_feedback',
    recordId: typeof body.id === 'string' && isUuid(body.id) ? body.id : null,
    metadata: { all: body.all === true },
  });
  return NextResponse.json({ ok: true });
}
