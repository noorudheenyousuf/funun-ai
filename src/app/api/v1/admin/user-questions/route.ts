import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { getUserQuestions } from '@/lib/admin/userQuestions';

export const dynamic = 'force-dynamic';

/** GET ?userId=&offset= : what one reader asked the AI and what each question cost. */
export async function GET(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 });
  if (!ctx.user || !ctx.isAdmin) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 });
  }
  const params = new URL(request.url).searchParams;
  const userId = params.get('userId') || '';
  const offset = Number(params.get('offset') || 0);
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !Number.isInteger(offset) || offset < 0) {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
  const result = await getUserQuestions(userId, offset);
  if (!result) return NextResponse.json({ error: 'Could not load the questions.' }, { status: 500 });
  return NextResponse.json(result);
}
