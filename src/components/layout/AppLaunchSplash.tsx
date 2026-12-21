'use client';

import React, { useEffect, useState } from 'react';

/**
 * Full-screen branded splash cover shown on initial app open until
 * fonts, header, and layout are hydrated and ready to paint cleanly.
 */
export function AppLaunchSplash() {
  const [phase, setPhase] = useState<'visible' | 'fading' | 'done'>('visible');

  useEffect(() => {
    let cancelled = false;
    let fadeTimer: number | null = null;
    let doneTimer: number | null = null;
    let hiddenAt = 0;

    const clearTimers = () => {
      if (fadeTimer !== null) {
        window.clearTimeout(fadeTimer);
        fadeTimer = null;
      }
      if (doneTimer !== null) {
        window.clearTimeout(doneTimer);
        doneTimer = null;
      }
    };

    const runSplashCycle = (minDelayMs: number, maxFontWaitMs: number) => {
      clearTimers();
      setPhase('visible');

      const minWait = new Promise<void>((resolve) => {
        fadeTimer = window.setTimeout(resolve, minDelayMs);
      });
      const fontsReady =
        typeof document !== 'undefined' && document.fonts?.ready
          ? Promise.race([
              document.fonts.ready.then(() => undefined),
              new Promise<void>((resolve) => window.setTimeout(resolve, maxFontWaitMs)),
            ])
          : Promise.resolve();

      Promise.all([minWait, fontsReady]).then(() => {
        if (cancelled) return;
        requestAnimationFrame(() => {
          if (cancelled) return;
          setPhase('fading');
          doneTimer = window.setTimeout(() => {
            if (!cancelled) setPhase('done');
          }, 200);
        });
      });
    };

    runSplashCycle(180, 450);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      if (document.visibilityState === 'visible' && hiddenAt > 0) {
        const awayMs = Date.now() - hiddenAt;
        hiddenAt = 0;
        // Cover briefly when returning from another app (>2s away) until paint/fonts settle (max 300ms)
        if (awayMs > 2000) {
          runSplashCycle(140, 300);
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      clearTimers();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  if (phase === 'done') return null;

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-[2000] flex flex-col bg-[#FFFDF7] dark:bg-[#1C1A16] transition-opacity duration-200 ease-out ${
        phase === 'fading' ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Same white page + ف emblem as the OS launch splash, so the hand-off is seamless:
          white splash -> this cover -> app. No header strip, text or loading dots. */}
      <div className="flex-1 flex items-center justify-center">
        <div className="w-16 h-16 rounded-2xl bg-[#FFFDF7] border border-[#A77D24]/25 shadow-md flex items-center justify-center">
          <span
            className="text-3xl font-bold text-[#A77D24] font-arabic leading-none select-none"
            dir="rtl"
          >
            ف
          </span>
        </div>
      </div>
    </div>
  );
}
