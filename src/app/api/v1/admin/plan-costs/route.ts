import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { getPlanCosts } from '@/lib/admin/planCosts';

export const dynamic = 'force-dynamic';

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 });
  if (!ctx.user || !ctx.isAdmin) return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 });
  const users = await getPlanCosts();
  if (!users) return NextResponse.json({ error: 'Could not read the costs.' }, { status: 500 });
  return NextResponse.json({ users });
}
