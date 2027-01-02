'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CHART_COLORS } from '@/components/admin/charts';
import { AiPricesCard } from '@/components/admin/AiPricesCard';
import { AiStopCard } from '@/components/admin/AiStopCard';
import { PLANS } from '@/lib/ai/plans';
import { AI_GST, RAZORPAY_FEE, coveredUpTo, netLeft } from '@/lib/admin/money';
import type { AiCost } from '@/lib/admin/aiCost';

const card = 'rounded-[20px] border border-[#E8E3D6] bg-white p-4';
const heading = 'text-[15px] font-bold text-[#211C10]';
const REFRESH_MS = 10_000;
const PEOPLE_SHOWN = 10;
const GREEN = '#2f7d57';
const RED = '#c93a32';

type Month = 'this' | 'last';
type Kind = 'paying' | 'given' | 'admin';

const KINDS: { id: Kind; label: string }[] = [
  { id: 'paying', label: 'Readers who paid' },
  { id: 'given', label: 'Plans you gave, and test payments' },
  { id: 'admin', label: 'You (admin)' },
];

const rupees = (n: number) =>
  `${n < 0 ? '−' : ''}₹${Math.abs(n).toLocaleString('en-IN', Math.abs(n) >= 1000 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const questions = (n: number) => `${n.toLocaleString('en-IN')} ${n === 1 ? 'question' : 'questions'}`;
const dayName = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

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
          return {
            ...next,
            rows: [...next.rows.filter((r) => !known.has(r.id)), ...old.rows],
            people: { ...old.people, ...next.people },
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
  const [month, setMonth] = useState<Month>('this');
  const [picked, setPicked] = useState<number | null>(null);

  const view = useMemo(() => {
    if (!now) return null;
    const first = new Date(now.getFullYear(), now.getMonth() - (month === 'last' ? 1 : 0), 1);
    const end = new Date(first.getFullYear(), first.getMonth() + 1, 1);
    const inMonth = (at: string) => Date.parse(at) >= first.getTime() && Date.parse(at) < end.getTime();
    const days = Array.from({ length: new Date(end.getTime() - 1).getDate() }, (_, i) => ({
      date: new Date(first.getFullYear(), first.getMonth(), i + 1),
      cost: 0,
    }));
    const payers = new Set(data.payments.map((p) => p.user));
    const people = new Map<string, { kind: Kind; paid: number; cost: number; count: number; last: number }>();
    const person = (id: string, kind: Kind) => {
      const found = people.get(id) ?? { kind, paid: 0, cost: 0, count: 0, last: 0 };
      people.set(id, found);
      return found;
    };
    const average = {
      standard: { cost: 0, count: 0, top: 0, topAdmin: false },
      deep: { cost: 0, count: 0, top: 0, topAdmin: false },
    };
    let spent = 0;
    let today = 0;
    let received = 0;
    let free = 0;
    for (const p of data.payments) {
      if (!inMonth(p.at)) continue;
      received += p.rupees;
      person(p.user ?? '', 'paying').paid += p.rupees;
    }
    for (const r of data.rows) {
      if (!inMonth(r.at)) continue;
      // A free question costs nothing: only its number is shown
      if (!r.paid) {
        free += 1;
        continue;
      }
      const who = person(r.user ?? '', r.admin ? 'admin' : payers.has(r.user) ? 'paying' : 'given');
      who.cost += r.cost;
      who.count += 1;
      who.last = Math.max(who.last, Date.parse(r.at));
      spent += r.cost;
      const at = new Date(r.at);
      days[at.getDate() - 1].cost += r.cost;
      if (at.toDateString() === now.toDateString()) today += r.cost;
      const kind = r.deep ? average.deep : average.standard;
      kind.cost += r.cost;
      kind.count += 1;
      if (r.cost > kind.top) {
        kind.top = r.cost;
        kind.topAdmin = r.admin;
      }
    }
    return {
      days,
      spent,
      today,
      received,
      free,
      average,
      left: netLeft(received, spent),
      kinds: KINDS.map((k) => {
        const mine = [...people.values()].filter((p) => p.kind === k.id);
        return { ...k, people: mine.length, cost: mine.reduce((n, p) => n + p.cost, 0), count: mine.reduce((n, p) => n + p.count, 0) };
      }),
      people: [...people].sort((a, b) => b[1].cost - a[1].cost),
    };
  }, [data.rows, data.payments, now, month]);

  const top = Math.max(1, ...(view?.days.map((d) => d.cost) || []));
  const lastDay = view ? (month === 'this' ? now!.getDate() - 1 : view.days.length - 1) : 0;
  const day = view?.days[picked ?? lastDay];
  const loss = (view?.left ?? 0) < 0;

  return (
    <div className="max-w-xl md:max-w-none mx-auto space-y-2.5 lg:space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl lg:text-2xl font-bold text-[#211C10]">AI cost</h1>
        <div role="group" aria-label="Month" className="flex rounded-xl border border-[#E8E3D6] bg-white p-1">
          {(['this', 'last'] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={m === month}
              onClick={() => {
                setMonth(m);
                setPicked(null);
              }}
              className={`min-h-9 rounded-lg px-3 text-[13px] font-semibold ${m === month ? 'bg-[#967323] text-white' : 'text-[#777777]'}`}
            >
              {m === 'this' ? 'This month' : 'Last month'}
            </button>
          ))}
        </div>
      </div>
      <p role="status" className="flex items-center gap-1.5 text-xs text-[#777777]">
        <span className={`h-2 w-2 rounded-full ${offline ? 'bg-amber-500' : 'bg-emerald-600'}`} />
        {offline ? 'Not updating, trying again' : 'Live, updates every 10 seconds'}
      </p>

      {data.state !== 'ok' && (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[13px] text-amber-800">
          {data.state === 'no-table'
            ? 'Nothing is being saved yet. Run 0026_ai_usage.sql once in Supabase, SQL Editor.'
            : 'Some of the data could not be loaded. Reload the page to try again.'}
        </p>
      )}
      {data.unpriced.length > 0 && (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[13px] text-amber-800 [overflow-wrap:anywhere]">
          The real cost is higher than shown: no price is set for {data.unpriced.join(', ')}.
        </p>
      )}

      {!view ? (
        <div className={`${card} h-64`} aria-busy="true" />
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 lg:gap-3">
            <section className="rounded-[20px] border p-4" style={{ borderColor: loss ? RED : GREEN, background: loss ? '#fdf1f0' : '#f0f8f3' }}>
              <p className="text-[13px] font-semibold" style={{ color: loss ? RED : GREEN }}>
                {loss ? 'Loss' : 'Profit'} {month === 'this' ? 'this month' : 'last month'}
              </p>
              <p className="text-5xl font-bold leading-tight tabular-nums" style={{ color: loss ? RED : GREEN }}>
                {rupees(Math.abs(view.left))}
              </p>
              <dl className="mt-3 space-y-1 text-[13.5px] text-[#211C10] tabular-nums">
                {[
                  ['Readers paid', rupees(view.received)],
                  ['Razorpay fee', rupees(-view.received * RAZORPAY_FEE)],
                  ['AI used', rupees(-view.spent)],
                  [`GST on AI (${AI_GST * 100}%)`, rupees(-view.spent * AI_GST)],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-3">
                    <dt className="text-[#55524a]">{label}</dt>
                    <dd className="font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className={card}>
              <p className="text-[13px] text-[#777777]">AI used {month === 'this' ? 'this month' : 'last month'}, before GST</p>
              <p className="text-4xl font-bold tabular-nums text-[#211C10]">{rupees(view.spent)}</p>
              {month === 'this' && (
                <p className="text-[13px] text-[#211C10]">
                  Today: <b>{rupees(view.today)}</b>
                </p>
              )}
              <ul className="mt-2">
                {view.kinds.map((k) => (
                  <li key={k.id} className="flex items-center justify-between gap-3 border-t border-[#F0EBDC] py-2">
                    <span className="min-w-0 text-[13px] text-[#211C10]">
                      {k.label}
                      <span className="block text-xs text-[#777777]">{questions(k.count)}</span>
                    </span>
                    <b className="shrink-0 text-[15px] tabular-nums text-[#211C10]">{rupees(k.cost)}</b>
                  </li>
                ))}
                <li className="flex items-center justify-between gap-3 border-t border-[#F0EBDC] pt-2 text-[13px] text-[#211C10]">
                  <span>Free questions ({view.free.toLocaleString('en-IN')})</span>
                  <b className="text-[15px]">₹0</b>
                </li>
              </ul>
            </section>
          </div>

          <div className="grid grid-cols-2 gap-2.5 lg:gap-3">
            {(
              [
                ['One standard question', view.average.standard, data.settings.tokens.standard],
                ['One deep question', view.average.deep, data.settings.tokens.deep],
              ] as const
            ).map(([label, a, tokens]) => {
              const covered = coveredUpTo(
                PLANS.map((p) => ({ rupees: p.rupees, questions: Math.floor(data.settings.plans[p.id] / tokens) }))
              );
              const average = a.count ? a.cost / a.count : 0;
              return (
                <section key={label} className={card}>
                  <p className="text-xs text-[#777777]">{label}</p>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                    <p className="text-2xl font-bold tabular-nums" style={{ color: average > covered ? RED : '#292929' }}>
                      {a.count ? rupees(average) : '–'}
                    </p>
                    {a.count > 0 && (
                      // The admin's own research costs more than any plan reader's question can, so it is not an alarm
                      <p className="text-xs tabular-nums" style={{ color: a.top > covered && !a.topAdmin ? RED : '#777777' }}>
                        Highest <b>{rupees(a.top)}</b>
                        {a.topAdmin ? ' (admin)' : ''}
                      </p>
                    )}
                  </div>
                  <p className="text-xs text-[#777777]">Average of {a.count.toLocaleString('en-IN')}</p>
                  <p className="mt-1 text-xs text-[#777777]">Covered up to {rupees(covered)}</p>
                </section>
              );
            })}
          </div>

          <section className={card}>
            <h2 className={heading}>Each person</h2>
            <p className="text-xs text-[#777777]">Highest cost first. Red means they cost more than they paid this month.</p>
            {view.people.length === 0 ? (
              <p className="py-4 text-center text-[13px] text-[#777777]">No paid questions or payments in this month.</p>
            ) : (
              <>
                <div className="mt-3 hidden grid-cols-[1fr_110px_110px_130px] gap-3 text-xs font-semibold text-[#777777] lg:grid">
                  <span>Person</span>
                  <span className="text-end">Paid</span>
                  <span className="text-end">AI used</span>
                  <span className="text-end">Left</span>
                </div>
                <ul className="mt-1">
                  {(allPeople ? view.people : view.people.slice(0, PEOPLE_SHOWN)).map(([id, p]) => {
                    const left = netLeft(p.paid, p.cost);
                    const amounts = [
                      ['Paid', p.paid ? rupees(p.paid) : '–'],
                      ['AI used', rupees(p.cost)],
                      ['Left', rupees(left)],
                    ];
                    return (
                      <li key={id} className="border-t border-[#F0EBDC] py-2.5 first:border-t-0 lg:grid lg:grid-cols-[1fr_110px_110px_130px] lg:items-center lg:gap-3">
                        <div className="min-w-0">
                          <p className="text-[13.5px] font-semibold text-[#211C10] [overflow-wrap:anywhere]">
                            {id ? data.people[id] || 'Reader' : 'Deleted accounts'}
                          </p>
                          <p className="text-xs text-[#777777]">
                            {KINDS.find((k) => k.id === p.kind)!.label} · {questions(p.count)}
                            {p.last ? `, last ${ago(p.last, now!.getTime())}` : ''}
                          </p>
                        </div>
                        <dl className="mt-1.5 grid grid-cols-3 gap-2 lg:contents">
                          {amounts.map(([label, value]) => (
                            <div key={label} className="lg:text-end">
                              <dt className="text-[11px] text-[#777777] lg:sr-only">{label}</dt>
                              <dd className="text-sm font-bold tabular-nums" style={{ color: label === 'Left' && left < 0 ? RED : '#292929' }}>
                                {value}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </li>
                    );
                  })}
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
              </>
            )}
          </section>

          <section className={card}>
            <h2 className={heading}>AI used per day</h2>
            <div className="mt-3 flex h-[140px] border-b border-[#E8E3D6]">
              {view.days.map((d, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`${dayName(d.date)}: ${rupees(d.cost)}`}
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
            {day && (
              <p role="status" className="mt-2 rounded-xl bg-[#F7F0DE] px-3 py-2 text-center text-[13px] text-[#211C10]">
                {dayName(day.date)}: <b>{rupees(day.cost)}</b>
              </p>
            )}
          </section>
        </>
      )}

      {view && (
        <AiPricesCard
          settings={data.settings}
          seen={{
            standard: view.average.standard.count ? view.average.standard.cost / view.average.standard.count : 0,
            deep: view.average.deep.count ? view.average.deep.cost / view.average.deep.count : 0,
          }}
          // Old rows are worked out again at the new prices
          onSaved={() => window.location.reload()}
        />
      )}

      <AiStopCard pause={data.pause} onChange={setPause} />

      <p className="text-xs leading-relaxed text-[#777777]">
        These are the app&apos;s own estimate for AI Search only, at prices last changed on {data.checkedOn}. Notebook, book
        indexing and monthly fees (Vercel, Supabase) are not included. The exact figure is in{' '}
        <a href="https://aistudio.google.com/billing" target="_blank" rel="noreferrer" className="font-semibold text-[#967323] underline">
          Google&apos;s billing page
        </a>
        .
      </p>
    </div>
  );
}
