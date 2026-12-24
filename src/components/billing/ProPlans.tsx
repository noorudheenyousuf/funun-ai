'use client';

import Link from 'next/link';
import { ArrowLeft, Crown } from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { pick } from '@/lib/i18n/locale';
import { DEEP_TOKENS, PLANS, STANDARD_TOKENS, approxQuestions, formatTokens, type PlanTokens } from '@/lib/ai/plans';

/** The plans, shown to everyone. No payment is taken yet. */
export function ProPlans({ tokens }: { tokens: PlanTokens }) {
  const { locale } = useUI();
  const soon = pick(locale, 'Coming soon', 'ഉടൻ വരുന്നു', 'قريبًا');
  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-8">
      <Link href="/profile" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        {pick(locale, 'Profile', 'പ്രൊഫൈൽ', 'الملف الشخصي')}
      </Link>
      <header className="rounded-[22px] bg-gradient-to-br from-[#27604A] to-[#112D21] p-6 text-center text-[#F3DC9A]">
        <Crown aria-hidden="true" className="mx-auto h-8 w-8" />
        <h1 className="mt-2 text-xl font-bold">Funoon AI Pro</h1>
        <p className="mt-1 text-sm opacity-90">
          {pick(locale, 'A stronger AI for your questions, with page citations.', 'നിങ്ങളുടെ ചോദ്യങ്ങൾക്ക് കൂടുതൽ മികച്ച AI, പേജ് സഹിതം.', 'ذكاء اصطناعي أقوى لأسئلتك، مع الإحالة إلى الصفحات.')}
        </p>
      </header>
      {PLANS.map((p) => (
        <section key={p.id} className="rounded-[22px] border border-border bg-surface p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-foreground">
              <span className="text-2xl font-extrabold">₹{p.rupees}</span>{' '}
              <span className="text-sm text-muted-foreground">{pick(locale, 'a month', 'ഒരു മാസം', 'شهريًا')}</span>
            </p>
            <span className="rounded-full bg-primary-soft px-3 py-1.5 text-xs font-semibold text-primary-strong">{soon}</span>
          </div>
          <p className="mt-2 text-lg font-bold text-foreground">
            {formatTokens(tokens[p.id])} {pick(locale, 'tokens', 'ടോക്കൺ', 'رمز')}
          </p>
          <p className="text-xs text-muted-foreground">
            ≈ {approxQuestions(tokens[p.id])} {pick(locale, 'questions', 'ചോദ്യങ്ങൾ', 'سؤالًا')} · {pick(locale, 'deep', 'ആഴത്തിൽ', 'معمّق')} ≈ {approxQuestions(tokens[p.id], true)}
          </p>
        </section>
      ))}
      <ul className="space-y-1 text-center text-xs text-muted-foreground">
        <li>
          {pick(locale, 'One question', 'ഒരു ചോദ്യം', 'السؤال')}: {formatTokens(STANDARD_TOKENS)} · {pick(locale, 'deep', 'ആഴത്തിൽ', 'معمّق')}: {formatTokens(DEEP_TOKENS)}
        </li>
        <li>{pick(locale, 'Unused tokens do not carry over.', 'ബാക്കി ടോക്കൺ അടുത്ത മാസത്തേക്ക് പോകില്ല.', 'لا يُرحَّل الرصيد المتبقي.')}</li>
        <li>{pick(locale, 'Reading and searching the books is free for everyone.', 'കിതാബ് വായനയും തിരച്ചിലും എല്ലാവർക്കും സൗജന്യം.', 'القراءة والبحث في الكتب مجانيان للجميع.')}</li>
      </ul>
    </div>
  );
}
