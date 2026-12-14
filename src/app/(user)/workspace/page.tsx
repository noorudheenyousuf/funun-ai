import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { WorkspaceHub } from '@/components/workspace/WorkspaceHub';
import type { BookmarkRecord, PersonalNoteRecord } from '@/types/database';

export default async function UserWorkspacePage() {
  const ctx = await getAuthContext();

  let bookmarks: BookmarkRecord[] = [];
  let annotationNotes: PersonalNoteRecord[] = [];
  let favoriteNotes: PersonalNoteRecord[] = [];
  let aiNotes: PersonalNoteRecord[] = [];

  if (ctx.isConfigured && ctx.user) {
    const supabase = await createServerSupabaseClient();
    const [bmRes, annRes, favRes, aiRes] = await Promise.all([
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
      supabase
        .from('personal_notes')
        .select('*')
        .eq('user_id', ctx.user.id)
        .contains('tags', ['favorite_book'])
        .order('created_at', { ascending: false })
        .limit(200),
      supabase
        .from('personal_notes')
        .select('*')
        .eq('user_id', ctx.user.id)
        .contains('tags', ['ai_note'])
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    bookmarks = (bmRes.data as BookmarkRecord[]) || [];
    annotationNotes = (annRes.data as PersonalNoteRecord[]) || [];
    favoriteNotes = (favRes.data as PersonalNoteRecord[]) || [];
    aiNotes = (aiRes.data as PersonalNoteRecord[]) || [];
  }

  return (
    <WorkspaceHub
      bookmarks={bookmarks}
      annotationNotes={annotationNotes}
      favoriteNotes={favoriteNotes}
      aiNotes={aiNotes}
      isAuthenticated={Boolean(ctx.user)}
    />
  );
}
