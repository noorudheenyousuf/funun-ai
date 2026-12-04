import { isSupabaseConfigured } from '@/lib/supabase/client';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  LibraryBrowser,
  type LibraryAuthorWithBooks,
  type LibraryBookWithMeta,
} from '@/components/library/LibraryBrowser';
import type { AuthorRecord, BookRecord, CategoryRecord } from '@/types/database';

export default async function UserBooksLibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; view?: string }>;
}) {
  const params = await searchParams;
  let books: LibraryBookWithMeta[] = [];
  let authors: LibraryAuthorWithBooks[] = [];
  let categories: CategoryRecord[] = [];

  if (isSupabaseConfigured()) {
    const supabase = await createServerSupabaseClient();
    const [catsRes, booksRes, authorsRes, bookAuthorsRes] = await Promise.all([
      supabase.from('categories').select('*').order('sort_order', { ascending: true }),
      supabase
        .from('books')
        .select('*')
        .eq('publication_status', 'published')
        .order('created_at', { ascending: false }),
      supabase.from('authors').select('*').order('name_ar', { ascending: true }).limit(200),
      supabase
        .from('book_authors')
        .select('book_id, author_id, author_order')
        .order('author_order', { ascending: true }),
    ]);

    categories = (catsRes.data as CategoryRecord[]) || [];
    const rawBooks = (booksRes.data as BookRecord[]) || [];
    const rawAuthors = (authorsRes.data as AuthorRecord[]) || [];
    const joins =
      (bookAuthorsRes.data as Array<{
        book_id: string;
        author_id: string;
        author_order: number;
      }>) || [];

    const catById = new Map(categories.map((c) => [c.id, c]));
    const authorById = new Map(rawAuthors.map((a) => [a.id, a]));
    const bookById = new Map(rawBooks.map((b) => [b.id, b]));

    const firstAuthorForBook = new Map<string, AuthorRecord>();
    const booksForAuthor = new Map<
      string,
      Array<{ id: string; slug: string; title_ar: string; title_en: string }>
    >();

    for (const j of joins) {
      const a = authorById.get(j.author_id);
      const b = bookById.get(j.book_id);
      if (a && !firstAuthorForBook.has(j.book_id)) {
        firstAuthorForBook.set(j.book_id, a);
      }
      if (b) {
        const list = booksForAuthor.get(j.author_id) || [];
        list.push({ id: b.id, slug: b.slug, title_ar: b.title_ar, title_en: b.title_en });
        booksForAuthor.set(j.author_id, list);
      }
    }

    books = rawBooks.map((b) => {
      const cat = catById.get(b.category_id);
      const author = firstAuthorForBook.get(b.id);
      return {
        ...b,
        authorNameAr: author?.name_ar,
        authorNameEn: author?.name_en,
        categoryNameAr: cat?.name_ar,
        categoryNameEn: cat?.name_en,
        categorySlug: cat?.slug,
      };
    });

    authors = rawAuthors.map((a) => ({
      ...a,
      books: booksForAuthor.get(a.id) || [],
    }));
  }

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
