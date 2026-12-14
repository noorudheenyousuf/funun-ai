'use client';

import React, { useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';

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
}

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
}: GoldGlassDropdownProps<T>) {
  const [open, setOpen] = useState(false);

  const selected = options.find((opt) => opt.value === value) || options[0];

  return (
    <div className={`relative ${className}`}>
      {name && <input type="hidden" name={name} value={value} />}
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen(true)}
        className={`w-full inline-flex items-center justify-between gap-2 rounded-xl border border-[#C49A3A]/35 bg-background/90 hover:border-[#C49A3A] px-3 py-2 text-xs font-medium text-foreground transition-colors ${buttonClassName}`}
      >
        <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
          {icon}
          <span className="truncate">{selected?.label}</span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-primary shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      <GoldGlassModal
        open={open}
        onClose={() => setOpen(false)}
        title={modalTitle || ariaLabel || 'Select'}
        icon={icon}
      >
        <div role="listbox" aria-label={ariaLabel} className="space-y-2 max-h-[60dvh] overflow-y-auto">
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
                  setOpen(false);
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
    </div>
  );
}
