'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useUI } from '@/components/layout/UIProvider';
import { formatTokens } from '@/lib/ai/plans';
import { pick } from '@/lib/i18n/locale';

/** Set only on a paid path (a plan, or the admin's Paid mode). */
export type PaidPlan = { mode: 'pro' | 'admin'; left: number | null } | null;

export function usePaidPlan(): [PaidPlan, () => Promise<void>] {
  const [paidPlan, setPaidPlan] = useState<PaidPlan>(null);
  const loadPlan = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/research/plan', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { mode: 'free' | 'pro' | 'admin'; left: number | null };
      setPaidPlan(data.mode === 'free' ? null : { mode: data.mode, left: data.left });
    } catch {
      // Keep what is shown; the server decides what a question costs anyway
    }
  }, []);
  useEffect(() => {
    void loadPlan();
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
          deep ? 'border-[#84611B] bg-[#84611B] text-white' : 'border-border bg-background text-foreground'
        }`}
      >
        {pick(locale, 'Deep', 'ആഴത്തിൽ', 'معمّق')}
      </button>
      <Link href="/premium" className="text-[11px] leading-tight text-muted-foreground">
        {plan.left === null
          ? pick(locale, 'Paid mode', 'പെയ്ഡ് മോഡ്', 'الوضع المدفوع')
          : `${formatTokens(plan.left)} ${pick(locale, 'tokens left', 'ടോക്കൺ ബാക്കി', 'رمزًا متبقيًا')}`}
      </Link>
    </>
  );
}
