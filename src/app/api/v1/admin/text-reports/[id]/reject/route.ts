import { NextResponse } from 'next/server';
import { rejectTextReport } from '@/lib/admin/textCorrections';
import { correctionErrorResponse, isUuid, requireAdminApi } from '@/lib/admin/adminApi';

/** POST /api/v1/admin/text-reports/:id/reject  { reason? }  (admin only) */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireAdminApi();
  if ('response' in guard) return guard.response;

  const { id } = await context.params;
  if (!isUuid(id)) return NextResponse.json({ error: 'Invalid report id.' }, { status: 400 });

  let reason = '';
  try {
    const body = (await request.json()) as { reason?: unknown };
    if (typeof body.reason === 'string') reason = body.reason;
  } catch {
    /* the reason is optional */
  }

  try {
    const outcome = await rejectTextReport({ reportId: id, reason, adminId: guard.adminId });
    return NextResponse.json({ ok: true, ...outcome });
  } catch (err) {
    return correctionErrorResponse(err);
  }
}
