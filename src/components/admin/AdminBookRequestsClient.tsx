'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Loader2, Undo2 } from 'lucide-react';
import { AdminSheet } from '@/components/admin/AdminSheet';
import {
  FeedbackEmpty,
  FeedbackRow,
  isArabic,
  listClass,
  sheetButtonClass,
  useLocalDate,
} from '@/components/admin/AdminFeedbackList';

export interface AdminBookRequestRow {
  id: string;
  title: string;
  author: string | null;
  note: string | null;
  createdAt: string;
  done: boolean;
  reader: string;
}

/** Books readers asked for (Profile > Request a book). */
export function AdminBookRequestsClient({ rows, tableMissing }: { rows: AdminBookRequestRow[]; tableMissing: boolean }) {
  const router = useRouter();
  const date = useLocalDate();
  const [open, setOpen] = useState(false);
  const [row, setRow] = useState<AdminBookRequestRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const review = async (r: AdminBookRequestRow) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/admin/book-requests/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: r.id, undo: r.done }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || 'Could not update.');
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError('Network error.');
    } finally {
      setBusy(false);
    }
  };

  if (tableMissing) {
    return <FeedbackEmpty>Run supabase/migrations/0025_book_requests.sql in the Supabase SQL editor to receive book requests.</FeedbackEmpty>;
  }
  if (rows.length === 0) return <FeedbackEmpty>No book requests yet.</FeedbackEmpty>;

  return (
    <>
      <div className={listClass}>
        {rows.map((r) => (
          <FeedbackRow
            key={r.id}
            dot={r.done ? 'bg-[#2f8a62]' : 'bg-[#c93a32]'}
            status={r.done ? 'Done' : 'New'}
            arabic={isArabic(r.title)}
            main={r.title}
            small={[r.author, r.reader, date(r.createdAt)].filter(Boolean).join(', ')}
            onClick={() => {
              setRow(r);
              setError(null);
              setOpen(true);
            }}
          />
        ))}
      </div>
      <AdminSheet open={open} onClose={() => setOpen(false)} title="Book request">
        {row && (
          <div className="space-y-3 text-sm text-[#292929]">
            <p dir="auto" className={isArabic(row.title) ? 'font-classical text-xl font-bold leading-[1.8]' : 'text-base font-bold'}>
              {row.title}
            </p>
            {row.author && <p dir="auto">{row.author}</p>}
            {row.note && (
              <p dir="auto" className="whitespace-pre-wrap break-words rounded-xl border border-[#E8E3D6] bg-white p-3">
                {row.note}
              </p>
            )}
            <p className="text-xs text-[#777777]">
              {row.done ? 'Done' : 'New'}. {row.reader}, {date(row.createdAt, true)}
            </p>
            {error && (
              <p role="alert" className="text-xs font-semibold text-red-600">
                {error}
              </p>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => void review(row)}
              className={`${sheetButtonClass} w-full border-[#292929] bg-[#292929] text-white`}
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : row.done ? <Undo2 className="w-4 h-4" /> : <Check className="w-4 h-4" />}
              {row.done ? 'Reopen' : 'Mark done'}
            </button>
          </div>
        )}
      </AdminSheet>
    </>
  );
}
