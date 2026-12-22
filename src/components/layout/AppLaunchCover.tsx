'use client';

import React, { useEffect, useState } from 'react';

const MAX_WAIT_MS = 5000;
const FADE_MS = 200;

/**
 * Copy of the OS launch splash (cream + app icon), shown in the installed app only
 * while a full page load is in progress, e.g. when Android reloads the app after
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

    Promise.race([ready, delay(MAX_WAIT_MS)]).then(() => {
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
      className={`app-launch-cover fixed inset-0 z-[2000] items-center justify-center bg-[#FFFDF7] transition-opacity duration-200 ${
        phase === 'fading' ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon-512.png" alt="" className="w-[56vmin] max-w-[320px] h-auto rounded-[24%]" />
    </div>
  );
}
