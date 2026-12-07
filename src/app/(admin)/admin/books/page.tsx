import Link from 'next/link';
import { BookOpen, BookPlus, UploadCloud } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { adminSetBookStatusAction } from '@/lib/library/actions';
import { AdminPageHeader } from '@/components/admin/AdminPrimitives';
import { AdminBooksClient, type AdminBookRow } from '@/components/admin/AdminBooksClient';
import type { BookRecord, CategoryRecord } from '@/types/database';

export default async function AdminBooksPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const ctx = await getAuthContext();
  const params = await searchParams;
  const initialStatus =
    params.status === 'published' || params.status === 'draft' || params.status === 'archived'
      ? params.status
      : 'all';

  let bookRows: AdminBookRow[] = [];
  let categories: Pick<CategoryRecord, 'id' | 'name_en' | 'name_ar'>[] = [];
  let authors: { id: string; name_ar: string }[] = [];

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    const [booksRes, catsRes, authorsRes, bookAuthorsRes] = await Promise.all([
      supabase.from('books').select('*').order('created_at', { ascending: false }).limit(200),
      supabase.from('categories').select('id, name_en, name_ar').order('sort_order', { ascending: true }),
      supabase.from('authors').select('id, name_ar').order('name_ar', { ascending: true }).limit(200),
      supabase.from('book_authors').select('book_id, author_id'),
    ]);

    const rawBooks = (booksRes.data as BookRecord[]) ?? [];
    categories = (catsRes.data as Pick<CategoryRecord, 'id' | 'name_en' | 'name_ar'>[]) ?? [];
    authors = (authorsRes.data as { id: string; name_ar: string }[]) ?? [];

    const catMap = new Map(categories.map((c) => [c.id, c.name_en]));
    const authorMap = new Map(authors.map((a) => [a.id, a.name_ar]));
    const bookToAuthors = new Map<string, string[]>();
    for (const rel of bookAuthorsRes.data || []) {
      const list = bookToAuthors.get(rel.book_id) || [];
      list.push(rel.author_id);
      bookToAuthors.set(rel.book_id, list);
    }

    bookRows = rawBooks.map((b) => {
      const aIds = bookToAuthors.get(b.id) || [];
      return {
        ...b,
        categoryName: b.category_id ? catMap.get(b.category_id) || null : null,
        authorIds: aIds,
        authorNames: aIds.map((id) => authorMap.get(id)).filter(Boolean) as string[],
      };
    });
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="All Books"
        subtitle="Search, filter, publish, or unpublish books in the shared Islamic library."
        icon={BookOpen}
        actions={
          <>
            <Link
              href="/admin/import"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E8E3D6] dark:border-border bg-white dark:bg-surface text-xs font-semibold text-[#292929] dark:text-foreground hover:border-[#C29D3D] transition-colors"
            >
              <UploadCloud className="w-3.5 h-3.5 text-[#C29D3D]" />
              <span>Import Books</span>
            </Link>
            <Link
              href="/admin/books/new"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C29D3D] text-white text-xs font-semibold hover:bg-[#967323] transition-colors"
            >
              <BookPlus className="w-4 h-4" />
              <span>Add New Book</span>
            </Link>
          </>
        }
      />

      <AdminBooksClient
        books={bookRows}
        categories={categories}
        authors={authors}
        initialStatus={initialStatus}
        toggleStatusAction={adminSetBookStatusAction}
      />
    </div>
  );
}
