'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BookOpen, Info, MoreHorizontal, Play, Trash2 } from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { SectionTitle } from '@/components/ui/PageBand';
import type { RecentBookEntry } from '@/components/home/RecentBooksSection';
import type { LibraryBookWithMeta } from '@/components/library/LibraryBrowser';
import { formatRelativeTime, pick } from '@/lib/i18n/locale';
import { warmBookFromHref } from '@/lib/library/warmBook';

interface ContinueReadingSectionProps {
  /** The last opened book, if there is one. */
  book: RecentBookEntry | null;
  /** The same book in the catalog, when it is still published. */
  catalogBook?: LibraryBookWithMeta;
  onRemoveBook: (slug: string) => void;
  onBrowseBooks: () => void;
}

/** A long title does not fit on the drawn cover: keep the part before the subtitle. */
function shortTitle(title: string): string {
  if (title.length <= 24) return title;
  const head = title.split(/\s+(?:في|إلى|بشرح|شرح|وحواشي|ومعه|على|=|-)\s+/)[0].trim();
  return head.split(/\s+/).length >= 2 ? head : title;
}

/** My Shelf: the last opened book as a short green card: drawn book, position chips, resume and menu. */
export function ContinueReadingSection({
  book,
  catalogBook,
  onRemoveBook,
  onBrowseBooks,
}: ContinueReadingSectionProps) {
  const { locale } = useUI();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const heading = (
    <SectionTitle id="continue-reading-heading">
      {pick(locale, 'Continue Reading', 'വായന തുടരുക', 'تابع القراءة')}
    </SectionTitle>
  );

  if (!book) {
    return (
      <section aria-labelledby="continue-reading-heading" className="space-y-3">
        {heading}
        <div className="rounded-3xl border border-dashed border-[#e8dfc4] dark:border-border bg-surface p-6 text-center space-y-3">
          <div className="w-11 h-11 mx-auto rounded-2xl bg-[#F5EEDB] dark:bg-[#2E2616] text-primary-strong flex items-center justify-center">
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">
              {pick(locale, "You haven't started reading yet", 'വായന തുടങ്ങിയിട്ടില്ല', 'لم تبدأ القراءة بعد')}
            </p>
            <p className="text-xs text-muted-foreground">
              {pick(locale, 'Open any book from the Library and your place will be kept here.', 'ലൈബ്രറിയിൽനിന്ന് ഒരു കിതാബ് തുറന്നാൽ നിർത്തിയ പേജ് ഇവിടെ കാണാം.', 'افتح أي كتاب من المكتبة ليظهر هنا مكان توقفك.')}
            </p>
          </div>
          <button
            type="button"
            onClick={onBrowseBooks}
            className="inline-flex items-center justify-center px-5 min-h-[44px] rounded-2xl bg-[#A77D24] text-white text-sm font-semibold"
          >
            {pick(locale, 'Browse Books', 'കിതാബുകൾ കാണുക', 'تصفح الكتب')}
          </button>
        </div>
      </section>
    );
  }

  const href = `/read/${book.slug}/${book.page_number || 1}?from=saved`;
  const title = catalogBook?.title_ar || book.title_ar;
  const author = catalogBook?.authorNameAr || book.author_name_ar;
  const discipline = catalogBook?.categoryNameAr;
  const chip = 'whitespace-nowrap rounded-lg bg-white/[0.09] px-[9px] py-px';

  return (
    <section aria-labelledby="continue-reading-heading" className="space-y-3">
      {heading}
      <div
        dir="ltr"
        className="relative max-w-2xl rounded-[22px] bg-[radial-gradient(circle_at_0_0,#47705C,transparent_68%),linear-gradient(#22382D,#22382D)] p-3 text-white shadow-[0_14px_26px_-18px_#22382D] dark:shadow-none lg:p-4"
      >
        <div dir="rtl" lang="ar" className="flex items-center gap-3.5">
          {catalogBook?.cover_image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={catalogBook.cover_image_url}
              alt=""
              className="h-20 w-[60px] shrink-0 -rotate-3 rounded-[4px_9px_9px_4px] object-cover shadow-[5px_7px_12px_-4px_#0009] lg:h-[104px] lg:w-[78px]"
            />
          ) : (
            <div
              aria-hidden="true"
              className="grid h-20 w-[60px] shrink-0 -rotate-3 place-items-center overflow-hidden rounded-[4px_9px_9px_4px] bg-[linear-gradient(90deg,#775A18_0_7px,#E6CA7D_7px_8.5px,#B9984A_8.5px,#DCC07A)] pl-2 pr-0.5 text-center font-card text-[#2B2413] shadow-[5px_7px_12px_-4px_#0009] lg:h-[104px] lg:w-[78px]"
            >
              <span className="line-clamp-3 text-[11.5px] font-bold leading-[1.55] lg:text-[14px]">{shortTitle(title)}</span>
            </div>
          )}

          <div className="min-w-0 flex-1 text-right font-card">
            <h3 className="line-clamp-2 text-[15px] font-bold leading-[1.6] text-[#FDF3D7] lg:text-[19px]">{title}</h3>
            {author && <p className="truncate text-xs leading-[1.6] text-[#D8CFB8] lg:text-sm">{author}</p>}
            <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11.5px] font-bold leading-[1.9] text-[#F0D68D] lg:text-[13px]">
              {discipline && <span className={chip}>{discipline}</span>}
              {book.volume_label && (
                <span className={chip}>
                  ج <bdi>{book.volume_label}</bdi>
                </span>
              )}
              <span className={chip}>
                ص <bdi>{book.page_number || 1}</bdi>
              </span>
            </div>
          </div>
        </div>

        <div dir={locale === 'ar' ? 'rtl' : 'ltr'} className="mt-3 flex items-center gap-2.5">
          <Link
            href={href}
            onPointerEnter={(e) => e.pointerType === 'mouse' && warmBookFromHref(href)}
            onPointerDown={() => warmBookFromHref(href)}
            className="flex h-[38px] flex-1 items-center justify-center gap-2 rounded-[13px] bg-[#E6CA7D] px-2 text-[13.5px] font-bold text-[#2B2413] lg:h-11 lg:text-sm"
          >
            <Play className="h-3.5 w-3.5 shrink-0 fill-current rtl:rotate-180" />
            <span className="truncate">{pick(locale, 'Resume reading', 'വായന തുടരുക', 'متابعة القراءة')}</span>
          </Link>
          <span className="shrink-0 text-xs text-[#D8CFB8]">{formatRelativeTime(book.openedAt, locale)}</span>
          <div ref={menuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-label={pick(locale, 'Recent book options', 'ഓപ്ഷനുകൾ', 'خيارات')}
              className="grid h-[38px] w-[38px] place-items-center rounded-[13px] bg-white/[0.09] lg:h-11 lg:w-11"
            >
              <MoreHorizontal className="h-5 w-5" />
            </button>
            {menuOpen && (
              <div className="absolute end-0 bottom-full z-20 mb-1 w-52 rounded-2xl border border-border bg-surface p-1.5 text-[13px] font-semibold text-foreground shadow-lg">
                    {catalogBook && (
                      <Link
                        href={`/library/books/${book.slug}`}
                        className="flex min-h-[42px] items-center gap-2.5 rounded-xl px-3 hover:bg-muted"
                      >
                        <Info className="h-4 w-4 shrink-0 text-primary" />
                        <span>{pick(locale, 'Book details', 'കിതാബിന്റെ വിവരങ്ങൾ', 'تفاصيل الكتاب')}</span>
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onRemoveBook(book.slug);
                      }}
                      className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 text-start text-red-600 hover:bg-red-500/10 dark:text-red-400"
                    >
                      <Trash2 className="h-4 w-4 shrink-0" />
                      <span>{pick(locale, 'Remove from history', 'ഇവിടെനിന്ന് മാറ്റുക', 'إزالة من السجل')}</span>
                    </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
