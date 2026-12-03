import React from 'react';

interface FununLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showSubtitle?: boolean;
  className?: string;
}

/**
 * Funun AI (فنون AI) Original Scholarly Emblem & Wordmark
 * Combines an 8-pointed classical Islamic star (Rub el Hizb scholarly seal)
 * with an open manuscript book and golden nib point inside Deep Scholarly Red.
 */
export function FununLogo({
  size = 'md',
  showSubtitle = false,
  className = '',
}: FununLogoProps) {
  const dimensions = {
    sm: { box: 'w-8 h-8', titleEn: 'text-base', titleAr: 'text-lg' },
    md: { box: 'w-10 h-10', titleEn: 'text-lg', titleAr: 'text-xl' },
    lg: { box: 'w-14 h-14', titleEn: 'text-2xl', titleAr: 'text-3xl' },
  }[size];

  return (
    <div className={`inline-flex items-center gap-3 select-none ${className}`}>
      <div
        className={`${dimensions.box} relative flex items-center justify-center rounded-xl bg-gradient-to-br from-[#8B1E24] via-[#7A191F] to-[#571418] text-[#FAF7F2] shadow-md ring-1 ring-[#D6BD89]/30`}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-3/4 h-3/4"
        >
          {/* Classical Islamic Octagram (Rub el Hizb Scholarly Frame) */}
          <rect
            x="12"
            y="12"
            width="40"
            height="40"
            rx="3"
            stroke="#FAF7F2"
            strokeOpacity="0.35"
            strokeWidth="2"
          />
          <rect
            x="12"
            y="12"
            width="40"
            height="40"
            rx="3"
            transform="rotate(45 32 32)"
            stroke="#D6BD89"
            strokeOpacity="0.65"
            strokeWidth="2"
          />
          {/* Open Classical Turathi Manuscript Pages */}
          <path
            d="M17 24C22 22 28 23 32 26C36 23 42 22 47 24V42C42 40 36 41 32 44C28 41 22 40 17 42V24Z"
            fill="#FAF7F2"
            fillOpacity="0.12"
            stroke="#FAF7F2"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Center Spine & Scholarly Qalam Nib */}
          <path
            d="M32 25V44"
            stroke="#D6BD89"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="32" cy="19" r="2.3" fill="#D6BD89" />
        </svg>
      </div>

      <div className="flex flex-col leading-tight">
        <div className="flex items-baseline gap-2">
          <span
            className={`font-bold tracking-tight text-foreground ${dimensions.titleEn}`}
          >
            FUNUN <span className="text-primary font-extrabold">AI</span>
          </span>
          <span
            className="text-muted-foreground/40 text-xs font-light"
            aria-hidden="true"
          >
            |
          </span>
          <span
            dir="rtl"
            lang="ar"
            className={`font-classical font-bold text-primary ${dimensions.titleAr}`}
          >
            فُنُون
          </span>
        </div>
        {showSubtitle && (
          <span className="text-[11px] text-muted-foreground tracking-wide">
            العلوم والفنون الإسلامية • Islamic Research Platform
          </span>
        )}
      </div>
    </div>
  );
}
