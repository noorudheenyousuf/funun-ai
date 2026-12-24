'use client';

import { useEffect } from 'react';

// Look and language are the device's choice, not account data
const KEEP = ['funun_theme', 'funun_locale', 'funun_dir', 'funun_sidebar_expanded', 'funun_haptics_enabled'];

/** After an admin resets an account, forget what this device saved for it. Must render before the pages. */
export function DeviceReset({ userId, resetAt }: { userId: string; resetAt: number }) {
  useEffect(() => {
    try {
      const seenKey = `funun_reset_seen_${userId}`;
      if (Number(localStorage.getItem(seenKey)) >= resetAt) return;
      for (const store of [localStorage, sessionStorage]) {
        for (const key of Object.keys(store)) {
          if (key.startsWith('funun_') && !key.startsWith('funun_reset_seen_') && !KEEP.includes(key)) store.removeItem(key);
        }
      }
      localStorage.setItem(seenKey, String(resetAt));
    } catch {
      // Storage blocked: nothing was saved on this device
    }
  }, [userId, resetAt]);

  return null;
}
