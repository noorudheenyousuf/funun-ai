'use client';

import React from 'react';
import { Moon, Sun, Languages } from 'lucide-react';
import { useUI } from './UIProvider';

export function ThemeAndDirectionControls() {
  const { theme, toggleTheme, direction, toggleDirection } = useUI();

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={toggleDirection}
        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-foreground hover:border-primary/50 hover:text-primary transition-colors"
        title="Switch Interface Direction (العربية RTL / English LTR)"
      >
        <Languages className="w-3.5 h-3.5 text-primary" />
        <span className="font-arabic">{direction === 'rtl' ? 'English (LTR)' : 'العربية (RTL)'}</span>
      </button>

      <button
        type="button"
        onClick={toggleTheme}
        className="inline-flex items-center justify-center rounded-lg border border-border bg-surface p-2 text-foreground hover:border-primary/50 hover:text-primary transition-colors"
        aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        title={theme === 'dark' ? 'Light Mode (الوضع النهاري)' : 'Dark Mode (الوضع الليلي)'}
      >
        {theme === 'dark' ? (
          <Sun className="w-4 h-4 text-amber-400" />
        ) : (
          <Moon className="w-4 h-4 text-primary" />
        )}
      </button>
    </div>
  );
}
