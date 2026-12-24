'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, Crown } from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { pick } from '@/lib/i18n/locale';
import { PLANS, approxQuestions, formatTokens, type PlanId, type PlanTokens } from '@/lib/ai/plans';

type Tab = 'free' | PlanId;

/** Free and the paid plans, one card at a time. No payment is taken yet. */
export function ProPlans({ tokens }: { tokens: PlanTokens }) {
  const { locale } = useUI();
  const [tab, setTab] = useState<Tab>('p99');
  const plan = PLANS.find((p) => p.id === tab);
  const free = pick(locale, 'Free', 'സൗജന്യം', 'مجاني');

  const features = plan
    ? [
        pick(locale, 'A better AI for your questions, with page citations', 'കൂടുതൽ മികച്ച AI, പേജ് സഹിതം ഉത്തരം', 'ذكاء اصطناعي أقوى مع الإحالة إلى الصفحات'),
        pick(locale, '"Deep" for difficult questions', 'പ്രയാസമുള്ള ചോദ്യങ്ങൾക്ക് "ആഴത്തിൽ"', 'خيار «معمّق» للمسائل الصعبة'),
        pick(locale, 'Everything in Free', 'സൗജന്യത്തിലുള്ളതെല്ലാം', 'كل ما في المجاني'),
      ]
    : [
        pick(locale, 'Read every book in the library', 'ലൈബ്രറിയിലെ എല്ലാ കിതാബും വായിക്കാം', 'قراءة جميع كتب المكتبة'),
        pick(locale, 'Search the Arabic text of the books', 'കിതാബുകളിലെ അറബി വാക്കുകൾ തിരയാം', 'البحث في نصوص الكتب'),
        pick(locale, 'Bookmarks, notes and favourites', 'ബുക്ക്മാർക്ക്, നോട്ട്, ഇഷ്ടപ്പെട്ട കിതാബുകൾ', 'العلامات والملاحظات والمفضلة'),
        pick(locale, 'AI questions for beta members, with a daily limit', 'ബീറ്റ അംഗങ്ങൾക്ക് AI ചോദ്യങ്ങൾ, ദിവസ പരിധിയോടെ', 'أسئلة الذكاء الاصطناعي لأعضاء النسخة التجريبية بحدٍّ يومي'),
      ];

  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-8">
      <Link href="/profile" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        {pick(locale, 'Profile', 'പ്രൊഫൈൽ', 'الملف الشخصي')}
      </Link>
      <header className="text-center">
        <h1 className="inline-flex items-center gap-2 text-xl font-bold text-foreground">
          <Crown aria-hidden="true" className="h-6 w-6 text-[#A77D24]" />
          Funoon AI Pro
        </h1>
      </header>

      <div role="group" aria-label={pick(locale, 'Plans', 'പ്ലാനുകൾ', 'الباقات')} className="grid grid-cols-3 gap-1 rounded-full border border-border bg-surface p-1">
        {(['free', ...PLANS.map((p) => p.id)] as Tab[]).map((id) => (
          <button
            key={id}
            type="button"
            data-haptic="selection"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className={`min-h-11 rounded-full text-base font-bold ${tab === id ? 'bg-[#1E4B38] text-[#F3DC9A]' : 'text-muted-foreground'}`}
          >
            {id === 'free' ? free : `₹${PLANS.find((p) => p.id === id)!.rupees}`}
          </button>
        ))}
      </div>

      <section className="rounded-[26px] bg-gradient-to-br from-[#27604A] to-[#112D21] p-6 text-center text-[#F3DC9A]">
        <p>
          <span className="text-5xl font-extrabold">₹{plan ? plan.rupees : 0}</span>{' '}
          <span className="text-sm opacity-80">{pick(locale, 'a month', 'ഒരു മാസം', 'شهريًا')}</span>
        </p>
        {plan && (
          <>
            <p className="mt-4 text-2xl font-bold">
              {formatTokens(tokens[plan.id])} {pick(locale, 'tokens', 'ടോക്കൺ', 'رمز')}
            </p>
            <p className="mt-1 text-xs opacity-80">
              ≈ {approxQuestions(tokens[plan.id])} {pick(locale, 'questions', 'ചോദ്യങ്ങൾ', 'سؤالًا')} · {pick(locale, 'or deep', 'അല്ലെങ്കിൽ ആഴത്തിൽ', 'أو معمّقة')} ≈ {approxQuestions(tokens[plan.id], true)}
            </p>
          </>
        )}
        <ul className="mt-5 space-y-2 text-start text-sm text-white">
          {features.map((text) => (
            <li key={text} className="flex items-start gap-2">
              <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#F3DC9A]" />
              {text}
            </li>
          ))}
        </ul>
        {plan && (
          <p className="mt-5 rounded-full bg-[#F3DC9A] px-4 py-3 text-sm font-bold text-[#112D21]">
            {pick(locale, 'Coming soon', 'ഉടൻ വരുന്നു', 'قريبًا')}
          </p>
        )}
      </section>

      {plan && (
        <p className="text-center text-xs text-muted-foreground">
          {pick(locale, 'Unused tokens do not carry over to the next month.', 'ബാക്കി ടോക്കൺ അടുത്ത മാസത്തേക്ക് പോകില്ല.', 'لا يُرحَّل الرصيد المتبقي إلى الشهر التالي.')}
        </p>
      )}
    </div>
  );
}
