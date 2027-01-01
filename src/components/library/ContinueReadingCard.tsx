'use client';

import React from 'react';
import Link from 'next/link';
import { useUI } from '@/components/layout/UIProvider';
import { pick } from '@/lib/i18n/locale';
import { warmBookFromHref } from '@/lib/library/warmBook';
import type { RecentBookEntry } from '@/components/home/RecentBooksSection';

const STEPS = 8;

/** The Library's "Continue reading" ticket: page number on the stub, progress through the whole book. */
export function ContinueReadingCard({ book }: { book: RecentBookEntry }) {
  const { locale } = useUI();
  const page = book.page_number || 1;
  const href = `/read/${book.slug}/${page}`;
  // Entries saved before total_pages was recorded have no bar until the book is opened again.
  const percent = book.total_pages
    ? Math.min(100, Math.max(1, Math.round((page / book.total_pages) * 100)))
    : null;
  const digits = String(page).length;

  return (
    <Link
      href={href}
      dir="ltr"
      onPointerEnter={(e) => e.pointerType === 'mouse' && warmBookFromHref(href)}
      onPointerDown={() => warmBookFromHref(href)}
      className="m-ticket group flex max-w-2xl rounded-3xl border border-[#e8dfc4] dark:border-border bg-surface shadow-[0_6px_20px_rgba(90,70,20,0.08)] dark:shadow-none"
    >
      <div
        dir="rtl"
        lang="ar"
        className="m-ticket-stub relative w-24 shrink-0 flex flex-col items-center justify-center rounded-l-[23px] border-r-[3px] border-dashed border-background bg-gradient-to-br from-[#C49A3A] to-[#84611B] px-1.5 font-card text-[#FFFDF7]"
      >
        {/* Ticket notches, in the page colour */}
        <span aria-hidden="true" className="absolute -right-[11px] -top-2.5 w-5 h-5 rounded-full bg-background" />
        <span aria-hidden="true" className="absolute -right-[11px] -bottom-2.5 w-5 h-5 rounded-full bg-background" />
        <span className="text-sm leading-normal">الصفحة</span>
        <span
          className={`font-sans font-extrabold leading-tight tabular-nums ${
            digits <= 2 ? 'text-[46px]' : digits === 3 ? 'text-[38px]' : digits === 4 ? 'text-[30px]' : 'text-2xl'
          }`}
        >
          {page}
        </span>
        {book.volume_label && (
          <span className="mt-1.5 max-w-full truncate rounded-full bg-black/20 px-3 text-sm leading-[1.8]">
            الجزء <bdi>{book.volume_label}</bdi>
          </span>
        )}
      </div>

      <div dir="rtl" lang="ar" className="flex-1 min-w-0 flex flex-col p-4 text-right font-card">
        <h3 className="text-[19px] font-bold leading-[1.7] text-foreground line-clamp-2">{book.title_ar}</h3>
        {book.author_name_ar && (
          <p className="text-base leading-[1.7] text-muted-foreground truncate v2:![font-family:var(--font-readex),var(--font-ibm-arabic),sans-serif] v2:text-[15px]">{book.author_name_ar}</p>
        )}
        {percent !== null && (
          <div
            role="progressbar"
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-2.5 flex gap-1"
          >
            {/* Fills from the right, like the pages of an Arabic book */}
            {Array.from({ length: STEPS }, (_, i) => (
              <span key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#F5EEDB] dark:bg-muted">
                <span
                  className="block h-full bg-[#C49A3A]"
                  style={{ width: `${Math.min(1, Math.max(0, (percent / 100) * STEPS - i)) * 100}%` }}
                />
              </span>
            ))}
          </div>
        )}
        {/* The button speaks the app language; the rest of the ticket is the book's Arabic */}
        <span
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          lang={locale}
          className="m-ticket-go mt-3 block rounded-full bg-[#1F4D3A] py-1.5 text-center text-[15px] font-bold leading-[1.8] text-[#F6EECF] transition-colors group-hover:bg-[#286349]">
          {pick(locale, 'Resume reading →', 'വായന തുടരുക →', 'متابعة القراءة ←')}
        </span>
      </div>
    </Link>
  );
}
