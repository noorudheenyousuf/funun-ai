'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, BookOpen, Languages, Layers, type LucideIcon } from 'lucide-react';

type Key = 'showBookEnglishNames' | 'showCategoryLocalNames';

function Row({
  icon: Icon,
  title,
  desc,
  checked,
  busy,
  onToggle,
}: {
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
          <h2 className="text-sm font-bold text-[#292929]">{title}</h2>
          <p className="text-xs text-[#777777] leading-relaxed mt-1">{desc}</p>
          <p className="text-[11px] font-semibold mt-1.5" style={{ color: checked ? '#967323' : '#777777' }}>
            {checked ? 'Shown' : 'Hidden (Arabic only)'}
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

export function AdminPermissionsClient({
  initialBookEnglish,
  initialCategoryLocal,
  tableMissing,
}: {
  initialBookEnglish: boolean;
  initialCategoryLocal: boolean;
  tableMissing: boolean;
}) {
  const router = useRouter();
  const [values, setValues] = useState<Record<Key, boolean>>({
    showBookEnglishNames: initialBookEnglish,
    showCategoryLocalNames: initialCategoryLocal,
  });
  const [busy, setBusy] = useState<Key | null>(null);
  const [error, setError] = useState<string | null>(null);

  const toggle = async (key: Key) => {
    if (busy) return;
    const next = !values[key];
    setValues((v) => ({ ...v, [key]: next }));
    setBusy(key);
    setError(null);
    try {
      const res = await fetch('/api/v1/admin/display-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not save the setting.');
      router.refresh();
    } catch (e) {
      setValues((v) => ({ ...v, [key]: !next }));
      setError(e instanceof Error ? e.message : 'Could not save the setting.');
    } finally {
      setBusy(null);
    }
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

      <p className="text-xs text-[#777777] flex items-start gap-2">
        <Languages className="w-4 h-4 text-[#C29D3D] shrink-0 mt-0.5" />
        Readers can still search by English or Malayalam names when these are off.
      </p>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">{error}</div>}
    </div>
  );
}
