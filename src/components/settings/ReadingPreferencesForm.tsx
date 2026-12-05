'use client';

import React, { useState } from 'react';
import { BookOpen, Type, Sparkles } from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { updateReadingPreferencesAction } from '@/lib/auth/actions';
import { stripHarakatForDisplay } from '@/lib/arabic/normalize';

const SAMPLE_CLASSICAL_TEXT =
  'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ — الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ، قَالَ الْإِمَامُ النَّوَوِيُّ رَحِمَهُ اللَّهُ تَعَالَى فِي مَنْهَجِ الطَّالِبِينَ: وَلَا يَصِحُّ الْوُضُوءُ وَالْغُسْلُ إِلَّا بِمَاءٍ مُطْلَقٍ.';

export interface ReadingPreferencesValues {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  showHarakat: boolean;
  readerTheme: string;
}

interface ReadingPreferencesFormProps {
  initialPrefs: ReadingPreferencesValues;
  redirectTo?: '/profile' | '/settings';
}

const FONT_CLASS_MAP: Record<string, string> = {
  amiri: 'font-classical',
  scheherazade: 'font-[var(--font-scheherazade)]',
  naskh: 'font-arabic',
};

export function ReadingPreferencesForm({
  initialPrefs,
  redirectTo = '/profile',
}: ReadingPreferencesFormProps) {
  const { dict, haptic } = useUI();

  const [fontFamily, setFontFamily] = useState(initialPrefs.fontFamily || 'amiri');
  const [readerTheme, setReaderTheme] = useState(initialPrefs.readerTheme || 'parchment');
  const [fontSize, setFontSize] = useState(initialPrefs.fontSize || 22);
  const [lineHeight, setLineHeight] = useState(initialPrefs.lineHeight || 2.1);
  const [showHarakat, setShowHarakat] = useState(initialPrefs.showHarakat ?? true);

  const previewText = showHarakat
    ? SAMPLE_CLASSICAL_TEXT
    : stripHarakatForDisplay(SAMPLE_CLASSICAL_TEXT);

  const fontClass = FONT_CLASS_MAP[fontFamily] || 'font-classical';

  const surfaceClass =
    readerTheme === 'dark'
      ? 'reader-theme-dark'
      : readerTheme === 'light'
      ? 'reader-theme-light'
      : 'reader-theme-parchment';

  const surfaceOptions = [
    { id: 'parchment', label: dict.reader.themeParchment, swatch: 'bg-[#FBF6EA] border-[#D8B96B]' },
    { id: 'light', label: dict.reader.themeLight, swatch: 'bg-[#FFFFFF] border-[#D4D4D4]' },
    { id: 'dark', label: dict.reader.themeDark, swatch: 'bg-[#1D1D1D] border-[#404040]' },
  ];

  return (
    <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6 space-y-5">
      <div className="flex items-start gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
          <BookOpen className="w-4 h-4" />
        </div>
        <div>
          <h2 className="text-base font-bold text-foreground">
            {dict.settingsPage.readingTitle}
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {dict.settingsPage.readingDesc}
          </p>
        </div>
      </div>

      {/* Instant Live Classical Arabic Preview */}
      <div className="rounded-xl border border-border overflow-hidden">
        <div className="bg-muted/70 px-4 py-2.5 border-b border-border flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-foreground flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-primary" />
            <span>{dict.settingsPage.previewTitle}</span>
          </span>
          <span className="text-[11px] font-mono text-muted-foreground">
            {fontSize}px · {lineHeight.toFixed(1)}×
          </span>
        </div>
        <div
          dir="rtl"
          lang="ar"
          style={{
            fontSize: `${fontSize}px`,
            lineHeight,
          }}
          className={`p-5 arabic-classical transition-all duration-150 ${fontClass} ${surfaceClass}`}
        >
          {previewText}
        </div>
      </div>

      <form action={updateReadingPreferencesAction} className="space-y-5">
        <input type="hidden" name="redirectTo" value={redirectTo} />
        <input type="hidden" name="readerTheme" value={readerTheme} />
        <input type="hidden" name="showHarakat" value={showHarakat ? 'true' : 'false'} />

        {/* Reader Surface Pill Selector */}
        <div className="space-y-2">
          <span className="block text-xs font-semibold text-foreground">
            {dict.settingsPage.readerTheme}
          </span>
          <div className="grid grid-cols-3 gap-2.5">
            {surfaceOptions.map((opt) => {
              const active = readerTheme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-haptic="selection"
                  onClick={() => setReaderTheme(opt.id)}
                  className={`rounded-xl border px-3 py-2.5 flex items-center gap-2.5 text-xs font-semibold transition-all ${
                    active
                      ? 'border-primary bg-primary-soft text-foreground shadow-xs'
                      : 'border-border bg-background text-muted-foreground hover:border-primary/50 hover:text-foreground'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`w-4 h-4 rounded-full border shrink-0 ${opt.swatch}`}
                  />
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Font Family & Harakat Toggle */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="fontFamily"
              className="flex items-center gap-1.5 text-xs font-semibold text-foreground"
            >
              <Type className="w-3.5 h-3.5 text-primary" />
              <span>{dict.settingsPage.fontFamily}</span>
            </label>
            <select
              id="fontFamily"
              name="fontFamily"
              value={fontFamily}
              onChange={(e) => setFontFamily(e.target.value)}
              className="w-full rounded-xl gold-glass-select px-3.5 py-2.5 text-sm"
            >
              <option value="amiri">Amiri Classical Naskh</option>
              <option value="scheherazade">Scheherazade New</option>
              <option value="naskh">IBM Plex Arabic Naskh</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-foreground">
              {dict.settingsPage.harakatDisplay}
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-haptic="selection"
                onClick={() => setShowHarakat(true)}
                className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all truncate ${
                  showHarakat
                    ? 'border-primary bg-primary-soft text-foreground'
                    : 'border-border bg-background text-muted-foreground hover:border-primary/50'
                }`}
              >
                {dict.settingsPage.harakatShow}
              </button>
              <button
                type="button"
                data-haptic="selection"
                onClick={() => setShowHarakat(false)}
                className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all truncate ${
                  !showHarakat
                    ? 'border-primary bg-primary-soft text-foreground'
                    : 'border-border bg-background text-muted-foreground hover:border-primary/50'
                }`}
              >
                {dict.settingsPage.harakatHide}
              </button>
            </div>
          </div>
        </div>

        {/* Font Size & Line Spacing Sliders */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-xl border border-border bg-background p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="fontSize" className="font-semibold text-foreground">
                {dict.settingsPage.fontSize}
              </label>
              <span className="font-mono font-bold text-primary-strong">{fontSize}px</span>
            </div>
            <input
              id="fontSize"
              name="fontSize"
              type="range"
              min={16}
              max={36}
              step={1}
              value={fontSize}
              onChange={(e) => {
                setFontSize(Number(e.target.value));
                haptic('selection');
              }}
              className="w-full accent-[#C49A3A] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-muted-foreground font-mono">
              <span>16px</span>
              <span>26px</span>
              <span>36px</span>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-background p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="lineHeight" className="font-semibold text-foreground">
                {dict.settingsPage.lineSpacing}
              </label>
              <span className="font-mono font-bold text-primary-strong">
                {lineHeight.toFixed(1)}×
              </span>
            </div>
            <input
              id="lineHeight"
              name="lineHeight"
              type="range"
              min={1.6}
              max={2.8}
              step={0.1}
              value={lineHeight}
              onChange={(e) => {
                setLineHeight(Number(e.target.value));
                haptic('selection');
              }}
              className="w-full accent-[#C49A3A] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-muted-foreground font-mono">
              <span>1.6×</span>
              <span>2.2×</span>
              <span>2.8×</span>
            </div>
          </div>
        </div>

        <button
          type="submit"
          data-haptic="medium"
          className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold transition-colors"
        >
          {dict.settingsPage.saveReading}
        </button>
      </form>
    </section>
  );
}
