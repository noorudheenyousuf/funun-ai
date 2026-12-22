import React from 'react';
import Link from 'next/link';
import { BookCover } from '@/components/library/BookCover';
import { warmBookFromHref } from '@/lib/library/warmBook';
import type { RecentBookEntry } from '@/components/home/RecentBooksSection';

/** The Library's "Continue reading" card: cover on the right, progress through the whole book. */
export function ContinueReadingCard({
  book,
  categorySlug,
  coverImageUrl,
}: {
  book: RecentBookEntry;
  categorySlug?: string | null;
  coverImageUrl?: string | null;
}) {
  const href = `/read/${book.slug}/${book.page_number || 1}`;
  // Entries saved before total_pages was recorded have no bar until the book is opened again.
  const percent = book.total_pages
    ? Math.min(100, Math.max(1, Math.round((book.page_number / book.total_pages) * 100)))
    : null;

  return (
    <Link
      href={href}
      dir="ltr"
      onPointerEnter={(e) => e.pointerType === 'mouse' && warmBookFromHref(href)}
      onPointerDown={() => warmBookFromHref(href)}
      className="flex items-stretch gap-4 rounded-2xl border border-[#E8D5A5]/85 dark:border-border bg-surface hover:border-[#C49A3A] p-3.5 transition-colors"
    >
      <div dir="rtl" className="flex-1 min-w-0 flex flex-col justify-between gap-2 text-right">
        <div>
          <h3 lang="ar" className="font-arabic text-base font-bold text-foreground leading-loose line-clamp-2">
            {book.title_ar}
          </h3>
          {book.author_name_ar && (
            <p lang="ar" className="font-arabic text-xs text-muted-foreground truncate">
              {book.author_name_ar}
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <p className="font-arabic text-xs font-semibold text-primary-strong">
            {book.volume_label ? (
              <>
                ج <bdi>{book.volume_label}</bdi> •{' '}
              </>
            ) : null}
            ص <bdi>{book.page_number}</bdi>
          </p>
          {percent !== null && (
            <div
              role="progressbar"
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-1.5 rounded-full bg-[#F5EEDB] dark:bg-muted overflow-hidden"
            >
              {/* Fills from the right, like the pages of an Arabic book */}
              <div className="h-full rounded-full bg-[#C49A3A]" style={{ width: `${percent}%` }} />
            </div>
          )}
        </div>
      </div>
      <BookCover
        titleAr={book.title_ar}
        authorAr={book.author_name_ar}
        categorySlug={categorySlug}
        imageUrl={coverImageUrl}
      />
    </Link>
  );
}
