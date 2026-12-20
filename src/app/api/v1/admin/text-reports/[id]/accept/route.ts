import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { acceptTextReport } from '@/lib/admin/textCorrections';
import { correctionErrorResponse, isUuid, requireAdminApi } from '@/lib/admin/adminApi';

// Embedding + Qdrant calls can take a while
export const maxDuration = 60;

/**
 * POST /api/v1/admin/text-reports/:id/accept  { finalText }  (admin only)
 * Replaces the reported selection with `finalText`, keeps the old page text in
 * page_text_versions, stores the corrected page and re-indexes that page in Qdrant.
 * Returns status "resolved", or "pending_reindex" when only the Qdrant step failed (retry route).
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireAdminApi();
  if ('response' in guard) return guard.response;

  const { id } = await context.params;
  if (!isUuid(id)) return NextResponse.json({ error: 'Invalid report id.' }, { status: 400 });

  let body: { finalText?: unknown };
  try {
    body = (await request.json()) as { finalText?: unknown };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }
  if (typeof body.finalText !== 'string' || body.finalText.length > 8000) {
    return NextResponse.json({ error: 'Final text is required (max 8,000 characters).' }, { status: 400 });
  }

  try {
    const supabase = await createServerSupabaseClient();
    const outcome = await acceptTextReport({
      supabase,
      reportId: id,
      finalText: body.finalText,
      adminId: guard.adminId,
    });
    return NextResponse.json({ ok: true, ...outcome });
  } catch (err) {
    return correctionErrorResponse(err);
  }
}
