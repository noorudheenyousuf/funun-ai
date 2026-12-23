import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { isUuid, requireAdminApi } from '@/lib/admin/adminApi';
import { writeAdminAudit } from '@/lib/admin/audit';

/** POST /api/v1/admin/book-requests/review  { id, undo? }  (admin only): marks a request done or reopens it. */
export async function POST(request: Request) {
  const guard = await requireAdminApi();
  if ('response' in guard) return guard.response;

  let body: { id?: unknown; undo?: unknown } | null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
  const id = typeof body?.id === 'string' ? body.id : '';
  if (!isUuid(id)) return NextResponse.json({ error: 'Send an id.' }, { status: 400 });
  const undo = body?.undo === true;

  const admin = createServiceRoleClient();
  if (!admin) return NextResponse.json({ error: 'Service role is not configured.' }, { status: 503 });

  const { data, error } = await admin
    .from('book_requests')
    .update(undo ? { reviewed_at: null, reviewed_by: null } : { reviewed_at: new Date().toISOString(), reviewed_by: guard.adminId })
    .eq('id', id)
    .select('title')
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Request not found.' }, { status: 404 });

  await writeAdminAudit(admin, {
    actorId: guard.adminId,
    action: undo ? 'BOOK_REQUEST_REOPENED' : 'BOOK_REQUEST_DONE',
    table: 'book_requests',
    recordId: id,
    metadata: { name: data.title },
  });
  return NextResponse.json({ ok: true });
}
