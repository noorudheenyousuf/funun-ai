import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { CorrectionError } from '@/lib/admin/textCorrections';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

/**
 * Admin-only API guard. Never rely on the UI hiding a button: every admin route calls this
 * first. Returns the signed-in admin id, or a ready 401/403/503 response.
 */
export async function requireAdminApi(): Promise<{ adminId: string } | { response: NextResponse }> {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return { response: NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 }) };
  }
  if (!ctx.user) {
    return { response: NextResponse.json({ error: 'Authentication required.' }, { status: 401 }) };
  }
  if (!ctx.isAdmin) {
    return { response: NextResponse.json({ error: 'Administrator access required.' }, { status: 403 }) };
  }
  return { adminId: ctx.user.id };
}

export function correctionErrorResponse(err: unknown): NextResponse {
  if (err instanceof CorrectionError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  const message = err instanceof Error ? err.message : 'Unexpected error.';
  return NextResponse.json({ error: message }, { status: 500 });
}
