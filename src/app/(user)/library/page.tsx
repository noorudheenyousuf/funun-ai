import { getAuthContext } from '@/lib/auth/guards';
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

  return (
    <LibraryBrowser
      books={books}
      authors={authors}
      categories={categories}
      initialCategorySlug={params.category || ''}
      initialView={params.view || ''}
      initialRecentBooks={initialRecentBooks}
    />
  );
}
