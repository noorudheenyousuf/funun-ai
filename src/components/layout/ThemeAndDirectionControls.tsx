'use client';

import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { LanguageMenu } from './LanguageMenu';
import { useUI } from './UIProvider';

export function ThemeAndDirectionControls() {
  const { resolvedTheme, toggleTheme, dict } = useUI();

  return (
    <div className="flex items-center gap-2">
      <LanguageMenu />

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
