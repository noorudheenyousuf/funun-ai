'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';

type ThemeMode = 'light' | 'dark';
type DirectionMode = 'ltr' | 'rtl';

interface UIContextValue {
  theme: ThemeMode;
  direction: DirectionMode;
  toggleTheme: () => void;
  setTheme: (theme: ThemeMode) => void;
  toggleDirection: () => void;
  setDirection: (dir: DirectionMode) => void;
}

const UIContext = createContext<UIContextValue>({
  theme: 'light',
  direction: 'ltr',
  toggleTheme: () => {},
  setTheme: () => {},
  toggleDirection: () => {},
  setDirection: () => {},
});

export function UIProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>('light');
  const [direction, setDirectionState] = useState<DirectionMode>('ltr');

  useEffect(() => {
    const savedTheme = localStorage.getItem('funun_theme') as ThemeMode | null;
    const savedDir = localStorage.getItem('funun_dir') as DirectionMode | null;

    if (savedTheme === 'dark' || savedTheme === 'light') {
      setThemeState(savedTheme);
      document.documentElement.classList.toggle('dark', savedTheme === 'dark');
    }

    if (savedDir === 'rtl' || savedDir === 'ltr') {
      setDirectionState(savedDir);
      document.documentElement.dir = savedDir;
    }
  }, []);

  const setTheme = (nextTheme: ThemeMode) => {
    setThemeState(nextTheme);
    localStorage.setItem('funun_theme', nextTheme);
    document.documentElement.classList.toggle('dark', nextTheme === 'dark');
  };

  const toggleTheme = () => {
    setTheme(theme === 'light' ? 'dark' : 'light');
  };

  const setDirection = (nextDir: DirectionMode) => {
    setDirectionState(nextDir);
    localStorage.setItem('funun_dir', nextDir);
    document.documentElement.dir = nextDir;
  };

  const toggleDirection = () => {
    setDirection(direction === 'ltr' ? 'rtl' : 'ltr');
  };

  return (
    <UIContext.Provider
      value={{
        theme,
        direction,
        toggleTheme,
        setTheme,
        toggleDirection,
        setDirection,
      }}
    >
      {children}
    </UIContext.Provider>
  );
}

export function useUI() {
  return useContext(UIContext);
}
