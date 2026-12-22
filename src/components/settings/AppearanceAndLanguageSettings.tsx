'use client';

import React from 'react';
import { Sun, Moon, Monitor, Languages, Check, Vibrate } from 'lucide-react';
import { useUI, type ThemeMode } from '@/components/layout/UIProvider';
import type { Locale } from '@/lib/i18n/dictionaries';

export function AppearanceAndLanguageSettings() {
  const { theme, setTheme, locale, setLocale, dict, hapticsEnabled, toggleHaptics } = useUI();

  const themeOptions: Array<{ id: ThemeMode; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'light', label: dict.settingsPage.themeLight, icon: Sun },
    { id: 'dark', label: dict.settingsPage.themeDark, icon: Moon },
    { id: 'system', label: dict.settingsPage.themeSystem, icon: Monitor },
  ];

  const langOptions: Array<{ id: Locale; title: string; desc: string }> = [
    { id: 'en', title: dict.settingsPage.langEnglish, desc: dict.settingsPage.langEnglishDesc },
    { id: 'ml', title: dict.settingsPage.langMalayalam, desc: dict.settingsPage.langMalayalamDesc },
    { id: 'ar', title: dict.settingsPage.langArabic, desc: dict.settingsPage.langArabicDesc },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Appearance */}
      <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-base font-bold text-foreground">
            {dict.settingsPage.appearanceTitle}
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {dict.settingsPage.appearanceDesc}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {themeOptions.map((opt) => {
            const Icon = opt.icon;
            const active = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-haptic="selection"
                onClick={() => setTheme(opt.id)}
                className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 transition-all text-start ${
                  active
                    ? 'border-primary bg-primary/12 text-foreground shadow-xs'
                    : 'border-border bg-background text-muted-foreground hover:border-primary/50 hover:text-foreground'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Icon className={`w-4 h-4 ${active ? 'text-primary' : ''}`} />
                  <span className="text-xs font-semibold">{opt.label}</span>
                </div>
                {active && <Check className="w-4 h-4 text-primary shrink-0" />}
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Language */}
      <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-2.5">
          <Languages className="w-5 h-5 text-primary shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-bold text-foreground">
              {dict.settingsPage.languageTitle}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {dict.settingsPage.languageDesc}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {langOptions.map((opt) => {
            const active = locale === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-haptic="selection"
                onClick={() => setLocale(opt.id)}
                className={`rounded-xl border p-4 flex items-center justify-between gap-3 transition-all text-start ${
                  active
                    ? 'border-primary bg-primary/12 text-foreground shadow-xs'
                    : 'border-border bg-background text-muted-foreground hover:border-primary/50 hover:text-foreground'
                }`}
              >
                <div className="space-y-0.5">
                  <div className={`text-sm font-bold ${opt.id === 'ar' ? 'font-arabic' : ''}`}>
                    {opt.title}
                  </div>
                  <div className="text-xs text-muted-foreground">{opt.desc}</div>
                </div>
                {active && <Check className="w-4 h-4 text-primary shrink-0" />}
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Haptic Feedback */}
      <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6 flex items-center justify-between gap-4">
        <div className="flex items-start gap-2.5 min-w-0">
          <Vibrate className="w-5 h-5 text-primary shrink-0 mt-0.5" />
          <div className="min-w-0">
            <h2 className="text-base font-bold text-foreground">
              {dict.settingsPage.hapticsTitle}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {dict.settingsPage.hapticsDesc}
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={hapticsEnabled}
          data-haptic="none"
          onClick={toggleHaptics}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all shrink-0 ${
            hapticsEnabled
              ? 'border-primary bg-primary-soft text-primary-strong'
              : 'border-border bg-background text-muted-foreground hover:text-foreground'
          }`}
        >
          <span
            aria-hidden="true"
            className={`w-2 h-2 rounded-full transition-colors ${
              hapticsEnabled ? 'bg-primary' : 'bg-muted-foreground/40'
            }`}
          />
          <span>{hapticsEnabled ? dict.settingsPage.hapticsOn : dict.settingsPage.hapticsOff}</span>
        </button>
      </section>
    </div>
  );
}
