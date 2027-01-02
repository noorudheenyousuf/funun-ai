'use client';

import React from 'react';
import Link from 'next/link';
import type { BookDetailVolume } from '@/components/book/types';
import { pick } from '@/lib/i18n/locale';
import { useUI } from '@/components/layout/UIProvider';

interface VolumeGridProps {
  slug: string;
  volumes: BookDetailVolume[];
  currentVolumeNumber?: number | null;
}

export function VolumeGrid({
  slug,
  volumes,
  currentVolumeNumber,
}: VolumeGridProps) {
  const { locale } = useUI();
  if (volumes.length === 0) {
    return (
      <p className="text-xs text-muted-foreground py-4 text-center">
        {pick(locale, 'Volume breakdown is not available for this book yet.', 'വാല്യങ്ങളുടെ വിവരം ലഭ്യമല്ല.', 'بيانات المجلدات غير متوفرة بعد.')}
      </p>
    );
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 2xl:grid-cols-3 gap-2.5">
      {volumes.map((vol) => {
        const isCurrent = currentVolumeNumber === vol.volume_number;
        const targetPage = vol.start_page && vol.start_page > 0 ? vol.start_page : 1;
        const hasRange =
          typeof vol.start_page === 'number' &&
          typeof vol.end_page === 'number' &&
          vol.end_page >= vol.start_page;

        return (
          <Link
            key={vol.volume_number}
            href={`/read/${slug}/${targetPage}`}
            data-haptic="selection"
            className={`folio flex items-center gap-2.5 min-w-0 rounded-[18px] border p-2.5 transition-colors ${
              isCurrent ? 'border-[#8C6B1F] bg-[#8C6B1F]/12' : 'border-border bg-surface hover:border-[#8C6B1F]/70'
            }`}
          >
            <span dir="rtl" className="grid w-10 h-10 shrink-0 place-items-center rounded-[13px] bg-primary-soft font-arabic text-[15px] font-semibold text-primary-strong">
              <span>
                ج <bdi>{vol.volume_number}</bdi>
              </span>
            </span>
            <span className="min-w-0 flex-1">
              {hasRange ? (
                <b className="block truncate text-[13.5px] text-foreground tabular-nums">
                  <bdi dir="ltr">
                    {vol.start_page}–{vol.end_page}
                  </bdi>
                </b>
              ) : (
                <b className="block truncate text-[13.5px] text-foreground">
                  {pick(locale, 'Open volume', 'തുറക്കുക', 'فتح المجلد')}
                </b>
              )}
              {vol.title_ar && (
                <span dir="rtl" lang="ar" className="block truncate text-start font-arabic text-[11px] text-muted-foreground">
                  {vol.title_ar}
                </span>
              )}
              <span className="block truncate text-xs text-muted-foreground">
                {isCurrent
                  ? pick(locale, 'Reading now', 'ഇപ്പോൾ വായിക്കുന്നു', 'تقرؤه الآن')
                  : vol.total_pages
                    ? pick(locale, `${vol.total_pages} pages`, `${vol.total_pages} പേജ്`, `${vol.total_pages} ص`)
                    : null}
              </span>
            </span>
          </Link>
        );
      })}
    </div>
  );
}
