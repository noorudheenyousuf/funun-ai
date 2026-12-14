import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getCachedLibraryCatalog } from '@/lib/library/catalogCache';
import { WorkspaceHub } from '@/components/workspace/WorkspaceHub';
import type { RecentBookEntry } from '@/components/home/RecentBooksSection';
import type { BookmarkRecord, PersonalNoteRecord } from '@/types/database';

export default async function UserWorkspacePage() {
  const [ctx, { books }] = await Promise.all([
    getAuthContext(),
    getCachedLibraryCatalog(),
  ]);

  const coverBySlug: Record<string, { coverUrl?: string | null; disciplineKey?: string | null }> = {};
  for (const b of books) {
    coverBySlug[b.slug] = {
      coverUrl: b.cover_image_url,
      disciplineKey: b.categorySlug || b.madhhab,
    };
  }

  const initialRecentBooks: RecentBookEntry[] = Array.isArray(
    ctx.profile?.reading_preferences?.recentBooks
  )
    ? (ctx.profile.reading_preferences.recentBooks as RecentBookEntry[])
    : [];

  let bookmarks: BookmarkRecord[] = [];
  let annotationNotes: PersonalNoteRecord[] = [];
  let favoriteNotes: PersonalNoteRecord[] = [];
  let aiNotes: PersonalNoteRecord[] = [];

  if (ctx.isConfigured && ctx.user) {
    const supabase = await createServerSupabaseClient();
    const [bmRes, annRes, favRes, aiRes] = await Promise.all([
      supabase
        .from('bookmarks')
        .select('*, pages(page_number, volume_number)')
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
      initialRecentBooks={initialRecentBooks}
      coverBySlug={coverBySlug}
      catalogBooks={books}
      isAuthenticated={Boolean(ctx.user)}
    />
  );
}
