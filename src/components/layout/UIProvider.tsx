'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AppLaunchSplash } from '@/components/layout/AppLaunchSplash';
import { getDictionary, type Dictionary, type Locale } from '@/lib/i18n/dictionaries';
import {
  isHapticsEnabled,
  isValidHapticType,
  saveHapticsEnabled,
  triggerHaptic,
  type HapticType,
} from '@/lib/haptics';

export type ThemeMode = 'light' | 'dark' | 'system';
export type DirectionMode = 'ltr' | 'rtl';

interface UIContextValue {
  theme: ThemeMode;
  resolvedTheme: 'light' | 'dark';
  locale: Locale;
  direction: DirectionMode;
  dict: Dictionary;
  sidebarExpanded: boolean;
  hapticsEnabled: boolean;
  showBookEnglishNames: boolean;
  setShowBookEnglishNames: (show: boolean) => void;
  toggleTheme: () => void;
  setTheme: (theme: ThemeMode) => void;
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
  toggleDirection: () => void;
  setDirection: (dir: DirectionMode) => void;
  setSidebarExpanded: (expanded: boolean) => void;
  toggleSidebar: () => void;
  setHapticsEnabled: (enabled: boolean) => void;
  toggleHaptics: () => void;
  haptic: (type?: HapticType) => void;
}

const UIContext = createContext<UIContextValue>({
  theme: 'light',
  resolvedTheme: 'light',
  locale: 'en',
  direction: 'ltr',
  dict: getDictionary('en'),
  sidebarExpanded: false,
  hapticsEnabled: true,
  showBookEnglishNames: true,
  setShowBookEnglishNames: () => {},
  toggleTheme: () => {},
  setTheme: () => {},
  setLocale: () => {},
  toggleLocale: () => {},
  toggleDirection: () => {},
  setDirection: () => {},
  setSidebarExpanded: () => {},
  toggleSidebar: () => {},
  setHapticsEnabled: () => {},
  toggleHaptics: () => {},
  haptic: () => {},
});

const INTERACTIVE_SELECTOR =
  'button, a[href], [role="tab"], [role="button"], select, input[type="checkbox"], input[type="radio"], [data-haptic]';

function applyThemeToDOM(mode: ThemeMode): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolved: 'light' | 'dark' = mode === 'system' ? (prefersDark ? 'dark' : 'light') : mode;
  document.documentElement.classList.toggle('dark', resolved === 'dark');
  return resolved;
}

export function UIProvider({
  children,
  initialLocale = 'en',
  initialShowBookEnglishNames = true,
}: {
  children: React.ReactNode;
  initialLocale?: Locale;
  initialShowBookEnglishNames?: boolean;
}) {
  const router = useRouter();
  const [theme, setThemeState] = useState<ThemeMode>('light');
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('light');
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const [sidebarExpanded, setSidebarExpandedState] = useState<boolean>(false);
  const [hapticsEnabled, setHapticsEnabledState] = useState<boolean>(true);
  const [showBookEnglishNames, setShowBookEnglishNames] = useState<boolean>(
    initialShowBookEnglishNames
  );

  useEffect(() => {
    setShowBookEnglishNames(initialShowBookEnglishNames);
  }, [initialShowBookEnglishNames]);

  const direction: DirectionMode = locale === 'ar' ? 'rtl' : 'ltr';
  const dict = useMemo(() => getDictionary(locale), [locale]);

  useEffect(() => {
    const savedTheme = localStorage.getItem('funun_theme') as ThemeMode | null;
    const savedLocale = localStorage.getItem('funun_locale') as Locale | null;
    const savedSidebar = localStorage.getItem('funun_sidebar_expanded');

    if (savedTheme === 'dark' || savedTheme === 'light' || savedTheme === 'system') {
      setThemeState(savedTheme);
      setResolvedTheme(applyThemeToDOM(savedTheme));
    } else {
      setResolvedTheme(applyThemeToDOM('light'));
    }

    if (savedLocale === 'ar' || savedLocale === 'en') {
      setLocaleState(savedLocale);
      document.documentElement.lang = savedLocale;
      document.documentElement.dir = savedLocale === 'ar' ? 'rtl' : 'ltr';
      document.cookie = `funun_locale=${savedLocale}; path=/; max-age=31536000; SameSite=Lax`;
    } else {
      document.documentElement.lang = initialLocale;
      document.documentElement.dir = initialLocale === 'ar' ? 'rtl' : 'ltr';
    }

    if (savedSidebar === 'true') {
      setSidebarExpandedState(true);
    }

    setHapticsEnabledState(isHapticsEnabled());
  }, [initialLocale]);

  useEffect(() => {
    if (theme !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = () => setResolvedTheme(applyThemeToDOM('system'));
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, [theme]);

  // Global delegated haptic feedback for all interactive elements app-wide
  useEffect(() => {
    if (!hapticsEnabled) return;

    const handleGlobalClick = (event: MouseEvent) => {
      if (!event.isTrusted) return;
      const target = event.target;
      if (!(target instanceof Element)) return;

      const interactive = target.closest(INTERACTIVE_SELECTOR);
      if (!interactive) return;

      if (
        interactive.hasAttribute('disabled') ||
        interactive.getAttribute('aria-disabled') === 'true'
      ) {
        return;
      }

      const explicit = interactive.getAttribute('data-haptic');
      if (explicit === 'none') return;

      if (isValidHapticType(explicit)) {
        triggerHaptic(explicit);
        return;
      }

      const role = interactive.getAttribute('role');
      const tag = interactive.tagName;
      if (
        role === 'tab' ||
        (tag === 'INPUT' &&
          ((interactive as HTMLInputElement).type === 'checkbox' ||
            (interactive as HTMLInputElement).type === 'radio'))
      ) {
        triggerHaptic('selection');
        return;
      }

      triggerHaptic('light');
    };

    document.addEventListener('click', handleGlobalClick, { capture: true, passive: true });
    return () => {
      document.removeEventListener('click', handleGlobalClick, { capture: true });
    };
  }, [hapticsEnabled]);

  const setTheme = useCallback((nextTheme: ThemeMode) => {
    setThemeState(nextTheme);
    localStorage.setItem('funun_theme', nextTheme);
    setResolvedTheme(applyThemeToDOM(nextTheme));
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(resolvedTheme === 'light' ? 'dark' : 'light');
  }, [resolvedTheme, setTheme]);

  const setLocale = useCallback(
    (nextLocale: Locale) => {
      setLocaleState(nextLocale);
      localStorage.setItem('funun_locale', nextLocale);
      localStorage.setItem('funun_dir', nextLocale === 'ar' ? 'rtl' : 'ltr');
      document.cookie = `funun_locale=${nextLocale}; path=/; max-age=31536000; SameSite=Lax`;
      document.documentElement.lang = nextLocale;
      document.documentElement.dir = nextLocale === 'ar' ? 'rtl' : 'ltr';
      router.refresh();
    },
    [router]
  );

  const toggleLocale = useCallback(() => {
    setLocale(locale === 'en' ? 'ar' : 'en');
  }, [locale, setLocale]);

  const setDirection = useCallback(
    (dir: DirectionMode) => {
      setLocale(dir === 'rtl' ? 'ar' : 'en');
    },
    [setLocale]
  );

  const toggleDirection = useCallback(() => {
    toggleLocale();
  }, [toggleLocale]);

  const setSidebarExpanded = useCallback((expanded: boolean) => {
    setSidebarExpandedState(expanded);
    localStorage.setItem('funun_sidebar_expanded', String(expanded));
  }, []);

  const toggleSidebar = useCallback(() => {
    setSidebarExpanded(!sidebarExpanded);
  }, [sidebarExpanded, setSidebarExpanded]);

  const setHapticsEnabled = useCallback((enabled: boolean) => {
    setHapticsEnabledState(enabled);
    saveHapticsEnabled(enabled);
    if (enabled) {
      triggerHaptic('success', true);
    }
  }, []);

  const toggleHaptics = useCallback(() => {
    setHapticsEnabled(!hapticsEnabled);
  }, [hapticsEnabled, setHapticsEnabled]);

  const haptic = useCallback(
    (type: HapticType = 'light') => {
      if (hapticsEnabled) {
        triggerHaptic(type);
      }
    },
    [hapticsEnabled]
  );

  return (
    <UIContext.Provider
      value={{
        theme,
        resolvedTheme,
        locale,
        direction,
        dict,
        sidebarExpanded,
        hapticsEnabled,
        showBookEnglishNames,
        setShowBookEnglishNames,
        toggleTheme,
        setTheme,
        setLocale,
        toggleLocale,
        toggleDirection,
        setDirection,
        setSidebarExpanded,
        toggleSidebar,
        setHapticsEnabled,
        toggleHaptics,
        haptic,
      }}
    >
      <AppLaunchSplash />
      {children}
    </UIContext.Provider>
  );
}

export function useUI() {
  return useContext(UIContext);
}
