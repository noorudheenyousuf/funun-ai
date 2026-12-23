'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Minus, Plus, UserMinus, UserPlus } from 'lucide-react';
import { AdminSheet } from '@/components/admin/AdminSheet';
import { CHART_COLORS } from '@/components/admin/charts';
import type { BetaMember, BetaOverview } from '@/lib/admin/betaMembers';

const SEATS = 20;
const MAX_LIMIT = 8;
const SUGGESTED = 6;
const card = 'rounded-[20px] border border-[#E8E3D6] bg-white p-4';
const button = 'min-h-11 rounded-xl px-4 text-sm font-bold disabled:opacity-60';
const questions = (n: number) => `${n} ${n === 1 ? 'question' : 'questions'}`;

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[13px] text-amber-800 [overflow-wrap:anywhere]">
      {children}
    </p>
  );
}

export function AdminBetaClient({ initial }: { initial: BetaOverview }) {
  const [data, setData] = useState(initial);
  const [adding, setAdding] = useState(false);
  const [who, setWho] = useState('');
  const [leaving, setLeaving] = useState<BetaMember | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (body: Record<string, unknown>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/admin/beta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const next = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(next.error || 'Could not save.');
      setData(next as BetaOverview);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (value: string) => {
    if (await send({ action: 'add', who: value })) {
      setWho('');
      setAdding(false);
    }
  };

  const matches = useMemo(() => {
    const q = who.trim().toLowerCase();
    return data.others.filter((p) => !q || `${p.name} ${p.code} ${p.email}`.toLowerCase().includes(q)).slice(0, SUGGESTED);
  }, [data.others, who]);

  const { members, limit } = data;
  const full = members.length >= SEATS;
  const today = members.reduce((n, m) => n + m.days[6], 0);
  const top = Math.max(limit, ...members.flatMap((m) => m.days));
  const errorLine = error && (
    <p role="alert" className="mt-2 text-[13px] font-semibold text-red-700 [overflow-wrap:anywhere]">
      {error}
    </p>
  );

  return (
    <div className="max-w-xl lg:max-w-none mx-auto space-y-2.5 lg:space-y-3">
      <div>
        <Link href="/admin/users" className="inline-flex min-h-9 items-center gap-1.5 text-[13px] font-semibold text-[#967323]">
          <ArrowLeft className="h-4 w-4" /> Users
        </Link>
        <h1 className="text-xl lg:text-2xl font-bold text-[#292929]">Beta 20</h1>
        <p className="mt-0.5 text-[13px] text-[#777777]">They use AI for free on the separate beta key. Other free users have no AI.</p>
      </div>

      {data.state === 'no-table' && <Notice>Run 0027_beta20.sql once in Supabase, SQL Editor. Until then nobody can be added.</Notice>}
      {data.state === 'failed' && <Notice>The beta list could not be loaded. Reload the page to try again.</Notice>}
      {data.key === 'missing' && (
        <Notice>GEMINI_BETA_API_KEY is not set in Vercel, so beta members get no answers. Add it, then redeploy.</Notice>
      )}
      {data.key === 'same' && (
        <Notice>
          The beta key is the same as GEMINI_API_KEY. When you turn on billing there, beta questions will cost money. Use a key from a
          separate project.
        </Notice>
      )}

      {data.state === 'ok' && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 lg:gap-3">
            <section className={`${card} flex items-center justify-between gap-3`}>
              <div>
                <p className="text-3xl font-bold leading-tight text-[#292929]">
                  {members.length} <span className="text-lg text-[#777777]">of {SEATS}</span>
                </p>
                <p className="text-[13px] text-[#777777]">{questions(today)} today</p>
              </div>
              <button
                type="button"
                disabled={full}
                onClick={() => {
                  setError(null);
                  setAdding(true);
                }}
                className={`${button} bg-[#967323] text-white`}
              >
                <span className="inline-flex items-center gap-2">
                  <UserPlus className="h-5 w-5" /> {full ? 'Full' : 'Add'}
                </span>
              </button>
            </section>

            <section className={`${card} flex items-center justify-between gap-3`}>
              <div className="min-w-0">
                <p className="text-[15px] font-bold text-[#292929]">Questions a day, each</p>
                <p className="text-xs text-[#777777]">5 is safe. Above 6 the free quota may run out.</p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  aria-label="One less"
                  disabled={busy || limit <= 1}
                  onClick={() => void send({ action: 'limit', limit: limit - 1 })}
                  className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#E8E3D6] text-[#292929] disabled:opacity-40"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <b role="status" className="w-9 text-center text-xl text-[#292929]">{limit}</b>
                <button
                  type="button"
                  aria-label="One more"
                  disabled={busy || limit >= MAX_LIMIT}
                  onClick={() => void send({ action: 'limit', limit: limit + 1 })}
                  className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#E8E3D6] text-[#292929] disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </section>
          </div>
          {!adding && !leaving && errorLine}

          <section className={card}>
            <h2 className="text-[15px] font-bold text-[#292929]">Members</h2>
            <p className="text-xs text-[#777777]">Bars show the last 7 days. A new day starts about 1:30 pm in India (12:30 in summer).</p>
            {members.length === 0 ? (
              <p className="py-8 text-center text-[13px] text-[#777777]">Nobody yet. Tap Add to choose the first person.</p>
            ) : (
              <ul className="mt-2 lg:grid lg:grid-cols-2 lg:gap-x-8">
                {members.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 border-t border-[#F0EBDC] py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-semibold text-[#292929] [overflow-wrap:anywhere]">
                        {m.name} <span className="font-mono text-[11px] text-[#8a6a1f] whitespace-nowrap">{m.code}</span>
                      </p>
                      <p className="truncate text-xs text-[#777777]">{m.email}</p>
                      <p className="text-xs text-[#777777]">
                        <b className="text-[#292929]">{m.days[6]}</b> of {limit} today
                      </p>
                    </div>
                    <div
                      role="img"
                      aria-label={`Questions in the last 7 days, today last: ${m.days.join(', ')}`}
                      title={m.days.join(', ')}
                      className="flex h-9 shrink-0 items-end gap-0.5 border-b border-[#E8E3D6]"
                    >
                      {m.days.map((n, i) => (
                        <span
                          key={i}
                          className="w-1.5 rounded-t-sm"
                          style={{ height: `${(n / top) * 100}%`, background: CHART_COLORS.goldDark }}
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${m.name}`}
                      onClick={() => {
                        setError(null);
                        setLeaving(m);
                      }}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-red-700 hover:bg-red-50"
                    >
                      <UserMinus className="h-5 w-5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <AdminSheet open={adding} onClose={() => setAdding(false)} title="Add to Beta 20">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (who.trim()) void add(who);
          }}
          className="flex gap-2"
        >
          <input
            value={who}
            onChange={(e) => {
              setWho(e.target.value);
              setError(null);
            }}
            aria-label="User ID, Gmail or name"
            placeholder="User ID, Gmail or name"
            autoCapitalize="none"
            autoComplete="off"
            className="min-h-11 min-w-0 flex-1 rounded-xl border border-[#E8E3D6] bg-white px-3 text-base text-[#292929]"
          />
          <button type="submit" disabled={busy || !who.trim()} className={`${button} bg-[#967323] text-white`}>
            Add
          </button>
        </form>
        {errorLine}
        <ul className="mt-3">
          {matches.map((p) => (
            <li key={p.id} className="border-t border-[#F0EBDC]">
              <button type="button" disabled={busy} onClick={() => void add(p.code)} className="flex w-full items-center gap-3 py-2.5 text-start">
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-semibold text-[#292929] [overflow-wrap:anywhere]">
                    {p.name} <span className="font-mono text-[11px] text-[#8a6a1f] whitespace-nowrap">{p.code}</span>
                  </span>
                  <span className="block truncate text-xs text-[#777777]">{p.email}</span>
                </span>
                <Plus aria-hidden className="h-5 w-5 shrink-0 text-[#967323]" />
              </button>
            </li>
          ))}
        </ul>
        {matches.length === 0 && <p className="py-4 text-center text-[13px] text-[#777777]">No other account matches.</p>}
      </AdminSheet>

      <AdminSheet open={Boolean(leaving)} onClose={() => setLeaving(null)} title={`Remove ${leaving?.name ?? ''}?`}>
        <p className="text-sm text-[#555555]">They lose AI at once and the seat is free for someone else. Their account, notes and chats stay.</p>
        {errorLine}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setLeaving(null)} className={`${button} border border-[#E8E3D6] bg-white text-[#292929]`}>
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              if (leaving && (await send({ action: 'remove', userId: leaving.id }))) setLeaving(null);
            }}
            className={`${button} bg-red-700 text-white`}
          >
            Remove
          </button>
        </div>
      </AdminSheet>
    </div>
  );
}
