'use client';

import React from 'react';
import type { BookDetailData } from '@/components/book/types';
import { pick } from '@/lib/i18n/locale';
import { useUI } from '@/components/layout/UIProvider';

interface BookStatsProps {
  book: BookDetailData;
}

export function BookStats({ book }: BookStatsProps) {
  const { locale } = useUI();
  const languageLabels: Record<string, string> = {
    ar: 'العربية',
    en: 'English',
    multilingual: pick(locale, 'Multi', 'പലത്', 'متعدد'),
  };
  const cells: Array<{ label: string; value: React.ReactNode }> = [];

  if (book.totalVolumes > 0) {
    cells.push({
      label: pick(locale, 'Volumes', 'വാല്യം', 'المجلدات'),
      value: <bdi>{book.totalVolumes}</bdi>,
    });
  }

  if (typeof book.totalPages === 'number' && book.totalPages > 0) {
    cells.push({
      label: pick(locale, 'Pages', 'പേജ്', 'الصفحات'),
      value: <bdi>{book.totalPages.toLocaleString()}</bdi>,
    });
  }

  if (book.author?.death_year_hijri && !book.author.name_ar) {
    cells.push({
      label: pick(locale, 'Died', 'വഫാത്ത്', 'وفاة المؤلف'),
      value: (
        <span dir="rtl" className="font-arabic">
          <bdi>{book.author.death_year_hijri}</bdi> هـ
        </span>
      ),
    });
  }

  if (book.language) {
    cells.push({
      label: pick(locale, 'Language', 'ഭാഷ', 'اللغة'),
      value: languageLabels[book.language] || book.language.toUpperCase(),
    });
  }

  if (cells.length === 0) return null;

  return (
    <section aria-label={pick(locale, 'Book statistics', 'കിതാബിന്റെ വിവരങ്ങൾ', 'بيانات الكتاب')} className="w-full">
      <div
        className="grid divide-x rtl:divide-x-reverse divide-border"
        style={{ gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))` }}
      >
        {cells.map((cell) => (
          <div key={cell.label} className="px-2 text-center space-y-0.5">
            <div className="text-[17px] md:max-lg:text-sm font-bold text-foreground truncate">
              {cell.value}
            </div>
            <div className="text-[11px] font-medium text-muted-foreground truncate">
              {cell.label}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
