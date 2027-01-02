'use client';

import React from 'react';
import { Sun } from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';

export function AuthThemeButton() {
  const { toggleTheme, dict } = useUI();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={dict.nav.toggleTheme}
      title={dict.nav.toggleTheme}
      className="w-9 h-9 rounded-xl border border-white/30 bg-white/15 hover:bg-white/25 flex items-center justify-center text-white dark:border-[#332F24] dark:bg-[#2A261C] dark:hover:border-[#DCB95F] dark:text-[#F3EDDD] transition-colors"
    >
      <Sun className="w-4 h-4 text-white dark:text-[#E8CB7C]" />
    </button>
  );
}
