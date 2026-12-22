'use client';

import React, { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Ban, Check, Loader2, RefreshCw } from 'lucide-react';
import { AdminSheet } from '@/components/admin/AdminSheet';
import {
  FeedbackEmpty,
  FeedbackRow,
  isArabic,
  listClass,
  sheetButtonClass,
  useLocalDate,
} from '@/components/admin/AdminFeedbackList';
import { wordDiff, type DiffPart } from '@/lib/arabic/wordDiff';

export interface AdminTextReportRow {
  id: string;
  status: string;
  bookTitle: string;
  bookSlug: string | null;
  volumeNumber: number;
  pageNumber: number;
  selectedText: string;
  suggestedText: string | null;
  note: string | null;
  adminNote: string | null;
  createdAt: string;
  reporter: string;
}

interface ReportDetail {
  report: {
    status: string;
    selected_text: string;
    suggested_text: string | null;
    admin_note: string | null;
  };
  page: { before: string; selected: string; after: string } | null;
  pageLoaded: boolean;
}

const STATUS: Record<string, { label: string; dot: string }> = {
  new: { label: 'Open', dot: 'bg-[#d97706]' },
  pending_reindex: { label: 'Corrected, search index not updated', dot: 'bg-[#c93a32]' },
  resolved: { label: 'Resolved', dot: 'bg-[#2f8a62]' },
  rejected: { label: 'Rejected', dot: 'bg-[#b9b3a3]' },
};
const statusOf = (s: string) => STATUS[s] ?? { label: s, dot: 'bg-[#b9b3a3]' };

function DiffText({ parts }: { parts: DiffPart[] }) {
  return (
    <>
      {parts.map((p, i) => (
        <React.Fragment key={i}>
          {i > 0 && ' '}
          {p.type === 'del' ? (
            <del className="rounded bg-[#fdeaea] text-[#b3261e] px-0.5">{p.text}</del>
          ) : p.type === 'ins' ? (
            <ins className="rounded bg-[#dcf3e5] text-[#146c3a] no-underline px-0.5">{p.text}</ins>
          ) : (
            p.text
          )}
        </React.Fragment>
      ))}
    </>
  );
}

const hint = 'text-xs text-[#777777]';
const passage =
  'font-classical text-xl leading-[1.9] text-right text-[#292929] whitespace-pre-wrap break-words rounded-xl border border-[#E8E3D6] bg-white px-3 py-1.5 mt-1';

export function AdminTextReportsClient({ reports }: { reports: AdminTextReportRow[] }) {
  const router = useRouter();
  const date = useLocalDate();
  const [open, setOpen] = useState(false);
  const [row, setRow] = useState<AdminTextReportRow | null>(null);
  const [detail, setDetail] = useState<ReportDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<'accept' | 'reject' | 'retry' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [finalText, setFinalText] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  // Id of the report on screen: a slow reply for an earlier one must not land in this one's form
  const current = useRef<string | null>(null);

  const diffs = useMemo(
    () => new Map(reports.map((r) => [r.id, r.suggestedText === null ? null : wordDiff(r.selectedText, r.suggestedText)])),
    [reports]
  );
  const rowDiff = useMemo(
    () => (row && row.suggestedText !== null ? wordDiff(row.selectedText, row.suggestedText) : null),
    [row]
  );

  const fetchDetail = async (id: string): Promise<ReportDetail> => {
    const res = await fetch(`/api/v1/admin/text-reports/${id}`, { cache: 'no-store' });
    const data = (await res.json().catch(() => ({}))) as ReportDetail & { error?: string };
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  };

  const show = async (r: AdminTextReportRow) => {
    current.current = r.id;
    setRow(r);
    setOpen(true);
    setDetail(null);
    setError(null);
    setMessage(null);
    setBusy(null);
    setRejectReason('');
    setFinalText('');
    setLoading(true);
    try {
      const data = await fetchDetail(r.id);
      if (current.current !== r.id) return;
      setDetail(data);
      setFinalText(data.report.suggested_text ?? data.page?.selected ?? data.report.selected_text);
    } catch (err) {
      if (current.current === r.id) setError(err instanceof Error ? err.message : 'Could not load the report.');
    } finally {
      if (current.current === r.id) setLoading(false);
    }
  };

  const call = async (action: 'accept' | 'reject' | 'retry') => {
    if (!row) return;
    const id = row.id;
    setBusy(action);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/v1/admin/text-reports/${id}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          action === 'accept' ? { finalText } : action === 'reject' ? { reason: rejectReason } : {}
        ),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; status?: string; message?: string };
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      router.refresh();
      if (current.current !== id) return;
      setMessage(
        data.status === 'pending_reindex'
          ? {
              ok: false,
              text: `Correction saved, but the search index update failed: ${data.message || 'unknown error'}. Use "Retry index update".`,
            }
          : data.status === 'resolved'
            ? { ok: true, text: 'The page text is corrected and the search index is updated.' }
            : { ok: true, text: 'Report rejected.' }
      );
      // The action is done: show its new status even if reloading the page text fails
      const status = data.status;
      if (status) setDetail((d) => (d ? { ...d, report: { ...d.report, status } } : d));
      const fresh = await fetchDetail(id).catch(() => null);
      if (fresh && current.current === id) setDetail(fresh);
    } catch (err) {
      if (current.current === id) setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      if (current.current === id) setBusy(null);
    }
  };

  const status = detail?.report.status ?? row?.status ?? '';
  const adminNote = detail ? detail.report.admin_note : row?.adminNote;

  return (
    <>
      {reports.length === 0 ? (
        <FeedbackEmpty>No reports with this status.</FeedbackEmpty>
      ) : (
        <div className={listClass}>
          {reports.map((r) => {
            const changes = diffs.get(r.id)?.filter((p) => p.type !== 'same');
            const s = statusOf(r.status);
            return (
              <FeedbackRow
                key={r.id}
                dot={s.dot}
                status={s.label}
                arabic={isArabic(r.selectedText)}
                main={changes?.length ? <DiffText parts={changes} /> : r.selectedText}
                small={
                  <>
                    <bdi>{r.bookTitle}</bdi>, {r.volumeNumber}/{r.pageNumber}, {date(r.createdAt)}
                  </>
                }
                onClick={() => void show(r)}
              />
            );
          })}
        </div>
      )}

      <AdminSheet
        wide
        open={open}
        onClose={() => setOpen(false)}
        title={row && <bdi className={isArabic(row.bookTitle) ? 'font-classical text-lg' : ''}>{row.bookTitle}</bdi>}
      >
        {row && (
          <div className="space-y-3">
            <p className={hint}>
              <span className={`inline-block w-2 h-2 rounded-full me-1.5 ${statusOf(status).dot}`} />
              {statusOf(status).label}. Vol {row.volumeNumber}, page {row.pageNumber}. {row.reporter},{' '}
              {date(row.createdAt, true)}
            </p>

            {rowDiff && (
              <div>
                <p className={hint}>Changes</p>
                <p dir="rtl" className={passage}>
                  <DiffText parts={rowDiff} />
                </p>
              </div>
            )}
            <div className="space-y-3 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-4">
            <div className="min-w-0">
              <p className={hint}>Before</p>
              <p dir="rtl" className={passage}>
                {row.selectedText}
              </p>
            </div>
            <div className="min-w-0">
              <p className={hint}>Suggested</p>
              {row.suggestedText === null ? (
                <p className="text-sm text-[#292929] mt-1">The reader did not suggest a text.</p>
              ) : row.suggestedText.trim() === '' ? (
                <p className="text-sm text-[#292929] mt-1">Remove this text.</p>
              ) : (
                <p dir="rtl" className={passage}>
                  {row.suggestedText}
                </p>
              )}
            </div>
            </div>

            {row.note && (
              <div>
                <p className={hint}>Reader note</p>
                <p dir="auto" className="text-sm text-[#292929] whitespace-pre-wrap break-words mt-1">
                  {row.note}
                </p>
              </div>
            )}
            {adminNote && (
              <div>
                <p className={hint}>Admin note</p>
                <p dir="auto" className="text-sm text-red-600 whitespace-pre-wrap break-words mt-1">
                  {adminNote}
                </p>
              </div>
            )}

            {loading && (
              <p className={`${hint} flex items-center gap-1.5`}>
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading the page text
              </p>
            )}

            {detail?.page && (
              <details>
                <summary className={`${hint} cursor-pointer py-1`}>Show it on the full page</summary>
                <p dir="rtl" className={`${passage} max-h-72 overflow-y-auto`}>
                  {detail.page.before} <mark className="rounded bg-[#F2D675]/70 px-0.5">{detail.page.selected}</mark>{' '}
                  {detail.page.after}
                </p>
              </details>
            )}
            {detail && !detail.page && status === 'new' && (
              <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {detail.pageLoaded
                  ? 'The reported text is no longer on the page (it may already be corrected), so this report cannot be accepted.'
                  : 'The page text could not be loaded, so this report cannot be accepted now.'}
              </p>
            )}

            {detail && status === 'new' && (
              <>
                <label className={`block ${hint}`}>
                  Final text (replaces the reported text exactly; layout marks inside it are removed)
                  <textarea
                    dir="rtl"
                    value={finalText}
                    onChange={(e) => setFinalText(e.target.value)}
                    rows={3}
                    className="block w-full mt-1 rounded-xl border border-[#E8E3D6] bg-white px-3 py-2 font-classical text-xl leading-[1.9] text-[#292929] resize-y focus:outline-none focus:border-[#C29D3D] focus:ring-2 focus:ring-[#C29D3D]/20"
                  />
                </label>
                <button
                  type="button"
                  disabled={busy !== null || !detail.page}
                  onClick={() => void call('accept')}
                  className={`${sheetButtonClass} w-full border-[#2f8a62] bg-[#2f8a62] text-white`}
                >
                  {busy === 'accept' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  Accept and correct the page
                </button>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Reason (optional)"
                    aria-label="Reason for rejecting (optional)"
                    className="flex-1 min-w-0 h-11 rounded-xl border border-[#E8E3D6] bg-white px-3 text-sm text-[#292929] focus:outline-none focus:border-[#C29D3D]"
                  />
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void call('reject')}
                    className={`${sheetButtonClass} !flex-none border-[#E8E3D6] bg-white text-red-600`}
                  >
                    {busy === 'reject' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Ban className="w-4 h-4" />}
                    Reject
                  </button>
                </div>
              </>
            )}

            {detail && status === 'pending_reindex' && (
              <>
                <p className={hint}>
                  Readers already see the corrected text. Only the search index for this page still has the old text.
                </p>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void call('retry')}
                  className={`${sheetButtonClass} w-full border-[#2f8a62] bg-[#2f8a62] text-white`}
                >
                  {busy === 'retry' ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                  Retry index update
                </button>
              </>
            )}

            {message && (
              <p role="status" className={`text-xs font-semibold ${message.ok ? 'text-[#146c3a]' : 'text-amber-700'}`}>
                {message.text}
              </p>
            )}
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
              {row.bookSlug && (
                <Link
                  href={`/read/${row.bookSlug}/${row.pageNumber}`}
                  target="_blank"
                  className={`${sheetButtonClass} border-[#292929] bg-[#292929] text-white`}
                >
                  Open page
                </Link>
              )}
            </div>
          </div>
        )}
      </AdminSheet>
    </>
  );
}
