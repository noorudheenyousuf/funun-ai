'use client';

import React, { useState } from 'react';
import { CirclePlay, CircleStop } from 'lucide-react';
import { AdminSheet } from '@/components/admin/AdminSheet';
import type { AiPause } from '@/lib/ai/pause';

const button = 'min-h-11 rounded-xl px-4 text-sm font-bold disabled:opacity-60';

/** Emergency stop: refuses AI for all readers until it is started again. */
export function AiStopCard({ pause, onChange }: { pause: AiPause; onChange: (p: AiPause) => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stopped = pause.paused === true;

  const save = async (paused: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/admin/ai-pause', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paused }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; pause?: AiPause };
      if (!res.ok || !data.pause) throw new Error(data.error || 'Could not save.');
      onChange(data.pause);
      setAsking(false);
    } catch (e) {
      const why = e instanceof Error ? e.message : 'Could not save.';
      setError(`${paused ? 'AI was NOT stopped' : 'AI was not started'}: ${why}`);
    } finally {
      setBusy(false);
    }
  };

  const errorLine = error && (
    <p role="alert" className="mt-2 text-[13px] font-semibold text-red-700 [overflow-wrap:anywhere]">
      {error}
    </p>
  );

  return (
    <section className={`rounded-[20px] border p-4 ${stopped ? 'border-red-200 bg-red-50' : 'border-[#E8E3D6] bg-white'}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-44">
          <p className={`text-[15px] font-bold ${stopped ? 'text-red-800' : 'text-[#292929]'}`}>
            {stopped ? 'AI is stopped for readers' : pause.paused === null ? 'AI switch could not be read' : 'AI is on for readers'}
          </p>
          <p className="text-xs text-[#777777]">
            {stopped && pause.since
              ? `Since ${new Date(pause.since).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })}. You can still ask, to test.`
              : pause.paused === null
                ? 'Readers cannot use AI until it can be read again.'
                : 'Something wrong with the cost? Stop it here.'}
          </p>
        </div>
        {stopped ? (
          <button type="button" disabled={busy} onClick={() => void save(false)} className={`${button} bg-[#146c3a] text-white`}>
            <span className="inline-flex items-center gap-2">
              <CirclePlay className="h-5 w-5" /> {busy ? 'Starting…' : 'Start again'}
            </span>
          </button>
        ) : (
          <button type="button" onClick={() => setAsking(true)} className={`${button} bg-red-700 text-white`}>
            <span className="inline-flex items-center gap-2">
              <CircleStop className="h-5 w-5" /> Stop AI
            </span>
          </button>
        )}
      </div>
      {!asking && errorLine}

      <AdminSheet open={asking} onClose={() => setAsking(false)} title="Stop AI for all readers?">
        <p className="text-sm text-[#555555]">
          No reader can ask AI from this moment. Answers already being written will finish, within a minute. The library, reader
          and Arabic text search keep working. Admins can still ask AI, and that still costs money.
        </p>
        {errorLine}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setAsking(false)} className={`${button} border border-[#E8E3D6] bg-white text-[#292929]`}>
            Cancel
          </button>
          <button type="button" disabled={busy} onClick={() => void save(true)} className={`${button} bg-red-700 text-white`}>
            {busy ? 'Stopping…' : 'Stop AI now'}
          </button>
        </div>
      </AdminSheet>
    </section>
  );
}
