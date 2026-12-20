'use client';

import React, { useEffect, useState } from 'react';
import { ThumbsDown } from 'lucide-react';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';

export type FeedbackReason = 'wrong_answer' | 'wrong_source' | 'incomplete' | 'other';

const REASONS: Array<{ id: FeedbackReason; en: string; ar: string }> = [
  { id: 'wrong_answer', en: 'Wrong answer', ar: 'إجابة خاطئة' },
  { id: 'wrong_source', en: 'Wrong source', ar: 'مصدر خاطئ' },
  { id: 'incomplete', en: 'Incomplete', ar: 'إجابة ناقصة' },
  { id: 'other', en: 'Other', ar: 'سبب آخر' },
];

export const FEEDBACK_NOTICE = {
  en: 'Your question and this answer are saved to help improve the app.',
  ar: 'يتم حفظ سؤالك وهذه الإجابة للمساعدة في تحسين التطبيق.',
};

interface AnswerFeedbackModalProps {
  open: boolean;
  locale: 'en' | 'ar';
  submitting: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (reason: FeedbackReason, comment: string) => void;
}

export function AnswerFeedbackModal({
  open,
  locale,
  submitting,
  error,
  onClose,
  onSubmit,
}: AnswerFeedbackModalProps) {
  const [reason, setReason] = useState<FeedbackReason | null>(null);
  const [comment, setComment] = useState('');
  const isAr = locale === 'ar';

  useEffect(() => {
    if (open) {
      setReason(null);
      setComment('');
    }
  }, [open]);

  return (
    <GoldGlassModal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-md"
      icon={<ThumbsDown className="w-4 h-4 text-primary" />}
      title={isAr ? 'ما المشكلة في هذه الإجابة؟' : 'What was wrong with this answer?'}
    >
      <form
        dir={isAr ? 'rtl' : 'ltr'}
        onSubmit={(e) => {
          e.preventDefault();
          if (reason) onSubmit(reason, comment.trim());
        }}
        className="space-y-4"
      >
        <div className="flex flex-wrap gap-2">
          {REASONS.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setReason(r.id)}
              aria-pressed={reason === r.id}
              className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                reason === r.id
                  ? 'border-primary bg-primary/10 text-foreground'
                  : 'border-border text-muted-foreground hover:text-foreground'
              }`}
            >
              {isAr ? r.ar : r.en}
            </button>
          ))}
        </div>

        <textarea
          dir="auto"
          value={comment}
          maxLength={2000}
          rows={3}
          onChange={(e) => setComment(e.target.value)}
          placeholder={isAr ? 'تعليق (اختياري)' : 'Comment (optional)'}
          className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground font-arabic resize-none"
        />

        {error && (
          <p role="alert" className="text-xs font-semibold text-red-600">
            {error}
          </p>
        )}

        <p className="text-[11px] text-muted-foreground leading-relaxed">
          {isAr ? FEEDBACK_NOTICE.ar : FEEDBACK_NOTICE.en}
        </p>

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
            disabled={submitting || !reason}
            className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold disabled:opacity-50"
          >
            {submitting ? (isAr ? 'جارٍ الإرسال...' : 'Sending...') : isAr ? 'إرسال' : 'Send'}
          </button>
        </div>
      </form>
    </GoldGlassModal>
  );
}
