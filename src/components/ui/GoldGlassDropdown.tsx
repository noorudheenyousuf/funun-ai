'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface GoldGlassOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
}

interface GoldGlassDropdownProps<T extends string = string> {
  options: Array<GoldGlassOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  icon?: React.ReactNode;
  className?: string;
  menuAlign?: 'start' | 'end';
}

export function GoldGlassDropdown<T extends string = string>({
  options,
  value,
  onChange,
  ariaLabel,
  icon,
  className = '',
  menuAlign = 'start',
}: GoldGlassDropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const selected = options.find((opt) => opt.value === value) || options[0];

  const closeMenu = () => {
    if (!open || closing) return;
    setClosing(true);
    setTimeout(() => {
      setOpen(false);
      setClosing(false);
    }, 150);
  };

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        closeMenu();
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu();
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, closing]);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => (open ? closeMenu() : setOpen(true))}
        className="w-full inline-flex items-center justify-between gap-2 rounded-xl border border-[#C49A3A]/35 bg-background/90 hover:border-[#C49A3A] px-3 py-2 text-xs font-medium text-foreground transition-colors"
      >
        <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
          {icon}
          <span className="truncate">{selected?.label}</span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-primary shrink-0 transition-transform duration-150 ${
            open && !closing ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className={`absolute z-50 mt-1.5 min-w-full w-max max-w-[280px] rounded-2xl gold-glass-surface p-1.5 space-y-1 ${
            menuAlign === 'end' ? 'end-0' : 'start-0'
          } ${closing ? 'animate-gold-glass-out' : 'animate-gold-glass-in'}`}
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  closeMenu();
                }}
                className={`w-full text-start rounded-xl px-3 py-2 flex items-center justify-between gap-3 text-xs ${
                  isSelected ? 'gold-glass-item-active font-semibold' : 'gold-glass-item'
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate">{opt.label}</div>
                  {opt.description && (
                    <div className="text-[11px] opacity-75 truncate">{opt.description}</div>
                  )}
                </div>
                {isSelected && <Check className="w-3.5 h-3.5 text-primary-strong shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
