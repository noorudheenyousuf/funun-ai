import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { getAiCost } from '@/lib/admin/aiCost';

export const dynamic = 'force-dynamic';

/** GET ?after=<time of the newest known question>: only what is new, for the live AI cost page. */
export async function GET(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 });
  if (!ctx.user || !ctx.isAdmin) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 });
  }
  const after = new URL(request.url).searchParams.get('after') || '';
  if (after && Number.isNaN(Date.parse(after))) {
    return NextResponse.json({ error: 'Invalid time.' }, { status: 400 });
  }
  return NextResponse.json(await getAiCost(true, after || undefined));
}
