'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, CheckCheck, Loader2, Undo2 } from 'lucide-react';

async function send(body: Record<string, unknown>): Promise<string | null> {
  try {
    const res = await fetch('/api/v1/admin/ai-feedback/review', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    return data.error || 'Could not update.';
  } catch {
    return 'Network error.';
  }
}

/** Marks one thumbs-down reviewed, or reopens it. */
export function ReviewButton({ id, reviewed }: { id: string; reviewed: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    const err = await send({ id, undo: reviewed });
    setBusy(false);
    if (err) setError(err);
    else router.refresh();
  };

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void run();
        }}
        disabled={busy}
        className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60 ${
          reviewed
            ? 'border border-[#E8E3D6] text-[#777777] hover:border-[#C29D3D]'
            : 'bg-emerald-600 text-white hover:bg-emerald-700'
        }`}
      >
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : reviewed ? <Undo2 className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
        {reviewed ? 'Reopen' : 'Mark reviewed'}
      </button>
      {error && <span className="text-[11px] text-red-600">{error}</span>}
    </span>
  );
}

/** Marks every open thumbs-down reviewed. */
export function ReviewAllButton({ openCount }: { openCount: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (openCount === 0) return null;

  const run = async () => {
    setBusy(true);
    setError(null);
    const err = await send({ all: true });
    setBusy(false);
    if (err) setError(err);
    else router.refresh();
  };

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={() => void run()}
        disabled={busy}
        className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors disabled:opacity-60"
      >
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCheck className="w-4 h-4" />}
        Mark all {openCount} reviewed
      </button>
      {error && <span className="text-[11px] text-red-600">{error}</span>}
    </span>
  );
}
