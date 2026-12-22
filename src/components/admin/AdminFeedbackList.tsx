'use client';

import React, { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { ChevronRight, ListFilter } from 'lucide-react';
import { AdminSheet } from '@/components/admin/AdminSheet';

export interface FilterLink {
  label: string;
  count?: number;
  href: string;
  active: boolean;
}

const subscribe = () => () => {};

/** "20 Dec, 17:57" in the viewer's own time; UTC until the page has hydrated, so server and browser agree. */
export function useLocalDate(): (iso: string, withTime?: boolean) => string {
  const local = useSyncExternalStore(subscribe, () => true, () => false);
  return (iso, withTime = false) => {
    const d = new Date(iso);
    const thisYear = d.getUTCFullYear() === new Date().getUTCFullYear();
    return d.toLocaleString('en-GB', {
      day: 'numeric',
      month: 'short',
      ...(thisYear ? {} : { year: 'numeric' }),
      ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
      ...(local ? {} : { timeZone: 'UTC' }),
    });
  };
}

/** True when the first letter is Arabic, so the line reads right to left */
export const isArabic = (s: string) => /^[^A-Za-z\u0D00-\u0D7F\u0600-\u06FF]*[\u0600-\u06FF]/.test(s);

/** Four status segments plus a filter button that opens a sheet of choices */
export function FeedbackFilterBar({
  segments,
  options,
  optionsTitle,
}: {
  segments: FilterLink[];
  options: FilterLink[];
  optionsTitle: string;
}) {
  const [open, setOpen] = useState(false);
  const filtered = options.some((o, i) => i > 0 && o.active);
  return (
    <>
      <div className="grid grid-cols-[repeat(4,minmax(0,1fr))_40px] gap-[3px] rounded-xl bg-[#f1ecdd] p-[3px]">
        {segments.map((s) => (
          <Link
            key={s.label}
            href={s.href}
            scroll={false}
            aria-current={s.active ? 'true' : undefined}
            className={`h-9 rounded-[9px] flex items-center justify-center text-xs whitespace-nowrap text-[#292929] ${
              s.active ? 'bg-white font-bold shadow-sm' : ''
            }`}
          >
            {s.label}
            {s.count ? ` ${s.count}` : ''}
          </Link>
        ))}
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Filter by ${optionsTitle.toLowerCase()}${filtered ? ', active' : ''}`}
          className={`h-9 rounded-[9px] flex items-center justify-center ${filtered ? 'bg-[#292929] text-white' : 'text-[#292929]'}`}
        >
          <ListFilter className="w-[18px] h-[18px]" />
        </button>
      </div>

      <AdminSheet open={open} onClose={() => setOpen(false)} title={optionsTitle}>
        <div className="space-y-2">
          {options.map((o) => (
            <Link
              key={o.href}
              href={o.href}
              scroll={false}
              onClick={() => setOpen(false)}
              aria-current={o.active ? 'true' : undefined}
              className={`flex items-center justify-between gap-3 p-3 rounded-xl border bg-white text-sm text-[#292929] ${
                o.active ? 'border-[#292929] font-bold' : 'border-[#E8E3D6]'
              }`}
            >
              <bdi className={`min-w-0 break-words ${isArabic(o.label) ? 'font-classical text-base' : ''}`}>{o.label}</bdi>
              {o.count !== undefined && <span className="shrink-0 text-[#777777]">{o.count}</span>}
            </Link>
          ))}
        </div>
      </AdminSheet>
    </>
  );
}

export function FeedbackEmpty({ children }: { children: React.ReactNode }) {
  return <p className="text-center text-sm text-[#777777] px-5 py-12">{children}</p>;
}

/** One line of either list: status dot, main text, small line, chevron */
export function FeedbackRow({
  dot,
  status,
  arabic,
  main,
  small,
  onClick,
}: {
  dot: string;
  status: string;
  arabic: boolean;
  main: React.ReactNode;
  small: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="grid grid-cols-[8px_minmax(0,1fr)_auto] gap-2.5 items-center w-full px-3 lg:px-4 py-[7px] lg:py-2.5 text-start hover:bg-[#F7F0DE]/40 transition-colors"
    >
      <span role="img" aria-label={status} title={status} className={`w-2 h-2 rounded-full ${dot}`} />
      <span className="min-w-0">
        <span
          dir={arabic ? 'rtl' : 'ltr'}
          className={`block truncate text-[#292929] ${
            arabic ? 'font-classical text-[17px] leading-[1.7] text-right lg:text-left' : 'text-[13.5px] leading-[1.8] text-left'
          }`}
        >
          {main}
        </span>
        <span className="block truncate text-[11.5px] text-[#777777]">{small}</span>
      </span>
      <ChevronRight aria-hidden className="w-4 h-4 text-[#777777]" />
    </button>
  );
}

export const listClass = 'rounded-[14px] border border-[#E8E3D6] bg-white overflow-hidden divide-y divide-[#E8E3D6]';
export const sheetButtonClass =
  'flex-1 h-11 px-3 rounded-xl border text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50';
