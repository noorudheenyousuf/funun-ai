import { getCachedLibraryCatalog } from '@/lib/library/catalogCache';
import { libraryOverview, queryBooks } from '@/lib/library/libraryQuery';
import { LibraryBrowser } from '@/components/library/LibraryBrowser';

export default async function UserBooksLibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; view?: string }>;
}) {
  const [params, catalog] = await Promise.all([searchParams, getCachedLibraryCatalog()]);
  const category = params.category || '';

  return (
    <LibraryBrowser
      {...libraryOverview(catalog)}
      initialPage={queryBooks(catalog, { category })}
      initialCategorySlug={category}
      initialView={params.view || ''}
    />
  );
}
