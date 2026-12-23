'use client';

import React from 'react';
import Link from 'next/link';
import { Search, Sparkles } from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { pick } from '@/lib/i18n/locale';

/** Takes the place of the question box for readers who have no AI yet. */
export function AiClosedNotice({ onTextSearch }: { onTextSearch?: () => void }) {
  const { locale } = useUI();
  const button =
    'mt-3 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#A77D24] px-5 text-sm font-bold text-white';
  const label = (
    <>
      <Search className="h-4 w-4" />
      {pick(locale, 'Use Text Search', 'വാക്ക് തിരയൽ ഉപയോഗിക്കാം', 'استخدم البحث النصي')}
    </>
  );
  return (
    <div className="mx-auto w-full max-w-5xl rounded-2xl border border-[#A77D24]/30 bg-surface p-4 text-center shadow-md dark:border-border">
      <p className="flex items-center justify-center gap-2 text-[15px] font-bold text-foreground">
        <Sparkles className="h-4 w-4 shrink-0 text-primary" />
        {pick(locale, 'AI Search is coming soon', 'AI തിരയൽ ഉടൻ വരുന്നു', 'البحث الذكي قريبًا')}
      </p>
      <p className="mt-1 text-[13px] text-muted-foreground">
        {pick(
          locale,
          'A small group is testing it now. Reading and Text Search are open to you.',
          'ഇപ്പോൾ കുറച്ചുപേർ പരീക്ഷിക്കുകയാണ്. വായനയും വാക്ക് തിരയലും നിങ്ങൾക്ക് ഉപയോഗിക്കാം.',
          'تجرّبه الآن مجموعة صغيرة. القراءة والبحث النصي متاحان لك.'
        )}
      </p>
      {onTextSearch ? (
        <button type="button" onClick={onTextSearch} className={button}>
          {label}
        </button>
      ) : (
        <Link href="/search" className={button}>
          {label}
        </Link>
      )}
    </div>
  );
}

/** Beta questions run on Google's free plan, whose terms allow Google to use them. */
export function BetaPrivacyNote() {
  const { locale } = useUI();
  return (
    <p className="mt-1.5 text-center text-[11px] leading-snug text-[#6b6455] dark:text-muted-foreground">
      {pick(
        locale,
        'Beta: Google may use your questions to improve its products.',
        'ബീറ്റ: നിങ്ങളുടെ ചോദ്യങ്ങൾ Google അവരുടെ സേവനം മെച്ചപ്പെടുത്താൻ ഉപയോഗിച്ചേക്കാം.',
        'نسخة تجريبية: قد تستخدم Google أسئلتك لتحسين منتجاتها.'
      )}
    </p>
  );
}
