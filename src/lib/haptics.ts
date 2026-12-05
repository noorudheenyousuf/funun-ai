'use client';

export type HapticType = 'selection' | 'light' | 'medium' | 'success' | 'warning' | 'error';

const STORAGE_KEY = 'funun_haptics_enabled';
const THROTTLE_MS = 35;

const PATTERNS: Record<HapticType, number | number[]> = {
  selection: 6,
  light: 8,
  medium: 14,
  success: [10, 35, 16],
  warning: [18, 45, 18],
  error: [22, 40, 22, 40, 28],
};

let lastTriggeredAt = 0;
let iosSwitchLabel: HTMLLabelElement | null = null;

function isReducedMotionPreferred(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

/**
 * iOS 17.4+ Safari/PWA triggers real Apple Taptic Engine feedback when a native
 * `<input type="checkbox" switch>` is toggled synchronously inside a user gesture.
 */
function triggerIOSTapticSwitch(): void {
  if (typeof document === 'undefined' || !document.body) return;

  if (!iosSwitchLabel || !document.body.contains(iosSwitchLabel)) {
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.position = 'fixed';
    label.style.left = '-9999px';
    label.style.top = '-9999px';
    label.style.width = '1px';
    label.style.height = '1px';
    label.style.opacity = '0';
    label.style.pointerEvents = 'none';

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    input.setAttribute('aria-hidden', 'true');

    label.appendChild(input);
    document.body.appendChild(label);
    iosSwitchLabel = label;
  }

  iosSwitchLabel.click();
}

export function isHapticsEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved !== 'false';
  } catch {
    return true;
  }
}

export function saveHapticsEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, String(enabled));
  } catch {
    // Ignore storage errors in private browsing
  }
}

export function isValidHapticType(value: string | null | undefined): value is HapticType {
  return (
    value === 'selection' ||
    value === 'light' ||
    value === 'medium' ||
    value === 'success' ||
    value === 'warning' ||
    value === 'error'
  );
}

export function triggerHaptic(type: HapticType = 'light', force = false): void {
  if (typeof window === 'undefined') return;
  if (!force && !isHapticsEnabled()) return;
  if (isReducedMotionPreferred()) return;

  const now = Date.now();
  if (!force && now - lastTriggeredAt < THROTTLE_MS) return;
  lastTriggeredAt = now;

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(PATTERNS[type]);
      return;
    }

    if (isIOSDevice()) {
      triggerIOSTapticSwitch();
    }
  } catch {
    // Silently ignore unsupported environments
  }
}
