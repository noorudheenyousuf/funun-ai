'use client';

import { useEffect } from 'react';

/**
 * Keeps the installed app upright on phones. The manifest names no orientation, so tablets
 * follow the device's auto-rotate setting (`any` would rotate even with auto-rotate off).
 */
export function PhonePortraitLock() {
  useEffect(() => {
    // Short side under 600px = a phone (Android's own dividing line)
    if (Math.min(window.screen.width, window.screen.height) >= 600) return;
    const orientation = window.screen.orientation as ScreenOrientation & {
      lock?: (o: 'portrait') => Promise<void>;
    };
    // Refused in an ordinary browser tab and on iPhone: they keep their own behaviour
    orientation?.lock?.('portrait').catch(() => {});
  }, []);
  return null;
}
