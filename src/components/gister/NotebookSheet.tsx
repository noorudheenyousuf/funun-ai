'use client';

import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

/** Sheet from the bottom on phones, centred dialog from sm up. Follows the app theme. */
export function NotebookSheet({
  title,
  onClose,
  tall = false,
  footer,
  children,
}: {
  title: React.ReactNode;
  onClose: () => void;
  tall?: boolean;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[1200] flex items-end sm:items-center justify-center sm:p-4 print:hidden">
      <div onClick={onClose} className="absolute inset-0 bg-black/50" />
      <div
        className={`relative w-full sm:max-w-lg bg-background text-foreground border border-border rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[92dvh] ${
          tall ? 'h-[92dvh] sm:h-[80dvh]' : ''
        }`}
      >
        <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3 shrink-0">
          <h2 dir="auto" className="text-base font-bold min-w-0 truncate">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 rounded-full bg-muted flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{children}</div>
        {footer && (
          <div className="shrink-0 border-t border-border px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>
        )}
      </div>
    </div>
  );
}
