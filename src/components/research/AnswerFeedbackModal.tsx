'use client';

import React, { useEffect, useState } from 'react';
import { ThumbsDown } from 'lucide-react';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';
import { pick, type Locale } from '@/lib/i18n/locale';

export type FeedbackReason = 'wrong_answer' | 'wrong_source' | 'incomplete' | 'other';

const REASONS: Array<{ id: FeedbackReason; en: string; ml: string; ar: string }> = [
  { id: 'wrong_answer', en: 'Wrong answer', ml: 'ഉത്തരം തെറ്റാണ്', ar: 'إجابة خاطئة' },
  { id: 'wrong_source', en: 'Wrong source', ml: 'അവലംബം തെറ്റാണ്', ar: 'مصدر خاطئ' },
  { id: 'incomplete', en: 'Incomplete', ml: 'പൂർണമല്ല', ar: 'إجابة ناقصة' },
  { id: 'other', en: 'Other', ml: 'മറ്റൊന്ന്', ar: 'سبب آخر' },
];

export const FEEDBACK_NOTICE = {
  en: 'Your question and this answer are saved to help improve the app.',
  ml: 'ആപ്പ് മെച്ചപ്പെടുത്താൻ നിങ്ങളുടെ ചോദ്യവും ഈ ഉത്തരവും സൂക്ഷിക്കും.',
  ar: 'يتم حفظ سؤالك وهذه الإجابة للمساعدة في تحسين التطبيق.',
};

interface AnswerFeedbackModalProps {
  open: boolean;
  locale: Locale;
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
      title={pick(locale, 'What was wrong with this answer?', 'ഈ ഉത്തരത്തിലെ പ്രശ്നം എന്താണ്?', 'ما المشكلة في هذه الإجابة؟')}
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
              {r[locale]}
            </button>
          ))}
        </div>

        <textarea
          dir={comment ? 'auto' : undefined}
          value={comment}
          maxLength={2000}
          rows={3}
          onChange={(e) => setComment(e.target.value)}
          placeholder={pick(locale, 'Comment (optional)', 'അഭിപ്രായം (നിർബന്ധമില്ല)', 'تعليق (اختياري)')}
          className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground font-arabic resize-none"
        />

        {error && (
          <p role="alert" className="text-xs font-semibold text-red-600">
            {error}
          </p>
        )}

        <p className="text-[11px] text-muted-foreground leading-relaxed">
          {FEEDBACK_NOTICE[locale]}
        </p>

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
            disabled={submitting || !reason}
            className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold disabled:opacity-50"
          >
            {submitting ? (pick(locale, 'Sending...', 'അയക്കുന്നു...', 'جارٍ الإرسال...')) : pick(locale, 'Send', 'അയക്കുക', 'إرسال')}
          </button>
        </div>
      </form>
    </GoldGlassModal>
  );
}
