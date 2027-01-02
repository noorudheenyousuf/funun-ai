import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getCachedLibraryCatalog } from '@/lib/library/catalogCache';
import { pickBooks } from '@/lib/library/libraryQuery';
import { WorkspaceHub } from '@/components/workspace/WorkspaceHub';
import type { RecentBookEntry } from '@/components/home/RecentBooksSection';
import type { BookmarkRecord, PersonalNoteRecord } from '@/types/database';

export default async function UserWorkspacePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const [params, ctx, catalog] = await Promise.all([
    searchParams,
    getAuthContext(),
    getCachedLibraryCatalog(),
  ]);

  const initialRecentBooks: RecentBookEntry[] = Array.isArray(
    ctx.profile?.reading_preferences?.recentBooks
  )
    ? (ctx.profile.reading_preferences.recentBooks as RecentBookEntry[])
    : [];

  let bookmarks: BookmarkRecord[] = [];
  let annotationNotes: PersonalNoteRecord[] = [];
  let favoriteNotes: PersonalNoteRecord[] = [];

  if (ctx.isConfigured && ctx.user) {
    const supabase = await createServerSupabaseClient();
    const [bmRes, annRes, favRes] = await Promise.all([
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
    ]);

    bookmarks = (bmRes.data as BookmarkRecord[]) || [];
    annotationNotes = (annRes.data as PersonalNoteRecord[]) || [];
    favoriteNotes = (favRes.data as PersonalNoteRecord[]) || [];
  }

  // Only the books the shelf shows: saved, noted and recently read
  const saved = [...bookmarks, ...annotationNotes, ...favoriteNotes];
  const catalogBooks = pickBooks(
    catalog,
    saved.map((row) => row.book_id).filter((id): id is string => Boolean(id)),
    [
      ...initialRecentBooks.map((r) => r.slug),
      ...favoriteNotes.flatMap((n) =>
        (n.tags || []).filter((t) => t.startsWith('slug:')).map((t) => t.slice(5))
      ),
    ]
  );

  return (
    <WorkspaceHub
      bookmarks={bookmarks}
      annotationNotes={annotationNotes}
      favoriteNotes={favoriteNotes}
      initialRecentBooks={initialRecentBooks}
      catalogBooks={catalogBooks}
      initialTab={
        params.tab === 'notes' || params.tab === 'favorites' || params.tab === 'reading'
          ? params.tab
          : undefined
      }
      isAuthenticated={Boolean(ctx.user)}
    />
  );
}
