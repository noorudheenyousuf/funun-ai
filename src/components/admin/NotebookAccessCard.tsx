'use client';

import React, { useState } from 'react';
import { AlertTriangle, Check, Loader2, NotebookPen } from 'lucide-react';

type Mode = 'admins' | 'testers' | 'everyone';

export interface NotebookReader {
  id: string;
  name: string;
  email: string;
  tester: boolean;
}

const MODES: Array<{ id: Mode; label: string; hint: string }> = [
  { id: 'admins', label: 'Admins only', hint: 'Admins and the test accounts set in Vercel.' },
  { id: 'testers', label: 'Chosen readers', hint: 'Only the readers ticked below, if they have AI.' },
  { id: 'everyone', label: 'Everyone with AI', hint: 'Beta 20 members and people with a plan.' },
];

export function NotebookAccessCard({
  initialMode,
  initialReaders,
  limits,
  tableMissing,
}: {
  initialMode: Mode;
  initialReaders: NotebookReader[];
  limits: string;
  tableMissing: boolean;
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [readers, setReaders] = useState(initialReaders);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = async (key: string, body: object, onSaved: () => void) => {
    if (busy) return;
    setBusy(key);
    setError(null);
    try {
      const res = await fetch('/api/v1/admin/notebook-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not save the setting.');
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the setting.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="rounded-2xl border border-[#E8E3D6] bg-white shadow-2xs p-4 sm:p-5 space-y-4">
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-xl bg-[#F7F0DE] flex items-center justify-center shrink-0">
          <NotebookPen className="w-5 h-5 text-[#967323]" />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-[#292929]">Who can use FUNOON NOTEBOOK</h2>
          <p className="text-xs text-[#777777] leading-relaxed mt-1">{limits}</p>
        </div>
      </div>

      {tableMissing && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span className="min-w-0 break-words">
            Run <code className="font-mono font-semibold break-all">0024_notebook_uploads.sql</code> and then{' '}
            <code className="font-mono font-semibold break-all">0032_notebook_beta.sql</code> in the Supabase SQL editor before opening it.
          </span>
        </div>
      )}

      <div role="radiogroup" aria-label="Who can use FUNOON NOTEBOOK" className="grid gap-2 sm:grid-cols-3">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={mode === m.id}
            disabled={busy !== null || (tableMissing && m.id !== 'admins')}
            onClick={() => mode !== m.id && void save(m.id, { mode: m.id }, () => setMode(m.id))}
            className={`rounded-xl border px-3.5 py-3 text-start transition-colors disabled:opacity-60 ${
              mode === m.id ? 'border-[#C29D3D] bg-[#F7F0DE]' : 'border-[#E8E3D6] hover:border-[#C29D3D]'
            }`}
          >
            <span className="flex items-center gap-2 text-sm font-semibold text-[#292929]">
              {m.label}
              {busy === m.id && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#967323]" />}
            </span>
            <span className="block text-xs text-[#777777] mt-0.5">{m.hint}</span>
          </button>
        ))}
      </div>

      {mode === 'testers' && (
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#777777]">
            {readers.filter((r) => r.tester).length} of {readers.length} readers chosen
          </p>
          <div className="max-h-80 overflow-y-auto">
            {readers.map((r) => (
              <button
                key={r.id}
                type="button"
                role="checkbox"
                aria-checked={r.tester}
                disabled={busy !== null}
                onClick={() =>
                  void save(r.id, { userId: r.id, tester: !r.tester }, () =>
                    setReaders((prev) => prev.map((x) => (x.id === r.id ? { ...x, tester: !r.tester } : x)))
                  )
                }
                className="w-full rounded-xl px-2 py-2.5 flex items-center gap-3 text-start hover:bg-[#F7F0DE]/60 disabled:opacity-60"
              >
                <span
                  className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 ${
                    r.tester ? 'bg-[#C29D3D] border-[#C29D3D] text-white' : 'border-[#CFC8B6]'
                  }`}
                >
                  {busy === r.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : r.tester && <Check className="w-3.5 h-3.5" />}
                </span>
                <span className="min-w-0">
                  <span dir="auto" className="block truncate text-sm text-[#292929]">{r.name || r.email}</span>
                  <span className="block truncate text-xs text-[#777777]">{r.email}</span>
                </span>
              </button>
            ))}
            {readers.length === 0 && <p className="py-4 text-xs text-[#777777]">No readers have signed up yet.</p>}
          </div>
        </div>
      )}

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">{error}</div>}
    </section>
  );
}
