import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getCachedLibraryCatalog } from '@/lib/library/catalogCache';
import { LibraryBrowser } from '@/components/library/LibraryBrowser';

export default async function UserBooksLibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; view?: string }>;
}) {
  const [params, { books, authors, categories }, ctx] = await Promise.all([
    searchParams,
    getCachedLibraryCatalog(),
    getAuthContext(),
  ]);

  const initialRecentBooks = Array.isArray(
    ctx.profile?.reading_preferences?.recentBooks
  )
    ? ctx.profile.reading_preferences.recentBooks
    : [];

  let bookmarkedBookIds: string[] = [];
  let notedBookIds: string[] = [];

  if (ctx.isConfigured && ctx.user) {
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

    bookmarkedBookIds = Array.from(
      new Set((bmRes.data || []).map((r) => r.book_id).filter(Boolean))
    );
    notedBookIds = Array.from(
      new Set((noteRes.data || []).map((r) => r.book_id).filter(Boolean))
    );
  }

  return (
    <LibraryBrowser
      books={books}
      authors={authors}
      categories={categories}
      initialCategorySlug={params.category || ''}
      initialView={params.view || ''}
      initialRecentBooks={initialRecentBooks}
      bookmarkedBookIds={bookmarkedBookIds}
      notedBookIds={notedBookIds}
    />
  );
}
