'use client';

import React, { useState } from 'react';
import { Languages, CheckCircle2, AlertTriangle, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useUI } from '@/components/layout/UIProvider';

interface AdminPermissionsClientProps {
  initialShowEnglish: boolean;
  tableMissing: boolean;
}

export function AdminPermissionsClient({
  initialShowEnglish,
  tableMissing,
}: AdminPermissionsClientProps) {
  const router = useRouter();
  const { setShowBookEnglishNames } = useUI();
  const [enabled, setEnabled] = useState(initialShowEnglish);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleToggle = async () => {
    if (saving) return;
    const nextValue = !enabled;
    setEnabled(nextValue);
    setSaving(true);
    setNotice(null);
    setError(null);

    try {
      const res = await fetch('/api/v1/admin/display-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ showBookEnglishNames: nextValue }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save permission setting.');
      }
      setShowBookEnglishNames(nextValue);
      setNotice(
        nextValue
          ? 'English book & author names are now VISIBLE on cards.'
          : 'English book & author names are now HIDDEN on cards (Arabic only).'
      );
      router.refresh();
    } catch (err) {
      setEnabled(!nextValue);
      setError(err instanceof Error ? err.message : 'Failed to update setting.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {tableMissing && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            Run <code className="font-mono font-semibold">supabase/migrations/0014_app_settings.sql</code> in Supabase SQL Editor to persist global display permissions across all users.
          </span>
        </div>
      )}

      <div className="rounded-2xl border border-[#E8E3D6] bg-white p-5 sm:p-6 space-y-5 shadow-2xs">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-[#F7F0DE] flex items-center justify-center shrink-0">
              <Languages className="w-5 h-5 text-[#967323]" />
            </span>
            <div className="min-w-0 space-y-1">
              <h2 className="text-base font-bold text-[#292929]">
                Show English Names on Book Cards
              </h2>
              <p className="text-xs text-[#777777] leading-relaxed">
                Controls whether English / transliterated titles and author names appear under the Arabic title on book cards across Library and Saved pages.
              </p>
            </div>
          </div>

          {/* Swipe / Pill Toggle Switch */}
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="Toggle English names on book cards"
            disabled={saving}
            onClick={() => void handleToggle()}
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:opacity-60 ${
              enabled ? 'bg-[#C29D3D]' : 'bg-[#E8E3D6]'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                enabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="rounded-xl border border-[#E8E3D6] bg-[#FCFBF7] px-4 py-3 text-xs text-[#777777] flex items-start gap-2.5">
          <Search className="w-4 h-4 text-[#C29D3D] shrink-0 mt-0.5" />
          <span>
            <strong className="text-[#292929]">English Search Always Active:</strong> Even when this toggle is turned <strong>OFF</strong>, users can still search using English or transliterated names in Library, Search, and AI Research.
          </span>
        </div>

        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}
