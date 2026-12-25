// Browser-only: whether, and how, this device can put the app on its home screen.

export type InstallMode =
  | 'prompt' // the browser can install with one tap
  | 'ios' // Share > Add to Home Screen, by hand
  | 'inapp' // inside Instagram, Facebook etc.: open in a real browser first
  | 'menu' // Android, by the browser's menu
  | 'none'; // already the installed app, or a computer that cannot install

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type InstallWindow = Window & { __installPrompt?: InstallPromptEvent | null };

/** The browser offers the prompt once, possibly before React is running, so the root layout keeps it. */
export const CAPTURE_INSTALL_PROMPT =
  "addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__installPrompt=e})";

export function installMode(): InstallMode {
  const ua = navigator.userAgent;
  if (matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone) return 'none';
  if (/FBAN|FBAV|Instagram|Line\/|; wv\)/.test(ua)) return 'inapp';
  if ((window as InstallWindow).__installPrompt) return 'prompt';
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  return /Android/.test(ua) ? 'menu' : 'none';
}

/** Shows the browser's own install question. True when the person agreed. */
export async function askToInstall(): Promise<boolean> {
  const w = window as InstallWindow;
  const event = w.__installPrompt;
  if (!event) return false;
  w.__installPrompt = null; // one prompt can be used once
  await event.prompt();
  return (await event.userChoice).outcome === 'accepted';
}
