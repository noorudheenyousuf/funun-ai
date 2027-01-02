'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, BookOpen, Crown, Languages, Layers, PauseCircle, Type, type LucideIcon } from 'lucide-react';

type CardFont = 'classic' | 'modern' | 'ruqaa';
type Key = 'showBookEnglishNames' | 'showCategoryLocalNames' | 'showProAndNotebook' | 'proSalesPaused';

const CARD_FONTS: Array<{ id: CardFont; name: string; note: string; family: string }> = [
  { id: 'classic', name: 'Amiri', note: 'Classic, like a printed book', family: 'var(--font-amiri)' },
  { id: 'modern', name: 'IBM Plex Sans Arabic', note: 'Modern, the earlier card font', family: 'var(--font-ibm-arabic)' },
  { id: 'ruqaa', name: 'Aref Ruqaa', note: 'Handwritten Ruqah style', family: 'var(--font-ruqaa)' },
];

function Row({
  icon: Icon,
  title,
  desc,
  checked,
  busy,
  onToggle,
  offText = 'Hidden (Arabic only)',
  onText = 'Shown',
}: {
  offText?: string;
  onText?: string;
  icon: LucideIcon;
  title: string;
  desc: string;
  checked: boolean;
  busy: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 p-4 sm:p-5">
      <div className="flex items-start gap-3 min-w-0">
        <span className="w-10 h-10 rounded-xl bg-[#F7F0DE] flex items-center justify-center shrink-0">
          <Icon className="w-5 h-5 text-[#967323]" />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-[#211C10]">{title}</h2>
          <p className="text-xs text-[#777777] leading-relaxed mt-1">{desc}</p>
          <p className="text-[11px] font-semibold mt-1.5" style={{ color: checked ? '#967323' : '#777777' }}>
            {checked ? onText : offText}
          </p>
        </div>
      </div>
      <button
        type="button"
        role="switch"
        dir="ltr"
        aria-checked={checked}
        aria-label={title}
        disabled={busy}
        onClick={onToggle}
        className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors disabled:opacity-60 ${
          checked ? 'bg-[#C29D3D]' : 'bg-[#E8E3D6]'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-6 w-6 rounded-full bg-white shadow-sm transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

type FontKey = 'cardFont' | 'categoryFont';

function FontPicker({
  title,
  desc,
  sample,
  value,
  disabled,
  onChoose,
}: {
  title: string;
  desc: string;
  sample: string;
  value: CardFont;
  disabled: boolean;
  onChoose: (font: CardFont) => void;
}) {
  return (
      <div className="rounded-2xl border border-[#E8E3D6] bg-white shadow-2xs p-4 sm:p-5 space-y-4">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-xl bg-[#F7F0DE] flex items-center justify-center shrink-0">
            <Type className="w-5 h-5 text-[#967323]" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[#211C10]">{title}</h2>
            <p className="text-xs text-[#777777] leading-relaxed mt-1">
              {desc}
            </p>
          </div>
        </div>
        <div role="radiogroup" aria-label={title} className="grid gap-3 sm:grid-cols-3">
          {CARD_FONTS.map((f) => {
            const on = value === f.id;
            return (
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={disabled}
                onClick={() => onChoose(f.id)}
                className={`rounded-2xl border-2 p-4 text-left transition-colors disabled:opacity-60 ${
                  on ? 'border-[#C29D3D] bg-[#FBF7EB]' : 'border-[#E8E3D6] bg-white'
                }`}
              >
                <span
                  lang="ar"
                  dir="rtl"
                  style={{ fontFamily: f.family }}
                  className="block text-right text-lg font-bold leading-loose text-[#211C10]"
                >
                  {sample}
                </span>
                <span className="mt-2 flex items-center justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block text-xs font-bold text-[#211C10]">{f.name}</span>
                    <span className="block text-[11px] text-[#777777]">{f.note}</span>
                  </span>
                  {on && <span className="shrink-0 text-[11px] font-semibold text-[#967323]">In use</span>}
                </span>
              </button>
            );
          })}
        </div>
      </div>
  );
}

export function AdminPermissionsClient({
  initialBookEnglish,
  initialCategoryLocal,
  initialCardFont,
  initialCategoryFont,
  initialProAndNotebook,
  initialSalesPaused,
  tableMissing,
}: {
  initialSalesPaused: boolean;
  initialProAndNotebook: boolean;
  initialBookEnglish: boolean;
  initialCategoryLocal: boolean;
  initialCardFont: CardFont;
  initialCategoryFont: CardFont;
  tableMissing: boolean;
}) {
  const router = useRouter();
  const [values, setValues] = useState<Record<Key, boolean>>({
    showBookEnglishNames: initialBookEnglish,
    showCategoryLocalNames: initialCategoryLocal,
    showProAndNotebook: initialProAndNotebook,
    proSalesPaused: initialSalesPaused,
  });
  const [cardFont, setCardFont] = useState<CardFont>(initialCardFont);
  const [categoryFont, setCategoryFont] = useState<CardFont>(initialCategoryFont);
  const [busy, setBusy] = useState<Key | FontKey | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = async (key: Key | FontKey, value: boolean | CardFont, undo: () => void) => {
    setBusy(key);
    setError(null);
    try {
      const res = await fetch('/api/v1/admin/display-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not save the setting.');
      router.refresh();
    } catch (e) {
      undo();
      setError(e instanceof Error ? e.message : 'Could not save the setting.');
    } finally {
      setBusy(null);
    }
  };

  const toggle = async (key: Key) => {
    if (busy) return;
    const next = !values[key];
    setValues((v) => ({ ...v, [key]: next }));
    await save(key, next, () => setValues((v) => ({ ...v, [key]: !next })));
  };

  const chooseFont = async (key: FontKey, next: CardFont) => {
    const [current, set] = key === 'cardFont' ? [cardFont, setCardFont] : [categoryFont, setCategoryFont];
    if (busy || next === current) return;
    set(next);
    await save(key, next, () => set(current));
  };

  return (
    <div className="space-y-4">
      {tableMissing && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            Run <code className="font-mono font-semibold">supabase/migrations/0014_app_settings.sql</code> in the Supabase SQL editor so these
            settings can be saved.
          </span>
        </div>
      )}

      <div className="rounded-2xl border border-[#E8E3D6] bg-white shadow-2xs divide-y divide-[#E8E3D6] lg:grid lg:grid-cols-2 lg:divide-y-0 lg:divide-x">
        <Row
          icon={BookOpen}
          title="English title and author on book cards"
          desc="Shows the English (or transliterated) title and author name under the Arabic ones in the library, shelf and related books."
          checked={values.showBookEnglishNames}
          busy={busy === 'showBookEnglishNames'}
          onToggle={() => void toggle('showBookEnglishNames')}
        />
        <Row
          icon={Layers}
          title="Local name on discipline cards"
          desc="Shows the small English or Malayalam name under the Arabic discipline name. Turn it off to show Arabic only."
          checked={values.showCategoryLocalNames}
          busy={busy === 'showCategoryLocalNames'}
          onToggle={() => void toggle('showCategoryLocalNames')}
        />
      </div>

      <div className="rounded-2xl border border-[#E8E3D6] bg-white shadow-2xs">
        <Row
          icon={Crown}
          title="Show Pro and Notebook to everyone"
          desc="Adds both cards to every reader's Profile page. Off: only admins and test accounts see them."
          offText="Hidden from readers"
          checked={values.showProAndNotebook}
          busy={busy === 'showProAndNotebook'}
          onToggle={() => void toggle('showProAndNotebook')}
        />
        <div className="border-t border-[#E8E3D6]">
          <Row
            icon={PauseCircle}
            title="Stop new plan sales"
            desc="Nobody can buy a plan. Readers who have one keep it until it ends, and you can still give plans on the Users page."
            onText="Sales are stopped"
            offText="Sales are open"
            checked={values.proSalesPaused}
            busy={busy === 'proSalesPaused'}
            onToggle={() => void toggle('proSalesPaused')}
          />
        </div>
      </div>

      <FontPicker
        title="Arabic font on book cards"
        desc="Used on the book cards in the Library and My Shelf, for every reader. The reading page has its own font setting."
        sample="تحفة المحتاج في شرح المنهاج"
        value={cardFont}
        disabled={busy !== null}
        onChoose={(f) => void chooseFont('cardFont', f)}
      />
      <FontPicker
        title="Arabic font of discipline names"
        desc="Used on the discipline cards in the Library, for every reader."
        sample="أصول الفقه وقواعده"
        value={categoryFont}
        disabled={busy !== null}
        onChoose={(f) => void chooseFont('categoryFont', f)}
      />

      <p className="text-xs text-[#777777] flex items-start gap-2">
        <Languages className="w-4 h-4 text-[#C29D3D] shrink-0 mt-0.5" />
        Readers can still search by English or Malayalam names when these are off.
      </p>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">{error}</div>}
    </div>
  );
}
