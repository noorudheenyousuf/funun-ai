'use client';

import React from 'react';
import { useUI } from '@/components/layout/UIProvider';

interface FununLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showSubtitle?: boolean;
  iconOnly?: boolean;
  onGold?: boolean;
  className?: string;
}

/**
 * Funun AI (فنون AI) Original Scholarly Emblem & Wordmark
 * Deep Emerald (#123C32) seal with Antique Gold (#C49A52) Rub el Hizb octagram
 * and Warm Ivory (#F7F5EF) open manuscript pages.
 */
export function FununLogo({
  size = 'md',
  showSubtitle = false,
  iconOnly = false,
  onGold = false,
  className = '',
}: FununLogoProps) {
  const { locale, dict } = useUI();

  const dimensions = {
    sm: { box: 'w-8 h-8', titleEn: 'text-base', titleAr: 'text-lg' },
    md: { box: 'w-9 h-9', titleEn: 'text-lg', titleAr: 'text-xl' },
    lg: { box: 'w-12 h-12', titleEn: 'text-2xl', titleAr: 'text-3xl' },
  }[size];

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <div
        className={`${dimensions.box} relative flex items-center justify-center rounded-xl bg-[#123C32] text-[#F7F5EF] shadow-sm ring-1 ring-[#C49A52]/50 shrink-0`}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-3/4 h-3/4"
        >
          <rect
            x="12"
            y="12"
            width="40"
            height="40"
            rx="3"
            stroke="#F7F5EF"
            strokeOpacity="0.3"
            strokeWidth="2"
          />
          <rect
            x="12"
            y="12"
            width="40"
            height="40"
            rx="3"
            transform="rotate(45 32 32)"
            stroke="#C49A52"
            strokeOpacity="0.85"
            strokeWidth="2.2"
          />
          <path
            d="M17 24C22 22 28 23 32 26C36 23 42 22 47 24V42C42 40 36 41 32 44C28 41 22 40 17 42V24Z"
            fill="#F7F5EF"
            fillOpacity="0.14"
            stroke="#F7F5EF"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M32 25V44"
            stroke="#C49A52"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="32" cy="19" r="2.4" fill="#C49A52" />
        </svg>
      </div>

      {!iconOnly && (
        <div className="flex flex-col leading-tight min-w-0">
          {locale === 'ar' ? (
            <span
              className={`font-classical font-bold ${
                onGold ? 'text-[#123C32] dark:text-[#F7F5EF]' : 'text-foreground'
              } ${dimensions.titleAr}`}
            >
              فُنُون{' '}
              <span
                className={`font-sans text-sm font-extrabold ${
                  onGold ? 'text-[#123C32]/85 dark:text-primary' : 'text-primary-strong'
                }`}
              >
                AI
              </span>
            </span>
          ) : (
            <span
              className={`font-bold tracking-tight ${
                onGold ? 'text-[#123C32] dark:text-[#F7F5EF]' : 'text-foreground'
              } ${dimensions.titleEn}`}
            >
              FUNUN{' '}
              <span
                className={`font-extrabold ${
                  onGold ? 'text-[#123C32]/85 dark:text-primary' : 'text-primary-strong'
                }`}
              >
                AI
              </span>
            </span>
          )}
          {showSubtitle && (
            <span
              className={`text-[11px] truncate ${
                onGold ? 'text-[#123C32]/75 dark:text-[#F7F5EF]/75' : 'text-muted-foreground'
              }`}
            >
              {dict.brand.tagline}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
