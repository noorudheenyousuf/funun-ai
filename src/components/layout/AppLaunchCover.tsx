'use client';

import React, { useEffect, useState } from 'react';

const MAX_WAIT_MS = 5000;
const FADE_MS = 200;
/** Long enough to be seen as an animation, not a flash */
const MIN_SHOWN_MS = 1200;

/** The letters that rise from the book: drift sideways, start delay (s), size (px) */
const LETTERS: Array<[string, number, number, number]> = [
  ['ع', -92, 0, 34], ['ل', -55, 1.1, 40], ['م', -18, 0.5, 32], ['ف', 22, 1.6, 44],
  ['ق', 60, 0.9, 34], ['ه', 92, 2, 36], ['ن', -72, 2.4, 30], ['و', 44, 2.8, 32],
];

/**
 * The loading animation (an open book, turning pages and rising letters, on the
 * yellow the owner chose), shown in the installed app only while a full page load
 * is in progress, e.g. when Android reloads the app after
 * it is reopened from recents. It is part of the server HTML, so it covers the
 * half-loaded page as soon as that arrives. Visibility rules are in globals.css.
 */
export function AppLaunchCover() {
  const [phase, setPhase] = useState<'visible' | 'fading' | 'done'>('visible');

  useEffect(() => {
    let cancelled = false;
    const timers: number[] = [];
    const delay = (ms: number) =>
      new Promise<void>((resolve) => timers.push(window.setTimeout(resolve, ms)));

    const pageLoaded = new Promise<void>((resolve) => {
      if (document.readyState === 'complete') resolve();
      else window.addEventListener('load', () => resolve(), { once: true });
    });
    const ready = pageLoaded.then(() => document.fonts?.ready);

    Promise.race([Promise.all([ready, delay(MIN_SHOWN_MS)]), delay(MAX_WAIT_MS)]).then(() => {
      if (cancelled) return;
      setPhase('fading');
      delay(FADE_MS).then(() => {
        if (!cancelled) setPhase('done');
      });
    });

    return () => {
      cancelled = true;
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  if (phase === 'done') return null;

  return (
    <div
      aria-hidden="true"
      className={`app-launch-cover fixed inset-0 z-[2000] flex-col items-center justify-center overflow-hidden transition-opacity duration-200 ${
        phase === 'fading' ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="fl-scene">
        <div className="fl-glow" />
        {LETTERS.map(([letter, x, d, size]) => (
          <em key={letter} style={{ '--x': `${x}px`, '--d': `${d}s`, fontSize: size } as React.CSSProperties}>
            {letter}
          </em>
        ))}
        <div className="fl-book">
          <div className="fl-cover" />
          <div className="fl-half fl-left" />
          <div className="fl-half fl-right" />
          {[0, 0.42, 0.84, 1.26, 1.68].map((d) => (
            <i key={d} className="fl-page" style={{ '--d': `${d}s` } as React.CSSProperties} />
          ))}
          <div className="fl-spine" />
        </div>
      </div>
      <p className="fl-name" lang="ar" dir="rtl">الفُنُون</p>
      <p className="fl-latin">FUNOON</p>
      <div className="fl-dots">
        {[0, 0.2, 0.4, 0.6].map((d) => (
          <b key={d} style={{ '--d': `${d}s` } as React.CSSProperties} />
        ))}
      </div>
    </div>
  );
}
