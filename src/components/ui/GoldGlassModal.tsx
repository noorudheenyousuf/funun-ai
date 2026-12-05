'use client';

import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

interface GoldGlassModalProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  icon?: React.ReactNode;
  children: React.ReactNode;
  maxWidthClass?: string;
}

export function GoldGlassModal({
  open,
  onClose,
  title,
  icon,
  children,
  maxWidthClass = 'max-w-sm',
}: GoldGlassModalProps) {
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        onClick={onClose}
        className={`fixed inset-0 bg-black/40 backdrop-blur-[3px] ${
          closing ? 'animate-gold-backdrop-out' : 'animate-gold-backdrop-in'
        }`}
      />

      <div
        className={`relative z-10 w-full ${maxWidthClass} rounded-2xl gold-glass-surface overflow-hidden ${
          closing ? 'animate-gold-glass-out' : 'animate-gold-glass-in'
        }`}
      >
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 gold-glass-header">
          <div className="flex items-center gap-2 text-sm font-bold min-w-0 flex-1 overflow-hidden">
            {icon && <span className="shrink-0">{icon}</span>}
            <div className="min-w-0 flex-1 truncate">{title}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-xl hover:bg-[#C49A3A]/20 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 sm:p-4">{children}</div>
      </div>
    </div>
  );
}
