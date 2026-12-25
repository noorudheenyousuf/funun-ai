import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** POST /api/v1/reports/book  { title, author?, note? }: a reader asks for a book to be added. */
export async function POST(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return NextResponse.json({ error: 'Supabase is not configured yet.' }, { status: 503 });
  }
  if (!ctx.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  let body: Record<string, unknown> | null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }
  const title = text(body?.title);
  const author = text(body?.author);
  const note = text(body?.note);
  if (title.length < 2 || title.length > 300 || author.length > 200 || note.length > 1000) {
    return NextResponse.json({ error: 'Please enter the name of the book.' }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  if (!ctx.isAdmin) {
    const { data: allowed } = await supabase.rpc('consume_rate_limit', {
      p_scope: 'book_request',
      p_limit: 10,
      p_window_seconds: 86400,
    });
    if (allowed === false) {
      return NextResponse.json({ error: 'Too many requests. Please slow down.' }, { status: 429 });
    }
  }

  const { error } = await supabase
    .from('book_requests')
    .insert({ user_id: ctx.user.id, title, author: author || null, note: note || null });
  if (error) {
    return NextResponse.json({ error: 'Could not send the request.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
