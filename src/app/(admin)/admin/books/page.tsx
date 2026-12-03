import Link from 'next/link';
import { BookOpen, PlusCircle, Upload } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { adminSetBookStatusAction } from '@/lib/library/actions';
import type { BookRecord } from '@/types/database';

export default async function AdminBooksPage() {
  const ctx = await getAuthContext();
  let books: BookRecord[] = [];

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase
      .from('books')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);
    books = (data as BookRecord[]) ?? [];
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-5">
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            Book Management • إدارة الكتب
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Manage draft, published, and archived books in the shared Islamic library.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/admin/import"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border bg-surface text-xs font-semibold text-foreground"
          >
            <Upload className="w-3.5 h-3.5 text-primary" />
            <span>Shamela Import</span>
          </Link>
          <Link
            href="/admin/books/new"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary-hover"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Add New Book</span>
          </Link>
        </div>
      </div>

      {books.length === 0 ? (
        <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-2">
          <BookOpen className="w-8 h-8 text-primary mx-auto" />
          <h2 className="text-base font-bold text-foreground">No Books in Database Yet</h2>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Add a book manually or run the Shamela importer in Phase 2. Imported books start as <code className="font-mono">draft</code> until reviewed and published.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-surface overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/60 border-b border-border text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">Arabic Title</th>
                <th className="px-4 py-3 font-semibold">Madhhab</th>
                <th className="px-4 py-3 font-semibold">Source</th>
                <th className="px-4 py-3 font-semibold">Volumes</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {books.map((book) => (
                <tr key={book.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-classical text-base font-bold text-foreground" dir="rtl">
                    <Link href={`/read/${book.slug}/1`} className="hover:text-primary hover:underline">
                      {book.title_ar}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{book.madhhab}</td>
                  <td className="px-4 py-3 uppercase font-mono">{book.original_source}</td>
                  <td className="px-4 py-3">{book.total_volumes}</td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold uppercase text-[10px]">
                      {book.publication_status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <form action={adminSetBookStatusAction}>
                      <input type="hidden" name="book_id" value={book.id} />
                      <input
                        type="hidden"
                        name="next_status"
                        value={book.publication_status === 'published' ? 'draft' : 'published'}
                      />
                      <button
                        type="submit"
                        className="px-3 py-1 rounded-lg border border-border hover:border-primary/50 text-xs font-semibold"
                      >
                        {book.publication_status === 'published' ? 'Unpublish' : 'Publish'}
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
