'use client';

import Link from 'next/link';
import { Sparkles } from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { pick } from '@/lib/i18n/locale';

export function NotebookComingSoon() {
  const { locale } = useUI();
  return (
    <div className="mx-auto max-w-md px-6 py-20 text-center">
      <Sparkles aria-hidden="true" className="mx-auto h-10 w-10 text-primary" />
      <h1 className="mt-4 text-xl font-bold text-foreground">Funoon Notebook</h1>
      <p className="mt-2 text-lg font-semibold text-primary-strong">{pick(locale, 'Coming soon', 'ഉടൻ വരുന്നു', 'قريبًا')}</p>
      <Link href="/profile" className="mt-6 inline-block rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white">
        {pick(locale, 'Back to profile', 'പ്രൊഫൈലിലേക്ക്', 'العودة إلى الملف الشخصي')}
      </Link>
    </div>
  );
}
