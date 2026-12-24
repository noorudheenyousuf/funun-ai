'use client';

import Link from 'next/link';
import { ArrowLeft, Crown } from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { pick } from '@/lib/i18n/locale';

/** The planned plans, shown to everyone. No payment is taken yet. */
const PRICES_INR = [99, 149];

export function ProPlans() {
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
      {PRICES_INR.map((price) => (
        <section key={price} className="flex items-center justify-between rounded-[22px] border border-border bg-surface p-5">
          <p className="text-foreground">
            <span className="text-2xl font-extrabold">₹{price}</span>{' '}
            <span className="text-sm text-muted-foreground">{pick(locale, 'a month', 'ഒരു മാസം', 'شهريًا')}</span>
          </p>
          <span className="rounded-full bg-primary-soft px-3 py-1.5 text-xs font-semibold text-primary-strong">{soon}</span>
        </section>
      ))}
      <p className="text-center text-xs text-muted-foreground">
        {pick(locale, 'The number of questions in each plan will be announced.', 'ഓരോ പ്ലാനിലെയും ചോദ്യങ്ങളുടെ എണ്ണം പിന്നീട് അറിയിക്കും.', 'سيُعلن عدد الأسئلة في كل باقة لاحقًا.')}
      </p>
    </div>
  );
}
