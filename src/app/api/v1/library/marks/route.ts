import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';

/**
 * GET /api/v1/library/marks
 * Lightweight non-blocking fetch for the user's bookmarked & noted book IDs.
 * Keeps /library SSR instant without waiting on per-user queries.
 */
export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured || !ctx.user) {
    return NextResponse.json({ bookmarkedBookIds: [], notedBookIds: [] });
  }

  const supabase = await createServerSupabaseClient();
  const [bmRes, noteRes] = await Promise.all([
    supabase
      .from('bookmarks')
      .select('book_id')
      .eq('user_id', ctx.user.id)
      .limit(200),
    supabase
      .from('personal_notes')
      .select('book_id')
      .eq('user_id', ctx.user.id)
      .limit(200),
  ]);

  const bookmarkedBookIds = Array.from(
    new Set((bmRes.data || []).map((r) => r.book_id).filter(Boolean))
  );
  const notedBookIds = Array.from(
    new Set((noteRes.data || []).map((r) => r.book_id).filter(Boolean))
  );

  return NextResponse.json({ bookmarkedBookIds, notedBookIds });
}
