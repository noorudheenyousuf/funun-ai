'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CHART_COLORS } from '@/components/admin/charts';
import { AiStopCard } from '@/components/admin/AiStopCard';
import type { AiCost } from '@/lib/admin/aiCost';

const card = 'rounded-[20px] border border-[#E8E3D6] bg-white p-4';
const heading = 'text-[15px] font-bold text-[#292929]';
const PLANS = [10, 30, 50, 100];
const REFRESH_MS = 10_000;
const PEOPLE_SHOWN = 8;

type Who = 'all' | 'readers' | 'admins';

const rupees = (n: number) =>
  `₹${n.toLocaleString('en-IN', n >= 100 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dollars = (inr: number, rate: number) => `$${(inr / rate).toFixed(2)}`;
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

const ago = (at: number, now: number) => {
  const min = Math.floor((now - at) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 1440) return `${Math.floor(min / 60)} h ago`;
  return dayName(new Date(at));
};

/** Asks for new questions every few seconds while the page is on screen. */
function useLiveCost(initial: AiCost) {
  const [data, setData] = useState(initial);
  const [offline, setOffline] = useState(false);
  const newest = useRef(initial.rows[0]?.at);

  useEffect(() => {
    let busy = false;
    const load = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const after = newest.current ? `?after=${encodeURIComponent(newest.current)}` : '';
        const res = await fetch(`/api/v1/admin/ai-cost${after}`, { cache: 'no-store' });
        if (!res.ok) throw new Error(String(res.status));
        const next = (await res.json()) as AiCost;
        newest.current = next.rows[0]?.at ?? newest.current;
        setData((old) => {
          const known = new Set(old.rows.map((r) => r.id));
          const prices = new Map([...old.prices, ...next.prices].map((p) => [p.model, p]));
          return {
            ...next,
            rows: [...next.rows.filter((r) => !known.has(r.id)), ...old.rows],
            people: { ...old.people, ...next.people },
            prices: [...prices.values()],
            unpriced: [...new Set([...old.unpriced, ...next.unpriced])],
          };
        });
        setOffline(false);
      } catch {
        setOffline(true);
      } finally {
        busy = false;
      }
    };
    const timer = setInterval(load, REFRESH_MS);
    document.addEventListener('visibilitychange', load);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, []);

  return { data, offline, setPause: (pause: AiCost['pause']) => setData((d) => ({ ...d, pause })) };
}

export function AiCostView({ data: initial }: { data: AiCost }) {
  const { data, offline, setPause } = useLiveCost(initial);
  const [allPeople, setAllPeople] = useState(false);
  // The server runs in another timezone, so the days are worked out in the browser only
  const [now, setNow] = useState<Date | null>(null);
  // Moves on with every refresh, so "2 min ago" and today's date stay right
  useEffect(() => setNow(new Date()), [data]);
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
    const people = new Map<string, { cost: number; today: number; count: number; last: number }>();
    const todayKey = dayKey(now);
    let cost = 0;
    let count = 0;
    let spent = 0;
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
      const userId = r.user ?? '';
      const person = people.get(userId) ?? { cost: 0, today: 0, count: 0, last: 0 };
      people.set(userId, person);
      person.count += 1;
      person.last = Math.max(person.last, Date.parse(r.at));
      for (const [model, inr] of Object.entries(r.cost)) {
        day.cost += inr;
        person.cost += inr;
        if (dayKey(day.date) === todayKey) person.today += inr;
        cost += inr;
        if (r.paid) spent += inr;
        models.set(model, (models.get(model) || 0) + inr);
      }
    }
    const tracked = first < 0 ? 0 : span - first;
    return {
      days,
      cost,
      count,
      spent,
      tracked,
      each: count ? cost / count : 0,
      month: tracked ? (cost / tracked) * 30 : 0,
      today: days[span - 1].cost,
      people: [...people].sort((a, b) => b[1].cost - a[1].cost),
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
          What AI Search costs at paid prices. Only questions asked on the paid keys are really charged; the rest cost ₹0.
        </p>
      </div>

      <AiStopCard pause={data.pause} onChange={setPause} />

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
        <p role="status" className="flex items-center gap-1.5 text-xs text-[#777777]">
          <span className={`h-2 w-2 rounded-full ${offline ? 'bg-amber-500' : 'bg-emerald-600'}`} />
          {offline ? 'Not updating, trying again' : 'Live, updates every 10 seconds'}
        </p>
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
              <div className="mt-3 grid grid-cols-3 gap-3 border-t border-[#F0EBDC] pt-3">
                <div>
                  <p className="text-xs text-[#777777]">Today</p>
                  <p className="text-xl font-bold text-[#292929]">{rupees(view.today)}</p>
                </div>
                <div>
                  <p className="text-xs text-[#777777]">Last {span} days</p>
                  <p className="text-xl font-bold text-[#292929]">{rupees(view.cost)}</p>
                </div>
                <div>
                  <p className="text-xs text-[#777777]">Month, at this pace</p>
                  <p className="text-xl font-bold text-[#292929]">{rupees(view.month)}</p>
                </div>
              </div>
              <p className="mt-3 rounded-xl bg-[#F7F0DE] px-3 py-2 text-[13px] text-[#292929]">
                Really charged (paid keys), last {span} days: <b>{rupees(view.spent)}</b> ({dollars(view.spent, data.usdToInr)})
              </p>
              <p className="mt-1 text-xs text-[#777777]">
                All questions at paid prices: {dollars(view.cost, data.usdToInr)} in {span} days, {dollars(view.today, data.usdToInr)} today.
              </p>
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
              <h2 className={heading}>Who is spending</h2>
              <p className="text-xs text-[#777777]">Last {span} days, highest first</p>
              <ul className="mt-1">
                {(allPeople ? view.people : view.people.slice(0, PEOPLE_SHOWN)).map(([id, p]) => (
                  <li key={id} className="flex items-center justify-between gap-3 border-t border-[#F0EBDC] py-2.5 first:border-t-0">
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-[#292929] [overflow-wrap:anywhere]">
                        {id ? data.people[id] || 'Reader' : 'Deleted accounts'}
                      </p>
                      <p className="text-xs text-[#777777]">
                        {questions(p.count)}, last {ago(p.last, now!.getTime())}
                      </p>
                    </div>
                    <div className="shrink-0 text-end">
                      <b className="block text-[15px] text-[#292929]">{rupees(p.cost)}</b>
                      <span className="text-xs text-[#777777]">{rupees(p.today)} today</span>
                    </div>
                  </li>
                ))}
              </ul>
              {view.people.length > PEOPLE_SHOWN && (
                <button
                  type="button"
                  onClick={() => setAllPeople(!allPeople)}
                  className="mt-1 min-h-10 w-full rounded-xl border border-[#E8E3D6] text-[13px] font-semibold text-[#967323]"
                >
                  {allPeople ? 'Show fewer' : `Show all ${view.people.length}`}
                </button>
              )}
            </section>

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
                $1 = ₹{data.usdToInr}. Entered by hand on {data.checkedOn}, so compare with Google&apos;s and Anthropic&apos;s price pages. Tax,
                timed-out calls and the search embedding (a tiny amount) are not included.
              </p>
            </details>
          </div>
        </div>
      )}
    </div>
  );
}
