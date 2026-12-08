import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getCachedLibraryCatalog } from '@/lib/library/catalogCache';
import { WorkspaceHub } from '@/components/workspace/WorkspaceHub';
import type { BookmarkRecord, PersonalNoteRecord } from '@/types/database';

export default async function UserWorkspacePage() {
  const [ctx, catalog] = await Promise.all([
    getAuthContext(),
    getCachedLibraryCatalog(),
  ]);

  let bookmarks: BookmarkRecord[] = [];
  let annotationNotes: PersonalNoteRecord[] = [];

  if (ctx.isConfigured && ctx.user) {
    const supabase = await createServerSupabaseClient();
    const [bmRes, annRes] = await Promise.all([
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
        .contains('tags', ['annotation'])
        .order('updated_at', { ascending: false })
        .limit(200),
    ]);

    bookmarks = (bmRes.data as BookmarkRecord[]) || [];
    annotationNotes = (annRes.data as PersonalNoteRecord[]) || [];
  }

  return (
    <WorkspaceHub
      bookmarks={bookmarks}
      annotationNotes={annotationNotes}
      totalBooksCount={catalog.books.length}
      isAuthenticated={Boolean(ctx.user)}
    />
  );
}
