import { getCachedLibraryCatalog } from '@/lib/library/catalogCache';
import { LibraryBrowser } from '@/components/library/LibraryBrowser';

export default async function UserBooksLibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; view?: string }>;
}) {
  const [params, { books, authors, categories }] = await Promise.all([
    searchParams,
    getCachedLibraryCatalog(),
  ]);

  return (
    <LibraryBrowser
      books={books}
      authors={authors}
      categories={categories}
      initialCategorySlug={params.category || ''}
      initialView={params.view || ''}
    />
  );
}
