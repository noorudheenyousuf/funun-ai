'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { LARGE_QUESTION, checkPlan } from '@/lib/admin/money';
import { PLANS, isQuestionTokens } from '@/lib/ai/plans';
import type { ModelPrice } from '@/lib/ai/pricing';
import type { PriceSettings } from '@/lib/admin/aiCost';

const input = 'mt-1 min-h-10 w-full min-w-0 rounded-xl border border-[#E8E3D6] bg-white px-3 text-sm tabular-nums text-[#211C10]';
const label = 'block min-w-0 text-[11.5px] text-[#777777]';
const PARTS = [
  ['input', 'Input $'],
  ['cached', 'Cached $'],
  ['output', 'Output $'],
] as const;

type Typed = Record<string, Record<'input' | 'cached' | 'output', string>>;

const today = () => new Date().toLocaleDateString('en-CA');
const num = (s: string) => (s.trim() === '' ? NaN : Number(s));

/**
 * Prices in dollars as Google and Anthropic print them, the dollar rate and the tokens a question takes.
 * Warns when a plan used up on large questions would lose money, and says how many tokens would stop that.
 * `seen` is the average rupees a question really cost this month.
 */
export function AiPricesCard({
  settings,
  seen,
  onSaved,
}: {
  settings: PriceSettings;
  seen: { standard: number; deep: number };
  onSaved: () => void;
}) {
  const router = useRouter();
  const [typed, setTyped] = useState<Typed>(() =>
    Object.fromEntries(
      settings.models.map(({ model, price }) => [
        model,
        { input: String(price.input), cached: String(price.cached), output: String(price.output) },
      ])
    )
  );
  const [rate, setRate] = useState(String(settings.rate));
  const [from, setFrom] = useState(today);
  const [standard, setStandard] = useState(String(settings.tokens.standard));
  const [deep, setDeep] = useState(String(settings.tokens.deep));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const prices: Record<string, ModelPrice> = Object.fromEntries(
    Object.entries(typed).map(([model, p]) => [model, { input: num(p.input), cached: num(p.cached), output: num(p.output) }])
  );
  // Only what was retyped is sent, so an unchanged box never overrides a rise that is already listed
  const edited = Object.fromEntries(
    settings.models
      .filter(({ model, price }) => PARTS.some(([part]) => prices[model][part] !== price[part]))
      .map(({ model }) => [model, prices[model]])
  );
  const largeCost = (model: string) => {
    const one = (name: string, use: { input: number; output: number }) => {
      const p = prices[name];
      return p ? ((use.input * p.input + use.output * p.output) / 1_000_000) * num(rate) : 0;
    };
    return one(model, LARGE_QUESTION.answer) + one(settings.answer.utility, LARGE_QUESTION.utility);
  };

  const kinds = [
    { id: 'standard', name: 'Standard question', tokens: num(standard), cost: Math.max(largeCost(settings.answer.standard), seen.standard) },
    { id: 'deep', name: 'Deep question', tokens: num(deep), cost: Math.max(largeCost(settings.answer.deep), seen.deep) },
  ].map((k) => ({
    ...k,
    plans: isQuestionTokens(k.tokens) && k.cost > 0 ? PLANS.map((p) => checkPlan(p.rupees, settings.plans[p.id], k.tokens, k.cost)) : [],
  }));
  const losing = kinds.some((k) => k.plans.some((p) => p.worst < 0));

  const save = async () => {
    const lines = kinds.flatMap((k) => k.plans.map((p) => `₹${p.rupees}: ${p.questions} ${k.id} questions`));
    if (!window.confirm(`${losing ? 'WARNING: a plan can lose money with these numbers.\n\n' : ''}${lines.join('\n')}\n\nSave?`)) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch('/api/v1/admin/ai-pricing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, rate: num(rate), standard: num(standard), deep: num(deep), prices: edited }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not save.');
      setMessage({ ok: true, text: 'Saved.' });
      router.refresh();
      onSaved();
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Could not save.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-[20px] border border-[#E8E3D6] bg-white p-4">
      <h2 className="text-[15px] font-bold text-[#211C10]">Prices and tokens</h2>
      <p className="text-xs text-[#777777]">Change these when Google or Anthropic change a price.</p>

      <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {kinds.map((k) => (
          <div
            key={k.id}
            className={`rounded-2xl border p-3 ${k.plans.some((p) => p.worst < 0) ? 'border-red-300 bg-red-50' : 'border-[#E8E3D6]'}`}
          >
            <label className={label}>
              {k.name}: tokens it takes
              <input
                inputMode="numeric"
                className={input}
                value={k.id === 'standard' ? standard : deep}
                onChange={(e) => (k.id === 'standard' ? setStandard : setDeep)(e.target.value.replace(/\D/g, ''))}
              />
            </label>
            {k.plans.map((p) => (
              <p key={p.rupees} className="mt-1.5 text-[12.5px] text-[#211C10]">
                <b>₹{p.rupees}</b>: {p.questions} questions,{' '}
                <b className={p.worst < 0 ? 'text-red-700' : 'text-[#2f7d57]'}>
                  {p.worst < 0 ? 'loss' : 'profit'} ₹{Math.abs(Math.round(p.worst))}
                </b>{' '}
                at worst
              </p>
            ))}
            {k.plans.some((p) => p.worst < 0) && (
              <p role="alert" className="mt-1.5 text-[12.5px] font-bold text-red-700">
                Make it at least {Math.max(...k.plans.map((p) => p.needed)).toLocaleString('en-IN')} tokens.
              </p>
            )}
          </div>
        ))}
      </div>

      <details className="mt-3">
        <summary className="min-h-10 cursor-pointer text-[13px] font-bold text-[#967323]">Model prices and dollar rate</summary>
        <p className="mb-2 text-xs text-[#777777]">
          Dollars per 1 million tokens. Copy from{' '}
          <a className="underline" href="https://ai.google.dev/gemini-api/docs/pricing" target="_blank" rel="noreferrer">
            Google
          </a>{' '}
          or{' '}
          <a className="underline" href="https://www.anthropic.com/pricing" target="_blank" rel="noreferrer">
            Anthropic
          </a>
          .
        </p>
        <div className="space-y-3">
          {settings.models.map(({ model, next }) => (
            <fieldset key={model} className="min-w-0">
              <legend className="text-[13px] font-semibold text-[#211C10] [overflow-wrap:anywhere]">{model}</legend>
              <div className="grid grid-cols-3 gap-2">
                {PARTS.map(([part, name]) => (
                  <label key={part} className={label}>
                    {name}
                    <input
                      inputMode="decimal"
                      className={input}
                      value={typed[model][part]}
                      onChange={(e) => setTyped((t) => ({ ...t, [model]: { ...t[model], [part]: e.target.value } }))}
                    />
                  </label>
                ))}
              </div>
              {next && (
                <p className="mt-1 text-[11.5px] text-amber-800">
                  Already set: from {next.from}, input ${next.input}, output ${next.output}.
                </p>
              )}
            </fieldset>
          ))}
          <div className="grid grid-cols-2 gap-2">
            <label className={label}>
              Rupees for 1 dollar
              <input inputMode="decimal" className={input} value={rate} onChange={(e) => setRate(e.target.value)} />
            </label>
            <label className={label}>
              New prices count from
              <input type="date" className={input} value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
          </div>
        </div>
      </details>

      <button
        type="button"
        disabled={busy}
        onClick={() => void save()}
        className="mt-3 min-h-11 w-full rounded-xl bg-[#123d2c] text-sm font-bold text-white disabled:opacity-60"
      >
        Save
      </button>
      {message && (
        <p role="status" className={`mt-2 text-[13px] font-semibold ${message.ok ? 'text-[#2f7a58]' : 'text-red-700'}`}>
          {message.text}
        </p>
      )}
    </section>
  );
}
