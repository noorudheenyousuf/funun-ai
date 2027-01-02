'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BookOpen, Info, MoreHorizontal, Play, Trash2 } from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { SectionTitle } from '@/components/ui/PageBand';
import type { RecentBookEntry } from '@/components/home/RecentBooksSection';
import type { LibraryCardBook } from '@/lib/library/libraryTypes';
import { formatRelativeTime, pick } from '@/lib/i18n/locale';
import { warmBookFromHref } from '@/lib/library/warmBook';

interface ContinueReadingSectionProps {
  /** The last opened book, if there is one. */
  book: RecentBookEntry | null;
  /** The same book in the catalog, when it is still published. */
  catalogBook?: LibraryCardBook;
  onRemoveBook: (slug: string) => void;
  onBrowseBooks: () => void;
}

/** A long title does not fit on the drawn cover: keep the part before the subtitle, or the first words. */
function shortTitle(title: string): string {
  if (title.length <= 28) return title;
  const head = title.split(/\s+(?:في|إلى|بشرح|شرح|وحواشي|ومعه|على|=|-)\s+/)[0].trim();
  const words = head.split(/\s+/);
  return words.length >= 2 && head.length <= 28 ? head : words.slice(0, 4).join(' ');
}

/** My Shelf: the last opened book as a green card: a standing book beside its title, place, resume and menu. */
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
    <section aria-labelledby="continue-reading-heading" className="flex h-full flex-col gap-3">
      {heading}
      <div
        dir="ltr"
        className="relative flex max-w-2xl gap-[15px] rounded-[22px] bg-[radial-gradient(circle_at_0_0,#3D6B57,transparent_70%),linear-gradient(#1D3328,#1D3328)] p-[13px] text-white shadow-[0_16px_28px_-20px_#1D3328] dark:shadow-none lg:flex-1 lg:rounded-[26px] lg:p-4"
      >
        {/* The book, standing at the side of the card */}
        <div className="aspect-[200/284] w-[104px] shrink-0 self-center drop-shadow-[5px_8px_9px_rgba(0,0,0,0.55)] max-[380px]:w-[88px] 2xl:w-[140px]">
          {catalogBook?.cover_image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={catalogBook.cover_image_url} alt="" className="h-full w-full rounded-[5px] object-cover" />
          ) : (
            <div aria-hidden="true" className="relative flex h-full w-full flex-col items-center justify-center gap-1.5 overflow-hidden rounded-[5px] bg-[linear-gradient(135deg,#94701F,#4B360F)] pl-[3px] pr-[12px]">
              <span className="absolute inset-y-0 right-[9px] w-[2px] bg-black/30" />
              <span className="absolute top-[6px] bottom-[6px] left-[6px] right-[15px] rounded-[3px] border-[1.5px] border-[#E9CD7E]" />
              <span className="h-2 w-2 shrink-0 rotate-45 border border-[#E9CD7E]" />
              <span lang="ar" dir="rtl" className="line-clamp-4 px-2 text-center font-[family-name:var(--font-ruqaa)] text-[14px] font-bold leading-[1.6] text-[#FFF3D0] max-[380px]:text-[12px] 2xl:text-[18px]">
                {shortTitle(title)}
              </span>
              <span className="h-2 w-2 shrink-0 rotate-45 border border-[#E9CD7E]" />
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col justify-between gap-2.5">
          <div dir="rtl" lang="ar" className="text-right font-card">
            <h3 className="line-clamp-2 text-[15px] font-bold leading-[1.6] text-[#FDF3D7]">{title}</h3>
            {author && <p className="truncate text-xs leading-[1.6] text-[#D8CFB8]">{author}</p>}
            <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11.5px] font-bold leading-[1.9] text-[#F0D68D]">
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

          <div dir={locale === 'ar' ? 'rtl' : 'ltr'}>
          <p className="mb-1.5 text-end text-xs text-[#C5D3CA]">{formatRelativeTime(book.openedAt, locale)}</p>
          <div className="flex items-center gap-2">
          <Link
            href={href}
            onPointerEnter={(e) => e.pointerType === 'mouse' && warmBookFromHref(href)}
            onPointerDown={() => warmBookFromHref(href)}
            className="flex h-[38px] flex-1 items-center justify-center gap-2 rounded-[13px] bg-[#E6CA7D] px-2 text-[13.5px] font-bold text-[#2B2413] lg:h-11"
          >
            <Play className="h-3.5 w-3.5 shrink-0 fill-current rtl:rotate-180" />
            <span className="truncate">{pick(locale, 'Resume reading', 'വായന തുടരുക', 'متابعة القراءة')}</span>
          </Link>
          <div ref={menuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-label={pick(locale, 'Recent book options', 'ഓപ്ഷനുകൾ', 'خيارات')}
              className="grid h-[38px] w-[38px] place-items-center rounded-[13px] bg-white/[0.09]"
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
        </div>
      </div>
    </section>
  );
}
