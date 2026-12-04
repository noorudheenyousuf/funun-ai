import Link from 'next/link';
import { BookOpen, ArrowRight, ArrowLeft } from 'lucide-react';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getServerI18n } from '@/lib/i18n/server';
import type { BookRecord, CategoryRecord } from '@/types/database';

export default async function UserBooksLibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const [params, { locale, dict }] = await Promise.all([searchParams, getServerI18n()]);
  const selectedCategorySlug = params.category || '';

  let books: BookRecord[] = [];
  let categories: CategoryRecord[] = [];

  if (isSupabaseConfigured()) {
    const supabase = await createServerSupabaseClient();
    const { data: catData } = await supabase
      .from('categories')
      .select('*')
      .order('sort_order', { ascending: true });
    categories = (catData as CategoryRecord[]) || [];

    const matchedCategory = selectedCategorySlug
      ? categories.find((c) => c.slug === selectedCategorySlug)
      : undefined;

    let query = supabase
      .from('books')
      .select('*')
      .eq('publication_status', 'published')
      .order('created_at', { ascending: false });

    if (matchedCategory) {
      query = query.eq('category_id', matchedCategory.id);
    }

    const { data: bookData } = await query;
    books = (bookData as BookRecord[]) || [];
  }

  const ArrowIcon = locale === 'ar' ? ArrowLeft : ArrowRight;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-border pb-5">
        <div className="space-y-1">
          <span className="text-xs font-semibold uppercase tracking-wider text-primary-strong">
            {dict.libraryPage.eyebrow}
          </span>
          <h1 className="text-2xl font-bold text-foreground">{dict.libraryPage.title}</h1>
          <p className="text-xs text-muted-foreground">{dict.libraryPage.subtitle}</p>
        </div>
      </div>

      {/* Category Filter Pills */}
      {categories.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/library"
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
              !selectedCategorySlug
                ? 'bg-[#123C32] text-[#F7F5EF] border-[#123C32]'
                : 'bg-surface text-muted-foreground border-border hover:border-primary/50 hover:text-foreground'
            }`}
          >
            {dict.libraryPage.allDisciplines}
          </Link>
          {categories.map((cat) => {
            const active = selectedCategorySlug === cat.slug;
            return (
              <Link
                key={cat.slug}
                href={`/library?category=${cat.slug}`}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                  active
                    ? 'bg-[#123C32] text-[#F7F5EF] border-[#123C32]'
                    : 'bg-surface text-muted-foreground border-border hover:border-primary/50 hover:text-foreground'
                }`}
              >
                {locale === 'ar' ? cat.name_ar : cat.name_en}
              </Link>
            );
          })}
        </div>
      )}

      {books.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {books.map((book) => (
            <div
              key={book.id}
              className="rounded-2xl border border-border bg-surface p-5 flex flex-col justify-between gap-4 hover:border-primary/60 hover:shadow-sm transition-all"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary-strong font-semibold">
                    {book.madhhab}
                  </span>
                  <span className="text-muted-foreground">
                    {book.total_volumes}{' '}
                    {book.total_volumes > 1 ? dict.libraryPage.volumes : dict.libraryPage.volume}
                  </span>
                </div>
                <h2
                  dir="rtl"
                  lang="ar"
                  className="font-classical text-xl font-bold text-foreground"
                >
                  {book.title_ar}
                </h2>
                {locale === 'en' && book.title_en && (
                  <p className="text-xs text-muted-foreground">{book.title_en}</p>
                )}
              </div>

              <div className="pt-3 border-t border-border flex items-center justify-between text-xs">
                <span className="text-muted-foreground uppercase">
                  {dict.libraryPage.source}: {book.original_source}
                </span>
                <Link
                  href={`/read/${book.slug}/1`}
                  className="inline-flex items-center gap-1 font-semibold text-primary-strong hover:underline"
                >
                  <span>{dict.libraryPage.openReader}</span>
                  <ArrowIcon className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-primary/15 text-primary-strong flex items-center justify-center mx-auto">
            <BookOpen className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-foreground">{dict.libraryPage.emptyTitle}</h2>
          <p className="text-xs text-muted-foreground max-w-md mx-auto leading-relaxed">
            {dict.libraryPage.emptyDesc}
          </p>
          <div className="pt-2">
            <Link
              href="/categories"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#123C32] text-[#F7F5EF] text-xs font-semibold"
            >
              <span>{dict.libraryPage.browseDisciplines}</span>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
