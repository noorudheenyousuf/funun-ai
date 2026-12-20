import { NextResponse } from 'next/server';
import { retryTextReportReindex } from '@/lib/admin/textCorrections';
import { correctionErrorResponse, isUuid, requireAdminApi } from '@/lib/admin/adminApi';

export const maxDuration = 60;

/**
 * POST /api/v1/admin/text-reports/:id/retry  (admin only)
 * Re-runs only the Qdrant re-index of a report stuck in `pending_reindex`, using the
 * correction already saved in page_text_overrides.
 */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireAdminApi();
  if ('response' in guard) return guard.response;

  const { id } = await context.params;
  if (!isUuid(id)) return NextResponse.json({ error: 'Invalid report id.' }, { status: 400 });

  try {
    const outcome = await retryTextReportReindex({ reportId: id, adminId: guard.adminId });
    return NextResponse.json({ ok: true, ...outcome });
  } catch (err) {
    return correctionErrorResponse(err);
  }
}
