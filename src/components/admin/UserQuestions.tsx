'use client';

import React, { useEffect, useState } from 'react';
import type { UserQuestions } from '@/lib/admin/userQuestions';

const rupees = (n: number) => `₹${n.toFixed(2)}`;
const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });

/** The body of the "AI questions" sheet: totals, then each question with its cost. */
export function UserQuestionList({ userId }: { userId: string }) {
  const [data, setData] = useState<UserQuestions | null>(null);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    let live = true;
    setBusy(true);
    setError(null);
    fetch(`/api/v1/admin/user-questions?userId=${userId}&offset=${offset}`)
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || 'Could not load the questions.');
        if (live) setData((old) => (offset && old ? { ...body, questions: [...old.questions, ...body.questions] } : body));
      })
      .catch((e) => live && setError(e instanceof Error ? e.message : 'Could not load the questions.'))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [userId, offset]);

  return (
    <div className="space-y-2.5 text-[12.5px] text-[#77736a]">
      {data && (
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-[20px] border border-[#E8E3D6] bg-white p-3.5">
            <b className="block text-xl text-[#292929] tabular-nums">{data.total}</b>
            questions
          </div>
          <div className="rounded-[20px] border border-[#E8E3D6] bg-white p-3.5">
            <b className="block text-xl text-[#292929] tabular-nums">{rupees(data.paidRupees)}</b>
            charged, before GST
          </div>
        </div>
      )}
      {data && data.questions.length > 0 && (
        <ul className="rounded-[20px] border border-[#E8E3D6] bg-white px-3.5 divide-y divide-[#F0EBDC]">
          {data.questions.map((q) => (
            <li key={q.id} className="flex items-start gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p dir="auto" className={`[overflow-wrap:anywhere] ${q.question ? 'text-[13.5px] font-semibold text-[#292929]' : 'italic'}`}>
                  {q.question ?? 'Chat deleted'}
                </p>
                <p className="mt-0.5 text-[11.5px]">
                  {when(q.at)} · {q.models.join(', ')}
                </p>
              </div>
              <div className="shrink-0 text-end">
                <b className="block text-[13.5px] text-[#292929] tabular-nums">{q.paid ? rupees(q.rupees) : 'Free'}</b>
                {!q.paid && q.rupees > 0 && <span className="text-[11px] tabular-nums">worth {rupees(q.rupees)}</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {data && data.total === 0 && <p className="py-6 text-center">No AI questions yet.</p>}
      {busy && <p className="py-4 text-center">Loading…</p>}
      {error && <p role="alert" className="font-semibold text-red-700">{error}</p>}
      {data?.more && !busy && (
        <button
          type="button"
          onClick={() => setOffset(data.questions.length)}
          className="w-full rounded-xl border border-[#E8E3D6] bg-white p-3 text-sm font-bold text-[#967323]"
        >
          Show more
        </button>
      )}
    </div>
  );
}
