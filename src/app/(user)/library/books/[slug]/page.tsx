import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BookOpen, User, Layers, ChevronLeft, ChevronRight } from 'lucide-react';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getServerI18n } from '@/lib/i18n/server';
import type { BookRecord } from '@/types/database';

export default async function BookDetailsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const [{ slug }, { locale }] = await Promise.all([params, getServerI18n()]);

  if (!isSupabaseConfigured()) {
    notFound();
  }

  const supabase = await createServerSupabaseClient();

  const { data: bookRow } = await supabase
    .from('books')
    .select('*')
    .eq('slug', slug)
    .eq('publication_status', 'published')
    .maybeSingle();

  if (!bookRow) {
    notFound();
  }

  const book = bookRow as BookRecord;

  const [{ data: authorJoin }, { data: category }] = await Promise.all([
    supabase
      .from('book_authors')
      .select('authors(name_ar, name_en, biography_ar, biography_en, madhhab)')
      .eq('book_id', book.id)
      .order('author_order', { ascending: true })
      .limit(1)
      .maybeSingle(),
    book.category_id
      ? supabase
          .from('categories')
          .select('slug, name_ar, name_en')
          .eq('id', book.category_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const rawAuthor = authorJoin?.authors as
    | {
        name_ar?: string;
        name_en?: string;
        biography_ar?: string;
        biography_en?: string;
        madhhab?: string;
      }
    | Array<{
        name_ar?: string;
        name_en?: string;
        biography_ar?: string;
        biography_en?: string;
        madhhab?: string;
      }>
    | null
    | undefined;

  const author = Array.isArray(rawAuthor) ? rawAuthor[0] : rawAuthor;
  const BackIcon = locale === 'ar' ? ChevronRight : ChevronLeft;

  return (
    <div className="w-full max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Back to Library */}
      <Link
        href="/library?view=books"
        className="inline-flex items-center gap-1 text-xs font-semibold text-primary-strong hover:underline"
      >
        <BackIcon className="w-4 h-4" />
        <span>{locale === 'ar' ? 'العودة إلى المكتبة' : 'Back to Library'}</span>
      </Link>

      {/* Book Details Card */}
      <article className="rounded-2xl border border-[#E8D5A5] dark:border-border bg-surface p-5 sm:p-7 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row gap-5 sm:gap-6 items-start">
          {/* Book Cover */}
          {book.cover_image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={book.cover_image_url}
              alt={book.title_ar}
              className="w-28 h-40 rounded-2xl object-cover border border-[#E8D5A5] shadow-sm shrink-0"
            />
          ) : (
            <div className="w-28 h-40 rounded-2xl bg-gradient-to-br from-[#F5EEDB] via-[#E8D5A5] to-[#D6B875]/60 dark:from-[#2E2616] dark:to-[#222222] border border-[#C49A3A]/40 flex flex-col items-center justify-center p-3 text-center shrink-0 shadow-xs">
              <BookOpen className="w-8 h-8 text-[#A77D24] dark:text-[#E8D5A5] mb-2" />
              <span
                dir="rtl"
                lang="ar"
                className="font-classical text-xs font-bold text-[#292929] dark:text-[#F5F5F5] line-clamp-2"
              >
                {book.title_ar}
              </span>
            </div>
          )}

          {/* Title, Author, Discipline & Primary Read CTA */}
          <div className="flex-1 min-w-0 space-y-3">
            {category && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F5EEDB] dark:bg-[#2E2616] text-primary-strong text-xs font-semibold">
                <Layers className="w-3.5 h-3.5" />
                <span>{locale === 'ar' ? category.name_ar : category.name_en}</span>
              </span>
            )}

            <div className="space-y-1">
              <h1
                dir="rtl"
                lang="ar"
                className="font-classical text-2xl sm:text-3xl font-bold text-foreground leading-snug"
              >
                {book.title_ar}
              </h1>
              {book.title_en && (
                <p className="text-sm font-medium text-muted-foreground">{book.title_en}</p>
              )}
            </div>

            {author && (author.name_ar || author.name_en) && (
              <div className="flex items-center gap-2 text-xs sm:text-sm text-foreground">
                <User className="w-4 h-4 text-primary shrink-0" />
                <span dir="rtl" lang="ar" className="font-arabic font-semibold">
                  {author.name_ar}
                </span>
                {author.name_en && (
                  <span className="text-muted-foreground">({author.name_en})</span>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>{book.madhhab}</span>
              <span>•</span>
              <span>
                {book.total_volumes}{' '}
                {locale === 'ar'
                  ? 'مجلد'
                  : book.total_volumes === 1
                  ? 'Volume'
                  : 'Volumes'}
              </span>
            </div>

            <div className="pt-2">
              <Link
                href={`/read/${book.slug}/1`}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-sm font-semibold shadow-xs transition-colors"
              >
                <BookOpen className="w-4 h-4" />
                <span>{locale === 'ar' ? 'فتح وقراءة الكتاب' : 'Open / Read Book'}</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Book Description */}
        {(book.description_ar || book.description_en) && (
          <section className="pt-5 border-t border-border space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-primary-strong">
              {locale === 'ar' ? 'نبذة عن الكتاب' : 'Book Description'}
            </h2>
            {book.description_ar && (
              <p
                dir="rtl"
                lang="ar"
                className="text-sm font-arabic text-foreground leading-relaxed"
              >
                {book.description_ar}
              </p>
            )}
            {book.description_en && (
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                {book.description_en}
              </p>
            )}
          </section>
        )}

        {/* Author Biography (if available) */}
        {author && (author.biography_ar || author.biography_en) && (
          <section className="pt-5 border-t border-border space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-primary-strong">
              {locale === 'ar' ? 'عن المؤلف' : 'Author Information'}
            </h2>
            {author.biography_ar && (
              <p
                dir="rtl"
                lang="ar"
                className="text-sm font-arabic text-foreground leading-relaxed"
              >
                {author.biography_ar}
              </p>
            )}
            {author.biography_en && (
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                {author.biography_en}
              </p>
            )}
          </section>
        )}
      </article>
    </div>
  );
}
