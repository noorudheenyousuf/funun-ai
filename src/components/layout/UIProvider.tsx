'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getDictionary, type Dictionary, type Locale } from '@/lib/i18n/dictionaries';

export type ThemeMode = 'light' | 'dark' | 'system';
export type DirectionMode = 'ltr' | 'rtl';

interface UIContextValue {
  theme: ThemeMode;
  resolvedTheme: 'light' | 'dark';
  locale: Locale;
  direction: DirectionMode;
  dict: Dictionary;
  sidebarExpanded: boolean;
  toggleTheme: () => void;
  setTheme: (theme: ThemeMode) => void;
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
  toggleDirection: () => void;
  setDirection: (dir: DirectionMode) => void;
  setSidebarExpanded: (expanded: boolean) => void;
  toggleSidebar: () => void;
}

const UIContext = createContext<UIContextValue>({
  theme: 'light',
  resolvedTheme: 'light',
  locale: 'en',
  direction: 'ltr',
  dict: getDictionary('en'),
  sidebarExpanded: false,
  toggleTheme: () => {},
  setTheme: () => {},
  setLocale: () => {},
  toggleLocale: () => {},
  toggleDirection: () => {},
  setDirection: () => {},
  setSidebarExpanded: () => {},
  toggleSidebar: () => {},
});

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
}: {
  children: React.ReactNode;
  initialLocale?: Locale;
}) {
  const router = useRouter();
  const [theme, setThemeState] = useState<ThemeMode>('light');
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('light');
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const [sidebarExpanded, setSidebarExpandedState] = useState<boolean>(false);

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
  }, [initialLocale]);

  useEffect(() => {
    if (theme !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = () => setResolvedTheme(applyThemeToDOM('system'));
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, [theme]);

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

  return (
    <UIContext.Provider
      value={{
        theme,
        resolvedTheme,
        locale,
        direction,
        dict,
        sidebarExpanded,
        toggleTheme,
        setTheme,
        setLocale,
        toggleLocale,
        toggleDirection,
        setDirection,
        setSidebarExpanded,
        toggleSidebar,
      }}
    >
      {children}
    </UIContext.Provider>
  );
}

export function useUI() {
  return useContext(UIContext);
}
