'use client';

import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { pick } from '@/lib/i18n/locale';
import { useUI } from '@/components/layout/UIProvider';

// Written out in full: Tailwind only generates classes it can read in the source
const SM_WIDTH = {
  'max-w-sm': 'sm:max-w-sm',
  'max-w-md': 'sm:max-w-md',
  'max-w-lg': 'sm:max-w-lg',
  'max-w-2xl': 'sm:max-w-2xl',
} as const;

interface GoldGlassModalProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  icon?: React.ReactNode;
  children: React.ReactNode;
  maxWidthClass?: keyof typeof SM_WIDTH;
}

export function GoldGlassModal({
  open,
  onClose,
  title,
  icon,
  children,
  maxWidthClass = 'max-w-sm',
}: GoldGlassModalProps) {
  const { locale } = useUI();
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
      return;
    }
    if (rendered) {
      setClosing(true);
      const timer = setTimeout(() => {
        setRendered(false);
        setClosing(false);
      }, 160);
      return () => clearTimeout(timer);
    }
  }, [open, rendered]);

  useEffect(() => {
    if (!rendered) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rendered, onClose]);

  if (!rendered) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
    >
      <div
        onClick={onClose}
        className={`fixed inset-0 bg-black/45 backdrop-blur-[2px] ${
          closing ? 'animate-gold-backdrop-out' : 'animate-gold-backdrop-in'
        }`}
      />

      <div
        className={`relative z-10 w-full ${SM_WIDTH[maxWidthClass]} rounded-t-3xl sm:rounded-3xl bg-[#FFFDF7] dark:bg-[#1E1E1E] border border-[#E8DFC8] dark:border-[#383838] shadow-2xl overflow-hidden max-h-[85dvh] flex flex-col ${
          closing ? 'animate-gold-sheet-out' : 'animate-gold-sheet-in'
        }`}
      >
        {/* Top Drag Handle (Mobile) */}
        <div className="flex justify-center pt-2.5 pb-1 shrink-0 sm:hidden">
          <span className="w-10 h-1 rounded-full bg-[#D5C9A8] dark:bg-[#4A4A4A]" />
        </div>

        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[#E8DFC8]/70 dark:border-[#383838] shrink-0">
          <div className="flex items-center gap-2 text-sm font-bold text-[#171717] dark:text-[#F5F5F5] min-w-0 flex-1 overflow-hidden">
            {icon && <span className="shrink-0">{icon}</span>}
            <div className="min-w-0 flex-1 truncate">{title}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={pick(locale, 'Close', 'അടയ്ക്കുക', 'إغلاق')}
            className="p-1.5 rounded-xl hover:bg-[#C49A3A]/15 text-[#737373] hover:text-[#171717] dark:text-[#A3A3A3] dark:hover:text-white transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>
  );
}
