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

/** My Shelf: the last opened book as a green card with a drawn book and its position. */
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
  const stats = [
    book.volume_label && {
      label: pick(locale, 'Volume · الجزء', 'വാല്യം · الجزء', 'الجزء'),
      value: book.volume_label,
    },
    { label: pick(locale, 'Page · الصفحة', 'പേജ് · الصفحة', 'الصفحة'), value: String(book.page_number || 1) },
  ].filter((s): s is { label: string; value: string } => Boolean(s));

  return (
    <section aria-labelledby="continue-reading-heading" className="space-y-3">
      {heading}
      <div
        dir="ltr"
        className="m-now relative max-w-2xl rounded-[30px] border border-[#E3C473]/35 bg-[radial-gradient(circle_at_15%_0,#3B7D63,transparent_55%),linear-gradient(155deg,#1F4D3A,#0D241A)] p-4 text-[#F8F0D4] shadow-[0_18px_36px_rgba(13,36,26,0.3)] dark:shadow-none"
      >
        <div className="m-now-top flex gap-4">
          {catalogBook?.cover_image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={catalogBook.cover_image_url}
              alt=""
              className="m-now-cover h-[146px] w-[100px] shrink-0 -rotate-[4deg] rounded-[5px_12px_12px_5px] object-cover shadow-[8px_10px_18px_rgba(0,0,0,0.4)]"
            />
          ) : (
            <div
              aria-hidden="true"
              dir="rtl"
              lang="ar"
              className="m-now-cover flex h-[146px] w-[100px] shrink-0 -rotate-[4deg] flex-col items-center justify-center gap-1 overflow-hidden rounded-[5px_12px_12px_5px] bg-[linear-gradient(90deg,#7A5C1C_0_9px,#E3C473_9px_11px,#B89443_11px,#D9B866)] pl-3.5 pr-1.5 text-center font-card text-[#1D2E22] shadow-[8px_10px_18px_rgba(0,0,0,0.4)]"
            >
              <span className="font-arabic text-base leading-none">۞</span>
              <span className="line-clamp-3 text-[17px] font-bold leading-[1.5]">{shortTitle(title)}</span>
              {author && <span className="line-clamp-1 text-[11px] leading-[1.6]">{author}</span>}
            </div>
          )}

          <div className="flex min-w-0 flex-1 flex-col">
            <div dir={locale === 'ar' ? 'rtl' : 'ltr'} className="m-now-when flex items-center justify-between gap-2 text-xs">
              <span className="flex min-w-0 items-center gap-2 text-[#F8F0D4]/85">
                <span aria-hidden="true" className="h-[7px] w-[7px] shrink-0 rounded-full bg-[#6EE7A8] ring-4 ring-[#6EE7A8]/20" />
                <span className="truncate">{formatRelativeTime(book.openedAt, locale)}</span>
              </span>
              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((v) => !v)}
                  aria-expanded={menuOpen}
                  aria-label={pick(locale, 'Recent book options', 'ഓപ്ഷനുകൾ', 'خيارات')}
                  className="-my-2 -me-2 flex h-10 w-10 items-center justify-center rounded-xl"
                >
                  <MoreHorizontal className="h-5 w-5" />
                </button>
                {menuOpen && (
                  <div className="absolute end-0 top-full z-20 mt-1 w-52 rounded-2xl border border-border bg-surface p-1.5 text-[13px] font-semibold text-foreground shadow-lg">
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
            <div dir="rtl" lang="ar" className="m-now-title mt-1.5 text-right font-card">
              <h3 className="line-clamp-3 text-[19px] font-bold leading-[1.7]">{title}</h3>
              {author && <p className="truncate text-[15px] leading-[1.7] text-[#F8F0D4]/75 v2:![font-family:var(--font-readex),var(--font-ibm-arabic),sans-serif]">{author}</p>}
            </div>
          </div>
        </div>

        <dl
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          className="mb-3.5 mt-4 flex divide-x divide-white/10 rounded-[18px] bg-white/[0.07] py-2.5 text-center rtl:divide-x-reverse"
        >
          {stats.map((s) => (
            <div key={s.label} className="min-w-0 flex-1 px-1.5">
              <dt className="text-[11px] leading-normal text-[#F8F0D4]/75">{s.label}</dt>
              <dd className="truncate text-[21px] font-bold leading-[1.6] text-[#ECD48D]">
                <bdi>{s.value}</bdi>
              </dd>
            </div>
          ))}
          {discipline && (
            <div className="min-w-0 flex-[1.4] px-1.5">
              <dt className="text-[11px] leading-normal text-[#F8F0D4]/75">{pick(locale, 'Discipline', 'ഫന്ന്', 'الفن')}</dt>
              <dd lang="ar" dir="rtl" className="truncate font-card text-base font-bold leading-[2.1] text-[#ECD48D]">
                {discipline}
              </dd>
            </div>
          )}
        </dl>

        <Link
          href={href}
          onPointerEnter={(e) => e.pointerType === 'mouse' && warmBookFromHref(href)}
          onPointerDown={() => warmBookFromHref(href)}
          className="m-now-go flex min-h-[50px] items-center justify-center gap-2.5 rounded-[18px] bg-gradient-to-br from-[#F0D68C] to-[#C7A14A] text-[15px] font-extrabold text-[#22190A]"
        >
          <Play className="h-4 w-4 fill-current rtl:rotate-180" />
          <span>{pick(locale, 'Resume reading', 'വായന തുടരുക', 'متابعة القراءة')}</span>
        </Link>
      </div>
    </section>
  );
}
