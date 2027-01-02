'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useUI } from '@/components/layout/UIProvider';
import { formatTokens } from '@/lib/ai/plans';
import { pick } from '@/lib/i18n/locale';

/** Set only on a paid path (a plan, or the admin's Paid mode). */
export type PaidPlan = { mode: 'pro' | 'admin'; left: number | null } | null;

/** The last answer of the server, so the switch is there at once. Only for show: the server decides every question. */
const PLAN_KEY = 'funun_paid_plan';

export function rememberPlan(plan: PaidPlan) {
  try {
    if (plan) localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
    else localStorage.removeItem(PLAN_KEY);
  } catch {
    // No storage: the switch waits for the server
  }
}

function rememberedPlan(): PaidPlan {
  try {
    const saved = JSON.parse(localStorage.getItem(PLAN_KEY) || 'null') as PaidPlan;
    return saved && (saved.mode === 'pro' || saved.mode === 'admin')
      ? { mode: saved.mode, left: typeof saved.left === 'number' ? saved.left : null }
      : null;
  } catch {
    return null;
  }
}

export function usePaidPlan(): [PaidPlan, () => Promise<void>] {
  const [paidPlan, setPaidPlan] = useState<PaidPlan>(null);
  const loadPlan = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/research/plan', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { mode: 'free' | 'pro' | 'admin'; left: number | null };
      const plan: PaidPlan = data.mode === 'free' ? null : { mode: data.mode, left: data.left };
      rememberPlan(plan);
      setPaidPlan(plan);
    } catch {
      // Keep what is shown; the server decides what a question costs anyway
    }
  }, []);
  useEffect(() => {
    setPaidPlan(rememberedPlan());
    void loadPlan();
    // Back in the app, or changed in another tab
    const onVisible = () => {
      if (document.visibilityState === 'visible') void loadPlan();
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === PLAN_KEY) setPaidPlan(rememberedPlan());
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('storage', onStorage);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('storage', onStorage);
    };
  }, [loadPlan]);
  return [paidPlan, loadPlan];
}

/** The Deep switch and the tokens left, under a question box. Nothing for free readers. */
export function DeepSwitch({ plan, deep, onToggle }: { plan: PaidPlan; deep: boolean; onToggle: () => void }) {
  const { locale } = useUI();
  if (!plan) return null;
  return (
    <>
      <button
        type="button"
        role="switch"
        data-haptic="selection"
        aria-checked={deep}
        onClick={onToggle}
        className={`h-9 rounded-xl border px-3 text-[13px] font-semibold shrink-0 ${
          deep ? 'border-[#8C6B1F] bg-[#6B5017] text-white' : 'border-border bg-background text-foreground'
        }`}
      >
        {pick(locale, 'Deep', 'ആഴത്തിൽ', 'معمّق')}
      </button>
      {plan.left !== null && (
        <Link href="/premium" className="text-[11px] leading-tight text-muted-foreground">
          {`${formatTokens(plan.left)} ${pick(locale, 'tokens left', 'ടോക്കൺ ബാക്കി', 'رمزًا متبقيًا')}`}
        </Link>
      )}
    </>
  );
}
