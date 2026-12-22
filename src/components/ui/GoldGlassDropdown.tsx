'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';
import { useUI } from '@/components/layout/UIProvider';
import { pick } from '@/lib/i18n/locale';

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
  modalTitle?: string;
  name?: string;
  icon?: React.ReactNode;
  className?: string;
  buttonClassName?: string;
  menuAlign?: 'start' | 'end';
  variant?: 'modal' | 'popover';
  /** Modal variant only: adds a search box. The first option ("all") is always kept. */
  searchable?: boolean;
  searchPlaceholder?: string;
  matchOption?: (query: string, option: GoldGlassOption<T>) => boolean;
}

const SEARCH_RESULT_LIMIT = 100;

export function GoldGlassDropdown<T extends string = string>({
  options,
  value,
  onChange,
  ariaLabel,
  modalTitle,
  name,
  icon,
  className = '',
  buttonClassName = '',
  menuAlign = 'start',
  variant = 'modal',
  searchable = false,
  searchPlaceholder,
  matchOption,
}: GoldGlassDropdownProps<T>) {
  const { locale } = useUI();
  const searchHint = searchPlaceholder ?? pick(locale, 'Search...', 'തിരയൂ...', 'بحث...');
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [closing, setClosing] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const selected = options.find((opt) => opt.value === value) || options[0];

  const closePopover = () => {
    if (!open || closing) return;
    setClosing(true);
    setTimeout(() => {
      setOpen(false);
      setClosing(false);
    }, 150);
  };

  useEffect(() => {
    if (variant !== 'popover' || !open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        closePopover();
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePopover();
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant, open, closing]);

  const q = query.trim().toLowerCase();
  const modalOptions =
    searchable && variant === 'modal'
      ? [
          ...options.slice(0, 1),
          ...options
            .slice(1)
            .filter((opt) =>
              !q
                ? true
                : matchOption
                  ? matchOption(q, opt)
                  : opt.label.toLowerCase().includes(q)
            )
            .slice(0, SEARCH_RESULT_LIMIT),
        ]
      : options;

  const handleToggle = () => {
    if (variant === 'popover') {
      if (open) closePopover();
      else setOpen(true);
    } else {
      setOpen(true);
    }
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {name && <input type="hidden" name={name} value={value} />}
      <button
        type="button"
        aria-haspopup={variant === 'popover' ? 'listbox' : 'dialog'}
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={handleToggle}
        className={`w-full inline-flex items-center justify-between gap-2 rounded-xl border border-[#C49A3A]/35 bg-background/90 hover:border-[#C49A3A] px-3 py-2 text-xs font-medium text-foreground transition-colors ${buttonClassName}`}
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

      {variant === 'popover' && open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className={`absolute z-50 mt-1.5 min-w-full w-full rounded-2xl gold-glass-surface p-1.5 space-y-1 ${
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
                  closePopover();
                }}
                className={`w-full text-start rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs ${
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

      {variant === 'modal' && (
        <GoldGlassModal
          open={open}
          onClose={() => {
            setOpen(false);
            setQuery('');
          }}
          title={modalTitle || ariaLabel || pick(locale, 'Select', 'തിരഞ്ഞെടുക്കുക', 'اختر')}
          icon={icon}
        >
          {searchable && (
            <div className="flex items-center gap-2 rounded-xl border border-[#C49A3A]/35 bg-background/90 px-3 h-11 mb-3 focus-within:border-[#C49A3A]">
              <Search className="w-4 h-4 text-primary shrink-0" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchHint}
                aria-label={searchHint}
                className="flex-1 min-w-0 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
            </div>
          )}
          <div role="listbox" aria-label={ariaLabel} className="space-y-2 max-h-[60dvh] overflow-y-auto">
            {modalOptions.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                    setQuery('');
                  }}
                  className={`w-full text-start rounded-xl px-4 py-3 min-h-[44px] flex items-center justify-between gap-3 text-sm transition-colors ${
                    isSelected ? 'gold-glass-item-active font-semibold' : 'gold-glass-item'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate">{opt.label}</div>
                    {opt.description && (
                      <div className="text-xs opacity-75 truncate">{opt.description}</div>
                    )}
                  </div>
                  {isSelected && <Check className="w-4 h-4 text-primary-strong shrink-0" />}
                </button>
              );
            })}
          </div>
        </GoldGlassModal>
      )}
    </div>
  );
}
