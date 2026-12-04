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
      className="w-9 h-9 rounded-xl border border-[#292929]/20 bg-[#FFFDF7]/35 hover:bg-[#FFFDF7]/60 flex items-center justify-center text-[#292929] dark:border-[#383838] dark:bg-[#292929] dark:hover:border-[#C49A3A] dark:text-[#F5F5F5] transition-colors"
    >
      <Sun className="w-4 h-4 text-[#292929] dark:text-[#E8D5A5]" />
    </button>
  );
}
