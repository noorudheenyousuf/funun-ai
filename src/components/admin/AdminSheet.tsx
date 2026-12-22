'use client';

import React, { useEffect, useState } from 'react';

// Two sheets overlap for a moment when one opens the next, so count them: the page scrolls again
// only when the last one is gone. (Saving and restoring the old value left the page locked.)
let openSheets = 0;
function lockPageScroll(): () => void {
  if (++openSheets === 1) document.body.style.overflow = 'hidden';
  return () => {
    if (--openSheets === 0) document.body.style.overflow = '';
  };
}

/**
 * Bottom sheet on phones, centred dialog from sm up. Sits above the admin bottom bar.
 * Closes on Escape, a tap outside, or onClose.
 */
export function AdminSheet({
  open,
  onClose,
  title,
  wide = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  /** Roomier dialog on desktop, for long text or many choices */
  wide?: boolean;
  children: React.ReactNode;
}) {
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
      const t = setTimeout(() => {
        setRendered(false);
        setClosing(false);
      }, 180);
      return () => clearTimeout(t);
    }
  }, [open, rendered]);

  useEffect(() => {
    if (!rendered) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rendered, onClose]);

  useEffect(() => {
    if (!rendered) return;
    return lockPageScroll();
  }, [rendered]);

  if (!rendered) return null;

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[1200] flex items-end sm:items-center justify-center sm:p-4">
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-black/40 transition-opacity duration-200 ${closing ? 'opacity-0' : 'opacity-100'}`}
      />
      <div
        className={`relative w-full sm:max-w-md ${wide ? 'lg:max-w-3xl' : ''} min-w-0 max-h-[88vh] overflow-y-auto overflow-x-hidden bg-[#FCFBF7] rounded-t-[1.75rem] sm:rounded-3xl px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] lg:p-6 shadow-2xl transition-all duration-200 motion-reduce:transition-none ${
          closing ? 'translate-y-6 opacity-0' : 'translate-y-0 opacity-100'
        } admin-sheet-in`}
      >
        <span aria-hidden className="block w-10 h-1 rounded-full bg-[#d8d1bd] mx-auto mb-3 sm:hidden" />
        {title && <h2 className="text-base font-bold text-[#292929] mb-3 break-words">{title}</h2>}
        {children}
      </div>
    </div>
  );
}
