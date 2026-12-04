'use client';

import React from 'react';
import { Moon, Sun, Languages } from 'lucide-react';
import { useUI } from './UIProvider';

export function ThemeAndDirectionControls() {
  const { resolvedTheme, locale, toggleTheme, toggleLocale, dict } = useUI();

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={toggleLocale}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-border bg-surface hover:border-primary/50 text-xs font-semibold text-foreground transition-colors"
        title={locale === 'en' ? dict.nav.switchToArabic : dict.nav.switchToEnglish}
      >
        <Languages className="w-3.5 h-3.5 text-primary" />
        <span>{locale === 'en' ? 'العربية' : 'English'}</span>
      </button>

      <button
        type="button"
        onClick={toggleTheme}
        className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-border bg-surface hover:border-primary/50 text-foreground transition-colors"
        title={dict.nav.toggleTheme}
        aria-label={dict.nav.toggleTheme}
      >
        {resolvedTheme === 'dark' ? (
          <Sun className="w-4 h-4 text-primary" />
        ) : (
          <Moon className="w-4 h-4 text-foreground" />
        )}
      </button>
    </div>
  );
}
