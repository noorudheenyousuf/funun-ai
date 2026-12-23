'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { BookPlus, CheckCircle2, Flag, Loader2 } from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';
import { RECENT_BOOKS_STORAGE_KEY, type RecentBookEntry } from '@/components/home/RecentBooksSection';
import { pick } from '@/lib/i18n/locale';
import { translateMessage } from '@/lib/i18n/messages';

interface ModalProps {
  open: boolean;
  onClose: () => void;
}

const primaryClass =
  'flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#A77D24] px-4 text-sm font-semibold text-white disabled:opacity-50';
const inputClass =
  'w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base text-foreground focus:border-primary focus:outline-none';

/** Reports are made on the page itself, where the wrong words can be selected. */
export function TextErrorHelpModal({ open, onClose }: ModalProps) {
  const { locale } = useUI();
  const [last, setLast] = useState<RecentBookEntry | null>(null);

  useEffect(() => {
    if (!open) return;
    try {
      const list = JSON.parse(localStorage.getItem(RECENT_BOOKS_STORAGE_KEY) || '[]') as RecentBookEntry[];
      setLast(Array.isArray(list) && list[0]?.slug ? list[0] : null);
    } catch {
      setLast(null);
    }
  }, [open]);

  const steps = [
    pick(locale, 'Open the page with the mistake.', 'തെറ്റുള്ള പേജ് തുറക്കുക.', 'افتح الصفحة التي فيها الخطأ.'),
    pick(locale, 'Press and hold to select the wrong words.', 'തെറ്റായ വാക്കുകൾ അമർത്തിപ്പിടിച്ച് തിരഞ്ഞെടുക്കുക.', 'اضغط مطوّلًا لتحديد الكلمات الخاطئة.'),
    pick(locale, 'Tap "Report error" and send.', '"തെറ്റ് അറിയിക്കുക" തൊട്ട് അയയ്ക്കുക.', 'اضغط «إبلاغ عن خطأ» ثم أرسل.'),
  ];

  return (
    <GoldGlassModal
      open={open}
      onClose={onClose}
      title={pick(locale, 'Report a text error', 'എഴുത്തിലെ തെറ്റ് അറിയിക്കുക', 'الإبلاغ عن خطأ في النص')}
      icon={<Flag className="w-4 h-4 text-primary" />}
      maxWidthClass="max-w-md"
    >
      <ol className="space-y-3">
        {steps.map((step, i) => (
          <li key={i} className="flex items-start gap-3 text-sm leading-relaxed text-foreground">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#F5EEDB] dark:bg-[#2E2616] text-xs font-bold text-[#84611B] dark:text-primary-strong">
              {i + 1}
            </span>
            {step}
          </li>
        ))}
      </ol>
      <div className="mt-5 space-y-2">
        {last && (
          <Link href={`/read/${last.slug}/${last.page_number || 1}?from=saved`} className={primaryClass}>
            <span className="shrink-0">{pick(locale, 'Open', 'തുറക്കുക', 'فتح')}</span>
            <bdi lang="ar" className="truncate font-classical text-base">
              {last.title_ar}
            </bdi>
          </Link>
        )}
        <Link
          href="/library"
          className={
            last
              ? 'flex min-h-[44px] items-center justify-center rounded-2xl border border-border text-sm font-semibold text-foreground'
              : primaryClass
          }
        >
          {last
            ? pick(locale, 'Choose another book', 'മറ്റൊരു കിതാബ് തിരഞ്ഞെടുക്കുക', 'اختر كتابًا آخر')
            : pick(locale, 'Open the Library', 'ലൈബ്രറി തുറക്കുക', 'افتح المكتبة')}
        </Link>
      </div>
    </GoldGlassModal>
  );
}

export function RequestBookModal({ open, onClose }: ModalProps) {
  const { locale } = useUI();
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [note, setNote] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    if (state === 'sending') return;
    if (state === 'sent') {
      setTitle('');
      setAuthor('');
      setNote('');
      setState('idle');
    }
    setError(null);
    onClose();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (state === 'sending') return;
    setState('sending');
    setError(null);
    try {
      const res = await fetch('/api/v1/reports/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, author, note }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || 'Could not send the request.');
      }
      setState('sent');
    } catch (err) {
      setError(err instanceof TypeError ? 'Could not send the request.' : (err as Error).message);
      setState('idle');
    }
  };

  const optional = pick(locale, 'optional', 'നിർബന്ധമില്ല', 'اختياري');

  return (
    <GoldGlassModal
      open={open}
      onClose={close}
      title={pick(locale, 'Request a book', 'കിതാബ് ആവശ്യപ്പെടുക', 'طلب كتاب')}
      icon={<BookPlus className="w-4 h-4 text-primary" />}
      maxWidthClass="max-w-md"
    >
      {state === 'sent' ? (
        <div role="status" className="space-y-4 py-2 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-primary" />
          <p className="text-sm font-semibold text-foreground">
            {pick(locale, 'Thank you, your request was sent.', 'നന്ദി, നിങ്ങളുടെ ആവശ്യം അയച്ചു.', 'شكرًا، تم إرسال طلبك.')}
          </p>
          <button type="button" onClick={close} className={primaryClass}>
            {pick(locale, 'OK', 'ശരി', 'موافق')}
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3.5">
          <label className="block space-y-1.5 text-xs font-semibold text-foreground">
            <span>{pick(locale, 'Name of the book', 'കിതാബിന്റെ പേര്', 'اسم الكتاب')}</span>
            <input dir="auto" required minLength={2} maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
          </label>
          <label className="block space-y-1.5 text-xs font-semibold text-foreground">
            <span>
              {pick(locale, 'Author', 'ഗ്രന്ഥകാരൻ', 'المؤلف')} <span className="font-normal text-muted-foreground">({optional})</span>
            </span>
            <input dir="auto" maxLength={200} value={author} onChange={(e) => setAuthor(e.target.value)} className={inputClass} />
          </label>
          <label className="block space-y-1.5 text-xs font-semibold text-foreground">
            <span>
              {pick(locale, 'Note', 'കുറിപ്പ്', 'ملاحظة')} <span className="font-normal text-muted-foreground">({optional})</span>
            </span>
            <textarea dir="auto" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
          </label>
          {error && (
            <p role="alert" className="text-xs font-semibold text-red-600 dark:text-red-400">
              {translateMessage(error, locale)}
            </p>
          )}
          <button type="submit" data-haptic="medium" disabled={state === 'sending' || title.trim().length < 2} className={primaryClass}>
            {state === 'sending' && <Loader2 className="h-4 w-4 animate-spin" />}
            {pick(locale, 'Send request', 'അയയ്ക്കുക', 'إرسال الطلب')}
          </button>
        </form>
      )}
    </GoldGlassModal>
  );
}
