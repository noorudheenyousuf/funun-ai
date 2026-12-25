'use client';

import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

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
  subtitle,
  wide = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  /** Gives the sheet a gold header with this line under the title and a close button */
  subtitle?: string;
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
        className={`relative w-full sm:max-w-md ${wide ? 'lg:max-w-3xl' : ''} min-w-0 max-h-[88vh] overflow-y-auto overflow-x-hidden bg-[#FCFBF7] rounded-t-[1.75rem] sm:rounded-3xl ${
          subtitle ? '' : 'px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] lg:p-6'
        } shadow-2xl transition-all duration-200 motion-reduce:transition-none ${
          closing ? 'translate-y-6 opacity-0' : 'translate-y-0 opacity-100'
        } admin-sheet-in`}
      >
        {subtitle ? (
          <>
            <div className="bg-[radial-gradient(circle_at_90%_0%,rgba(255,255,255,0.22),transparent_55%),linear-gradient(160deg,#C9A24A,#B8922E_60%,#8A6A1C)] text-white px-5 pt-3.5 pb-11 sm:pt-5">
              <span aria-hidden className="block w-10 h-[5px] rounded-full bg-white/55 mx-auto mb-3.5 sm:hidden" />
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-xl font-extrabold leading-tight break-words">{title}</h2>
                  <p className="text-xs mt-1 text-white/90">{subtitle}</p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close"
                  className="w-10 h-10 shrink-0 rounded-xl bg-white/20 hover:bg-white/30 grid place-items-center transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            {/* pulled up so the first card sits half on the gold */}
            <div className="relative -mt-7 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{children}</div>
          </>
        ) : (
          <>
            <span aria-hidden className="block w-10 h-1 rounded-full bg-[#d8d1bd] mx-auto mb-3 sm:hidden" />
            {title && <h2 className="text-base font-bold text-[#292929] mb-3 break-words">{title}</h2>}
            {children}
          </>
        )}
      </div>
    </div>
  );
}
