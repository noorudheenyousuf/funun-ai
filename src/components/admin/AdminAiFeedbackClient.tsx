'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, CheckCheck, Loader2, Undo2 } from 'lucide-react';
import { AdminSheet } from '@/components/admin/AdminSheet';
import {
  FeedbackEmpty,
  FeedbackRow,
  isArabic,
  listClass,
  sheetButtonClass,
  useLocalDate,
} from '@/components/admin/AdminFeedbackList';

export interface AdminAiFeedbackRow {
  id: string;
  createdAt: string;
  rating: 'up' | 'down';
  /** Already in words, e.g. "Wrong answer" */
  reason: string | null;
  reviewed: boolean;
  comment: string | null;
  question: string;
  answer: string;
  model: string | null;
  sources: string[];
}

async function send(body: Record<string, unknown>): Promise<string | null> {
  try {
    const res = await fetch('/api/v1/admin/ai-feedback/review', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    return data.error || 'Could not update.';
  } catch {
    return 'Network error.';
  }
}

const stateOf = (r: AdminAiFeedbackRow) =>
  r.rating === 'up'
    ? { label: 'Helpful', dot: 'bg-[#2f8a62]' }
    : r.reviewed
      ? { label: 'Reviewed', dot: 'bg-[#b9b3a3]' }
      : { label: 'Needs review', dot: 'bg-[#c93a32]' };

export function AdminAiFeedbackClient({ rows, openCount }: { rows: AdminAiFeedbackRow[]; openCount: number }) {
  const router = useRouter();
  const date = useLocalDate();
  const [open, setOpen] = useState(false);
  const [row, setRow] = useState<AdminAiFeedbackRow | null>(null);
  const [busy, setBusy] = useState<'one' | 'all' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (kind: 'one' | 'all', body: Record<string, unknown>) => {
    setBusy(kind);
    setError(null);
    const err = await send(body);
    setBusy(null);
    if (err) {
      setError(err);
      return;
    }
    setOpen(false);
    router.refresh();
  };

  return (
    <>
      {openCount > 0 && (
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void run('all', { all: true })}
          className="w-full lg:w-auto lg:px-5 h-10 rounded-xl bg-[#e5f5eb] text-[#146c3a] text-[13px] font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
        >
          {busy === 'all' ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCheck className="w-4 h-4" />}
          Mark all {openCount} reviewed
        </button>
      )}
      {error && !open && (
        <p role="alert" className="text-xs font-semibold text-red-600">
          {error}
        </p>
      )}

      {rows.length === 0 ? (
        <FeedbackEmpty>No rated answers match.</FeedbackEmpty>
      ) : (
        <div className={listClass}>
          {rows.map((r) => {
            const s = stateOf(r);
            return (
              <FeedbackRow
                key={r.id}
                dot={s.dot}
                status={s.label}
                arabic={isArabic(r.question)}
                main={r.question || 'No question saved'}
                small={[r.reason, s.label, date(r.createdAt)].filter(Boolean).join(', ')}
                onClick={() => {
                  setRow(r);
                  setError(null);
                  setOpen(true);
                }}
              />
            );
          })}
        </div>
      )}

      <AdminSheet wide open={open} onClose={() => setOpen(false)} title={row ? row.reason || stateOf(row).label : ''}>
        {row && (
          <div className="space-y-3 text-sm text-[#292929]">
            <p className="text-xs text-[#777777]">
              {stateOf(row).label}. {date(row.createdAt, true)}
            </p>
            {row.comment && (
              <div>
                <p className="text-xs text-[#777777] mb-1">Reader comment</p>
                <p dir="auto" className="whitespace-pre-wrap break-words">
                  {row.comment}
                </p>
              </div>
            )}
            <div>
              <p className="text-xs text-[#777777] mb-1">Question</p>
              <p
                dir="auto"
                className={`whitespace-pre-wrap break-words ${isArabic(row.question) ? 'font-classical text-xl leading-[1.8]' : ''}`}
              >
                {row.question}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#777777] mb-1">Answer</p>
              <p
                dir="auto"
                className="whitespace-pre-wrap break-words max-h-64 lg:max-h-[45vh] overflow-y-auto rounded-xl border border-[#E8E3D6] bg-white p-3 text-[13px] leading-relaxed"
              >
                {row.answer}
              </p>
            </div>
            <details className="text-xs text-[#777777]">
              <summary className="cursor-pointer py-1">
                Model {row.model || 'not saved'}, {row.sources.length} {row.sources.length === 1 ? 'source' : 'sources'}
              </summary>
              <p className="break-all mt-1">{row.sources.join(', ') || 'No sources saved'}</p>
            </details>
            {error && (
              <p role="alert" className="text-xs font-semibold text-red-600">
                {error}
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className={`${sheetButtonClass} border-[#E8E3D6] bg-white text-[#292929]`}
              >
                Close
              </button>
              {row.rating === 'down' && (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void run('one', { id: row.id, undo: row.reviewed })}
                  className={`${sheetButtonClass} border-[#292929] bg-[#292929] text-white`}
                >
                  {busy === 'one' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : row.reviewed ? (
                    <Undo2 className="w-4 h-4" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                  {row.reviewed ? 'Reopen' : 'Mark reviewed'}
                </button>
              )}
            </div>
          </div>
        )}
      </AdminSheet>
    </>
  );
}
