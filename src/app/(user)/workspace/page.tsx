import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getCachedLibraryCatalog } from '@/lib/library/catalogCache';
import { WorkspaceHub } from '@/components/workspace/WorkspaceHub';
import type {
  BookmarkRecord,
  PersonalNoteRecord,
  SearchHistoryRecord,
} from '@/types/database';

export default async function UserWorkspacePage() {
  const [ctx, catalog] = await Promise.all([
    getAuthContext(),
    getCachedLibraryCatalog(),
  ]);

  let bookmarks: BookmarkRecord[] = [];
  let notes: PersonalNoteRecord[] = [];
  let searches: SearchHistoryRecord[] = [];

  if (ctx.isConfigured && ctx.user) {
    const supabase = await createServerSupabaseClient();
    const [bmRes, notesRes, searchRes] = await Promise.all([
      supabase
        .from('bookmarks')
        .select('*')
        .eq('user_id', ctx.user.id)
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('personal_notes')
        .select('*')
        .eq('user_id', ctx.user.id)
        .order('updated_at', { ascending: false })
        .limit(50),
      supabase
        .from('search_history')
        .select('*')
        .eq('user_id', ctx.user.id)
        .order('created_at', { ascending: false })
        .limit(30),
    ]);

    bookmarks = (bmRes.data as BookmarkRecord[]) || [];
    notes = (notesRes.data as PersonalNoteRecord[]) || [];
    searches = (searchRes.data as SearchHistoryRecord[]) || [];
  }

  const initialRecentBooks = Array.isArray(
    ctx.profile?.reading_preferences?.recentBooks
  )
    ? ctx.profile.reading_preferences.recentBooks
    : [];

  return (
    <WorkspaceHub
      bookmarks={bookmarks}
      notes={notes}
      searches={searches}
      totalBooksCount={catalog.books.length}
      initialRecentBooks={initialRecentBooks}
      isAuthenticated={Boolean(ctx.user)}
    />
  );
}
