import Link from 'next/link';
import { BookOpen, Filter } from 'lucide-react';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { BookRecord } from '@/types/database';

export default async function UserBooksLibraryPage() {
  let books: BookRecord[] = [];

  if (isSupabaseConfigured()) {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase
      .from('books')
      .select('*')
      .eq('publication_status', 'published')
      .order('created_at', { ascending: false });

    books = (data as BookRecord[]) || [];
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-5">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-primary">
            Shared Classical Library (Read-Only Access)
          </span>
          <h1 className="text-2xl font-bold text-foreground">
            Books Library • مكتبة الكتب التراثية
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Browse verified Islamic books across Shafi&apos;i jurisprudence and classical sciences. Normal users have read-only access; only administrators can upload or modify books.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-border bg-surface text-xs font-medium text-foreground">
          <Filter className="w-3.5 h-3.5 text-primary" />
          <span>Priority: Shafi&apos;i Fiqh & 10 Disciplines</span>
        </div>
      </div>

      {books.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {books.map((book) => (
            <div
              key={book.id}
              className="rounded-2xl border border-border bg-surface p-5 flex flex-col justify-between space-y-4 hover:border-primary/50 transition-all"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="px-2.5 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">
                    {book.madhhab}
                  </span>
                  <span className="text-muted-foreground">
                    {book.total_volumes} {book.total_volumes > 1 ? 'Volumes' : 'Volume'}
                  </span>
                </div>
                <h2
                  dir="rtl"
                  lang="ar"
                  className="font-classical text-xl font-bold text-foreground"
                >
                  {book.title_ar}
                </h2>
                {book.title_en && (
                  <p className="text-xs font-medium text-muted-foreground">{book.title_en}</p>
                )}
              </div>
              <div className="pt-3 border-t border-border flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Source: {book.original_source}</span>
                <Link
                  href={`/read/${book.slug}/1`}
                  className="font-semibold text-primary hover:underline"
                >
                  Open Turathi Reader →
                </Link>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
            <BookOpen className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-foreground">
            Library Schema & RLS Policies Ready — Awaiting Phase 2 Book Ingestion
          </h2>
          <p className="text-xs text-muted-foreground max-w-lg mx-auto leading-relaxed">
            No fake or mock scholarly books are injected. Once an Administrator adds books or runs the Phase 2 Shamela importer, published books will appear here immediately.
          </p>
          <div className="pt-2">
            <Link
              href="/categories"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold"
            >
              <span>Browse the 10 Seeded Islamic Categories</span>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
