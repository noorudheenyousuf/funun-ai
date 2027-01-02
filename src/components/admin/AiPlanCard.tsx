'use client';

import React, { useState } from 'react';
import { rememberPlan } from '@/components/research/DeepSwitch';
import { PLANS, approxQuestions, formatTokens, type PlanTokens, type QuestionTokens } from '@/lib/ai/plans';

const card = 'rounded-[20px] border border-[#E8E3D6] bg-white p-4';
const heading = 'text-[15px] font-bold text-[#211C10]';

/** The admin's own Free / Paid switch, and the monthly balance of each plan. */
export function AiPlanCard({
  adminPaid: initialPaid,
  tokens: initialTokens,
  question,
  keys,
}: {
  adminPaid: boolean;
  tokens: PlanTokens;
  question: QuestionTokens;
  keys: { gemini: boolean; claude: boolean };
}) {
  const [paid, setPaid] = useState(initialPaid);
  const [tokens, setTokens] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(initialTokens).map(([k, v]) => [k, String(v)]))
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async (body: Record<string, unknown>, done: () => void) => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch('/api/v1/admin/ai-plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not save.');
      done();
      setMessage({ ok: true, text: 'Saved.' });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Could not save.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section className={card}>
        <h2 className={heading}>Your own questions</h2>
        <div role="group" aria-label="Your own questions" className="mt-2 grid grid-cols-2 gap-1 rounded-xl border border-[#E8E3D6] p-1">
          {[false, true].map((value) => (
            <button
              key={String(value)}
              type="button"
              aria-pressed={paid === value}
              disabled={busy || (value && !keys.gemini)}
              onClick={() => void save({ adminPaid: value }, () => {
                setPaid(value);
                rememberPlan(value ? { mode: 'admin', left: null } : null);
              })}
              className={`min-h-10 rounded-lg text-sm font-bold disabled:opacity-50 ${
                paid === value ? 'bg-[#967323] text-white' : 'text-[#777777]'
              }`}
            >
              {value ? 'Paid' : 'Free'}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-[#777777]">
          {!keys.gemini
            ? 'To use Paid, add GEMINI_PAID_API_KEY in Vercel and redeploy.'
            : paid
              ? 'You ask like a paid reader, on the paid keys (costs money). No token limit for you.'
              : 'You ask on the free admin key, as before.'}
        </p>
        {!keys.claude && (
          <p className="mt-1 text-xs text-amber-800">ANTHROPIC_API_KEY is not added, so paid questions are answered by Gemini.</p>
        )}
      </section>

      <section className={card}>
        <h2 className={heading}>Tokens a month in each plan</h2>
        <div className="mt-2 space-y-2">
          {PLANS.map((p) => {
            const n = Number(tokens[p.id]) || 0;
            return (
              <label key={p.id} className="flex items-center gap-3 text-sm text-[#211C10]">
                <b className="w-12 shrink-0">₹{p.rupees}</b>
                <input
                  inputMode="numeric"
                  value={tokens[p.id]}
                  onChange={(e) => setTokens((t) => ({ ...t, [p.id]: e.target.value.replace(/\D/g, '') }))}
                  className="min-h-10 min-w-0 flex-1 rounded-xl border border-[#E8E3D6] px-3 tabular-nums"
                />
                <span className="w-28 shrink-0 text-end text-xs text-[#777777]">
                  {formatTokens(n)}
                  <br />≈ {approxQuestions(n, false, question)} questions
                </span>
              </label>
            );
          })}
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void save({ tokens: Object.fromEntries(Object.entries(tokens).map(([k, v]) => [k, Number(v)])) }, () => {})
          }
          className="mt-3 min-h-11 w-full rounded-xl bg-[#123d2c] text-sm font-bold text-white disabled:opacity-60"
        >
          Save token amounts
        </button>
        {message && (
          <p role="status" className={`mt-2 text-[13px] font-semibold ${message.ok ? 'text-[#2f7a58]' : 'text-red-700'}`}>
            {message.text}
          </p>
        )}
      </section>
    </>
  );
}
