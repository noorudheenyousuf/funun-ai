'use client';

import React from 'react';
import { Languages } from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { isLocale, LOCALE_OPTIONS, pick } from '@/lib/i18n/locale';

/** Compact language picker for the signed-out pages (login, register, forgot password). */
export function LanguageMenu({ className = '' }: { className?: string }) {
  const { locale, setLocale } = useUI();

  return (
    <label
      className={`inline-flex items-center gap-1.5 h-9 ps-2.5 pe-1.5 rounded-xl border text-xs font-semibold transition-colors ${
        className || 'border-border bg-surface hover:border-primary/50 text-foreground'
      }`}
    >
      <Languages className="w-3.5 h-3.5 shrink-0" />
      <select
        value={locale}
        onChange={(e) => {
          if (isLocale(e.target.value)) setLocale(e.target.value);
        }}
        aria-label={pick(locale, 'App language', 'ആപ്പിന്റെ ഭാഷ', 'لغة التطبيق')}
        className="bg-transparent text-inherit focus:outline-none cursor-pointer"
      >
        {LOCALE_OPTIONS.map((o) => (
          <option key={o.id} value={o.id} lang={o.id} className="bg-surface text-foreground">
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
