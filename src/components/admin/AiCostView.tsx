'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { CHART_COLORS } from '@/components/admin/charts';
import type { AiCost } from '@/lib/admin/aiCost';

const card = 'rounded-[20px] border border-[#E8E3D6] bg-white p-4';
const heading = 'text-[15px] font-bold text-[#292929]';
const PLANS = [10, 30, 50, 100];

type Who = 'all' | 'readers' | 'admins';

const rupees = (n: number) =>
  `₹${n.toLocaleString('en-IN', n >= 100 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const questions = (n: number) => `${n.toLocaleString('en-IN')} ${n === 1 ? 'question' : 'questions'}`;
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const dayName = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** Smallest round number that fits the value, so the axis reads 0 / 5 / 10 and not 0 / 3.7 / 7.4. */
function niceMax(v: number): number {
  if (v <= 0) return 1;
  const unit = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 4, 5, 10].map((m) => m * unit).find((m) => m >= v)!;
}
const tick = (n: number) => `₹${Number(n.toFixed(2)).toLocaleString('en-IN')}`;

function Switch<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded-xl border border-[#E8E3D6] bg-white p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`min-h-9 rounded-lg px-3 text-[13px] font-semibold ${
            o.value === value ? 'bg-[#967323] text-white' : 'text-[#777777]'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Bar({ name, value, max }: { name: string; value: number; max: number }) {
  return (
    <div>
      <p className="flex justify-between gap-3 text-[13px] text-[#292929]">
        <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
        <b className="shrink-0">{rupees(value)}</b>
      </p>
      <span className="mt-1 block h-2 rounded-r bg-[#F7F0DE]">
        <span
          className="block h-full rounded-r"
          style={{ width: `${max ? (value / max) * 100 : 0}%`, background: CHART_COLORS.goldDark }}
        />
      </span>
    </div>
  );
}

export function AiCostView({ data }: { data: AiCost }) {
  // The server runs in another timezone, so the days are worked out in the browser only
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);
  const [span, setSpan] = useState<7 | 30>(30);
  const [who, setWho] = useState<Who>('all');
  const [picked, setPicked] = useState<number | null>(null);

  const view = useMemo(() => {
    if (!now) return null;
    const days = Array.from({ length: span }, (_, i) => ({
      date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - span + 1 + i),
      cost: 0,
      count: 0,
    }));
    const byKey = new Map(days.map((d) => [dayKey(d.date), d]));
    const models = new Map<string, number>();
    let cost = 0;
    let count = 0;
    let first = -1;
    for (const r of data.rows) {
      const day = byKey.get(dayKey(new Date(r.at)));
      if (!day) continue;
      const i = days.indexOf(day);
      // Counting starts with the first question of anyone, so a quiet group is not overestimated
      if (first < 0 || i < first) first = i;
      if (who !== 'all' && r.admin !== (who === 'admins')) continue;
      day.count += 1;
      count += 1;
      for (const [model, inr] of Object.entries(r.cost)) {
        day.cost += inr;
        cost += inr;
        models.set(model, (models.get(model) || 0) + inr);
      }
    }
    const tracked = first < 0 ? 0 : span - first;
    return {
      days,
      cost,
      count,
      tracked,
      each: count ? cost / count : 0,
      month: tracked ? (cost / tracked) * 30 : 0,
      models: [...models].sort((a, b) => b[1] - a[1]),
    };
  }, [data.rows, now, span, who]);

  const top = niceMax(Math.max(0, ...(view?.days.map((d) => d.cost) || [])));
  const day = view?.days[picked ?? span - 1];

  return (
    <div className="max-w-xl lg:max-w-none mx-auto space-y-2.5 lg:space-y-3">
      <div>
        <h1 className="text-xl lg:text-2xl font-bold text-[#292929]">AI cost</h1>
        <p className="mt-0.5 text-[13px] text-[#777777]">
          What AI Search costs at paid prices. While your keys are on a free plan, you pay ₹0.
        </p>
      </div>

      {data.state !== 'ok' && (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[13px] text-amber-800">
          {data.state === 'no-table'
            ? 'Nothing is being saved yet. Run 0026_ai_usage.sql once in Supabase, SQL Editor.'
            : 'The cost data could not be loaded fully. Reload the page to try again.'}
        </p>
      )}
      {data.unpriced.length > 0 && (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[13px] text-amber-800 [overflow-wrap:anywhere]">
          The real cost is higher than shown: no price is set for {data.unpriced.join(', ')}.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Switch
          label="Period"
          value={span}
          options={[
            { value: 7, label: '7 days' },
            { value: 30, label: '30 days' },
          ]}
          onChange={(v) => {
            setSpan(v);
            setPicked(null);
          }}
        />
        <Switch
          label="Who asked"
          value={who}
          options={[
            { value: 'all', label: 'All' },
            { value: 'readers', label: 'Readers' },
            { value: 'admins', label: 'Admins' },
          ]}
          onChange={setWho}
        />
      </div>

      {!view ? (
        <div className={`${card} h-64`} aria-busy="true" />
      ) : view.count === 0 ? (
        <section className={`${card} py-10 text-center`}>
          <p className="text-[15px] font-bold text-[#292929]">No questions counted yet</p>
          <p className="mt-1 text-[13px] text-[#777777]">
            Ask something in AI Search and its cost shows here. Earlier questions were not measured.
          </p>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 lg:gap-3 items-start">
          <div className="min-w-0 space-y-2.5 lg:space-y-3">
            <section className={card}>
              <p className="text-[13px] text-[#777777]">One question costs</p>
              <p className="text-5xl font-bold leading-tight text-[#292929]">{rupees(view.each)}</p>
              <p className="text-[13px] text-[#777777]">Average of {questions(view.count)}</p>
              <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[#F0EBDC] pt-3">
                <div>
                  <p className="text-xs text-[#777777]">Last {span} days</p>
                  <p className="text-xl font-bold text-[#292929]">{rupees(view.cost)}</p>
                </div>
                <div>
                  <p className="text-xs text-[#777777]">A month at this pace</p>
                  <p className="text-xl font-bold text-[#292929]">{rupees(view.month)}</p>
                </div>
              </div>
              {view.tracked < 7 && (
                <p className="mt-2 text-xs text-[#777777]">
                  Only {view.tracked} {view.tracked === 1 ? 'day' : 'days'} measured so far, so the monthly figure is rough.
                </p>
              )}
            </section>

            <section className={card}>
              <h2 className={heading}>Cost per day</h2>
              <div className="mt-3 flex gap-2">
                <div className="flex h-[180px] flex-col justify-between text-end text-[11px] tabular-nums text-[#777777]" aria-hidden>
                  {[top, top / 2, 0].map((t) => (
                    <span key={t} className="leading-none">{tick(t)}</span>
                  ))}
                </div>
                <div className="relative h-[180px] min-w-0 flex-1 py-[5px]">
                  <div className="absolute inset-x-0 inset-y-[5px] flex flex-col justify-between" aria-hidden>
                    {[0, 1, 2].map((g) => (
                      <span key={g} className="h-px bg-[#E8E3D6]" />
                    ))}
                  </div>
                  <div className="relative flex h-full">
                    {view.days.map((d, i) => (
                      <button
                        key={dayKey(d.date)}
                        type="button"
                        aria-label={`${dayName(d.date)}: ${rupees(d.cost)}, ${questions(d.count)}`}
                        aria-pressed={d === day}
                        onClick={() => setPicked(i)}
                        onMouseEnter={() => setPicked(i)}
                        onFocus={() => setPicked(i)}
                        className="flex min-w-0 flex-1 items-end justify-center px-px"
                      >
                        <span
                          className="block w-full max-w-6 rounded-t"
                          style={{
                            height: `${(d.cost / top) * 100}%`,
                            minHeight: d.cost ? 3 : 0,
                            background: d === day ? '#5f4814' : CHART_COLORS.goldDark,
                          }}
                        />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="mt-1 flex justify-between ps-9 text-[11px] text-[#777777]">
                <span>{dayName(view.days[0].date)}</span>
                <span>Today</span>
              </div>
              {day && (
                <p role="status" className="mt-2 rounded-xl bg-[#F7F0DE] px-3 py-2 text-center text-[13px] text-[#292929]">
                  {dayName(day.date)}: <b>{rupees(day.cost)}</b> for {questions(day.count)}
                </p>
              )}
            </section>
          </div>

          <div className="min-w-0 space-y-2.5 lg:space-y-3">
            <section className={card}>
              <h2 className={heading}>What one reader would cost a month</h2>
              <p className="mb-3 text-xs text-[#777777]">At {rupees(view.each)} a question. Use it to set a price and a limit.</p>
              <div className="space-y-3">
                {PLANS.map((n) => (
                  <Bar key={n} name={`${n} questions`} value={n * view.each} max={PLANS[PLANS.length - 1] * view.each} />
                ))}
              </div>
            </section>

            <section className={card}>
              <h2 className={`${heading} mb-3`}>Which model the money goes to</h2>
              <div className="space-y-3">
                {view.models.map(([model, inr]) => (
                  <Bar key={model} name={model} value={inr} max={view.models[0][1]} />
                ))}
              </div>
            </section>

            <details className={card}>
              <summary className={`${heading} cursor-pointer`}>Prices used</summary>
              <table className="mt-2 w-full text-[13px] text-[#292929]">
                <thead>
                  <tr className="text-xs text-[#777777]">
                    <th className="py-1.5 text-start font-semibold">Dollars per 1M tokens</th>
                    <th className="ps-2 text-end font-semibold">Input</th>
                    <th className="ps-2 text-end font-semibold">Output</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {data.prices.map(({ model, price }) => (
                    <tr key={model} className="border-t border-[#F0EBDC]">
                      <td className="py-1.5 [overflow-wrap:anywhere]">{model}</td>
                      <td className="ps-2 text-end">{price.input}</td>
                      <td className="ps-2 text-end">{price.output}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-[#777777]">
                $1 = ₹{data.usdToInr}. Entered by hand on {data.checkedOn}, so compare with Google&apos;s price page. Tax,
                timed-out calls and the search embedding (a tiny amount) are not included.
              </p>
            </details>
          </div>
        </div>
      )}
    </div>
  );
}
