'use client';

import React, { useEffect, useState } from 'react';
import { Flag } from 'lucide-react';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';

interface TextReportModalProps {
  open: boolean;
  locale: 'en' | 'ar';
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
      title={isAr ? 'الإبلاغ عن خطأ في النص' : 'Report a text error'}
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
            {isAr ? 'النص المحدد' : 'Selected text'}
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
            {isAr ? 'النص الصحيح (اختياري)' : 'Correct text (optional)'}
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
            {isAr ? 'ملاحظة (اختياري)' : 'Note (optional)'}
          </label>
          <textarea
            id="text-report-note"
            dir="auto"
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
            {isAr ? 'إلغاء' : 'Cancel'}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold disabled:opacity-50"
          >
            {submitting ? (isAr ? 'جارٍ الإرسال...' : 'Sending...') : isAr ? 'إرسال البلاغ' : 'Send report'}
          </button>
        </div>
      </form>
    </GoldGlassModal>
  );
}
