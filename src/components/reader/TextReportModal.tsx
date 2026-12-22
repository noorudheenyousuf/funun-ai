'use client';

import React, { useEffect, useState } from 'react';
import { Flag } from 'lucide-react';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';
import { pick, type Locale } from '@/lib/i18n/locale';

interface TextReportModalProps {
  open: boolean;
  locale: Locale;
  selectedText: string;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (values: { suggestedText: string; note: string }) => void;
}

export function TextReportModal({
  open,
  locale,
  selectedText,
  submitting,
  onClose,
  onSubmit,
}: TextReportModalProps) {
  const isAr = locale === 'ar';
  const [suggested, setSuggested] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (open) {
      setSuggested(selectedText);
      setNote('');
    }
  }, [open, selectedText]);

  return (
    <GoldGlassModal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-md"
      icon={<Flag className="w-4 h-4 text-primary" />}
      title={pick(locale, 'Report a text error', 'ടെക്സ്റ്റിലെ തെറ്റ് അറിയിക്കുക', 'الإبلاغ عن خطأ في النص')}
    >
      <form
        dir={isAr ? 'rtl' : 'ltr'}
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit({ suggestedText: suggested.trim(), note: note.trim() });
        }}
        className="space-y-4"
      >
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold text-muted-foreground">
            {pick(locale, 'Selected text', 'തിരഞ്ഞെടുത്ത ഭാഗം', 'النص المحدد')}
          </label>
          <div
            dir="rtl"
            lang="ar"
            className="max-h-32 overflow-y-auto rounded-xl border border-border bg-primary-soft/50 px-3.5 py-2.5 text-base font-arabic leading-loose text-foreground whitespace-pre-line"
          >
            {selectedText}
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="text-report-correct"
            className="text-[11px] font-semibold text-muted-foreground"
          >
            {pick(locale, 'Correct text (optional)', 'ശരിയായ ടെക്സ്റ്റ് (നിർബന്ധമില്ല)', 'النص الصحيح (اختياري)')}
          </label>
          <textarea
            id="text-report-correct"
            dir="rtl"
            lang="ar"
            rows={3}
            maxLength={4000}
            value={suggested}
            onChange={(e) => setSuggested(e.target.value)}
            className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base font-arabic leading-loose text-foreground resize-none"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="text-report-note" className="text-[11px] font-semibold text-muted-foreground">
            {pick(locale, 'Note (optional)', 'കുറിപ്പ് (നിർബന്ധമില്ല)', 'ملاحظة (اختياري)')}
          </label>
          <textarea
            id="text-report-note"
            dir={note ? 'auto' : undefined}
            rows={2}
            maxLength={2000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground font-arabic resize-none"
          />
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:text-foreground"
          >
            {pick(locale, 'Cancel', 'വേണ്ട', 'إلغاء')}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold disabled:opacity-50"
          >
            {submitting ? (pick(locale, 'Sending...', 'അയക്കുന്നു...', 'جارٍ الإرسال...')) : pick(locale, 'Send report', 'അയക്കുക', 'إرسال البلاغ')}
          </button>
        </div>
      </form>
    </GoldGlassModal>
  );
}
