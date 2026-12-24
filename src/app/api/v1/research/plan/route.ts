import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { getAiAccess } from '@/lib/ai/planStore';

export const dynamic = 'force-dynamic';

/** GET: whether this person asks on a paid path (so the deep switch shows) and what is left. */
export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured || !ctx.user) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  const access = await getAiAccess({ id: ctx.user.id, isAdmin: ctx.isAdmin });
  return NextResponse.json({ mode: access.mode, left: access.plan?.left ?? null, total: access.plan?.total ?? null });
}
