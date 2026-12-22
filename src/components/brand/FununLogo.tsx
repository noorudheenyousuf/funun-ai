'use client';

import React, { useId } from 'react';
import { useUI } from '@/components/layout/UIProvider';
import { SLOGAN, WORDMARK } from '@/components/brand/wordmarkPaths';

interface FununLogoProps {
  size?: 'sm' | 'md' | 'lg';
  /** Small slogan line under the name (not in Arabic) */
  withSlogan?: boolean;
  iconOnly?: boolean;
  onGold?: boolean;
  className?: string;
}

/** Brand lettering in the current text colour; `scale` is relative to the original artwork. */
export function BrandLettering({
  art,
  scale,
  label,
  className = '',
}: {
  art: typeof WORDMARK;
  scale: number;
  label: string;
  className?: string;
}) {
  return (
    <svg
      viewBox={`0 0 ${art.width} ${art.height}`}
      width={art.width * scale}
      height={art.height * scale}
      fill="currentColor"
      role="img"
      aria-label={label}
      className={`shrink-0 ${className}`}
    >
      <path fillRule="evenodd" d={art.d} />
    </svg>
  );
}

/**
 * Funun AI (فنون AI) Original Scholarly Emblem & Wordmark
 * Light Mode Warm Ivory (#FFFDF7) badge with Sculpted Royal Gold (#C49A3A)
 * geometric Arabic "ف" (Fa) monogram and 4-point AI star.
 */
export function FununLogo({
  size = 'md',
  withSlogan = false,
  iconOnly = false,
  onGold = false,
  className = '',
}: FununLogoProps) {
  const { locale } = useUI();
  const uid = useId().replace(/:/g, '');
  const goldMainId = `funun-gold-main-${uid}`;
  const goldHighlightId = `funun-gold-hi-${uid}`;
  const goldFoldId = `funun-gold-fold-${uid}`;
  const starGoldId = `funun-star-gold-${uid}`;

  const dimensions = {
    sm: { box: 'w-8 h-8', scale: withSlogan ? 0.245 : 0.3, titleAr: 'text-lg' },
    md: { box: 'w-9 h-9', scale: 0.32, titleAr: 'text-xl' },
    lg: { box: 'w-12 h-12', scale: 0.42, titleAr: 'text-3xl' },
  }[size];

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <div
        className={`${dimensions.box} relative flex items-center justify-center rounded-xl bg-gradient-to-br from-[#FFFDF7] via-[#FBF6EA] to-[#F2E6C9] shadow-xs ring-1 ring-[#C49A3A]/40 shrink-0 overflow-hidden`}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 512 512"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full"
        >
          <defs>
            <linearGradient id={goldMainId} x1="120" y1="140" x2="390" y2="400" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#E5C77A" />
              <stop offset="40%" stopColor="#C49A3A" />
              <stop offset="80%" stopColor="#A77D24" />
              <stop offset="100%" stopColor="#84611B" />
            </linearGradient>
            <linearGradient id={goldHighlightId} x1="250" y1="190" x2="375" y2="355" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F0D99B" />
              <stop offset="50%" stopColor="#C49A3A" />
              <stop offset="100%" stopColor="#9B721E" />
            </linearGradient>
            <linearGradient id={goldFoldId} x1="315" y1="315" x2="368" y2="378" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#8C661A" />
              <stop offset="100%" stopColor="#C49A3A" />
            </linearGradient>
            <linearGradient id={starGoldId} x1="270" y1="90" x2="355" y2="185" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#EED48E" />
              <stop offset="55%" stopColor="#C49A3A" />
              <stop offset="100%" stopColor="#9A711D" />
            </linearGradient>
          </defs>
          <g opacity="0.08" stroke="#A77D24" strokeWidth="6" fill="none">
            <rect x="116" y="116" width="280" height="280" rx="16" />
            <rect x="116" y="116" width="280" height="280" rx="16" transform="rotate(45 256 256)" />
          </g>
          <path
            d="M312 88 C316 124 326 134 362 138 C326 142 316 152 312 188 C308 152 298 142 262 138 C298 134 308 124 312 88 Z"
            fill={`url(#${starGoldId})`}
          />
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M312 198 C352 198 378 226 378 266 L378 338 L334 382 L176 382 C138 382 114 358 114 320 L114 274 L156 232 L156 312 C156 328 166 338 182 338 L334 338 L334 320 L310 320 C272 320 246 294 246 258 C246 222 272 198 312 198 Z M312 240 C298 240 288 249 288 261 C288 273 298 282 312 282 L334 282 L334 261 C334 249 325 240 312 240 Z"
            fill={`url(#${goldMainId})`}
          />
          <path d="M334 338 L378 338 L334 382 Z" fill={`url(#${goldFoldId})`} opacity="0.55" />
          <path
            d="M312 198 C352 198 378 226 378 266 L378 282 L334 282 L334 261 C334 249 325 240 312 240 C298 240 288 249 288 261 C288 273 298 282 312 282 L310 320 C272 320 246 294 246 258 C246 222 272 198 312 198 Z"
            fill={`url(#${goldHighlightId})`}
            opacity="0.35"
          />
        </svg>
      </div>

      {!iconOnly && (
        <div className="flex flex-col leading-tight min-w-0">
          {locale === 'ar' ? (
            <span
              className={`font-classical font-bold inline-flex items-center gap-1.5 ${
                onGold ? 'text-[#1A140B]' : 'text-foreground'
              } ${dimensions.titleAr}`}
            >
              فُنُون
              <span
                className={`font-sans ${
                  onGold
                    ? 'px-1.5 py-0.5 rounded-md bg-[#1F1A11] text-[#F3E2B3] text-[10px] font-extrabold tracking-wide leading-none'
                    : 'text-sm font-extrabold text-primary-strong'
                }`}
              >
                AI
              </span>
            </span>
          ) : (
            <span className={`flex flex-col gap-[7px] ${onGold ? 'text-[#1A140B]' : 'text-foreground'}`}>
              <BrandLettering art={WORDMARK} scale={dimensions.scale} label="Funoon AI" />
              {withSlogan && (
                <BrandLettering
                  art={SLOGAN}
                  scale={dimensions.scale}
                  label="Knowledge, intelligence, discovery"
                  className="max-[349px]:hidden"
                />
              )}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
