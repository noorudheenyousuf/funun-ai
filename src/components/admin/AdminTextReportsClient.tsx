'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { X, ExternalLink, Check, Ban, RefreshCw, AlertTriangle } from 'lucide-react';
import { AdminStatusBadge } from '@/components/admin/AdminPrimitives';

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
    id: string;
    status: string;
    selected_text: string;
    suggested_text: string | null;
    note: string | null;
    admin_note: string | null;
    page_number: number;
    volume_number: number;
  };
  book: { slug: string; title_ar: string } | null;
  page: { before: string; selected: string; after: string } | null;
  pageLoaded: boolean;
  hasOverride: boolean;
}

const STATUS_BADGE: Record<string, string> = {
  new: 'pending',
  resolved: 'completed',
  rejected: 'archived',
  pending_reindex: 'failed',
};

export function AdminTextReportsClient({ reports }: { reports: AdminTextReportRow[] }) {
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ReportDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [finalText, setFinalText] = useState('');
  const [rejectReason, setRejectReason] = useState('');

  const close = () => {
    setOpenId(null);
    setDetail(null);
    setError(null);
    setMessage(null);
    setRejectReason('');
  };

  const open = async (id: string) => {
    setOpenId(id);
    setDetail(null);
    setError(null);
    setMessage(null);
    setRejectReason('');
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/admin/text-reports/${id}`, { cache: 'no-store' });
      const data = (await res.json().catch(() => ({}))) as ReportDetail & { error?: string };
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setDetail(data);
      setFinalText(data.report.suggested_text ?? data.page?.selected ?? data.report.selected_text);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the report.');
    } finally {
      setLoading(false);
    }
  };

  const call = async (action: 'accept' | 'reject' | 'retry') => {
    if (!openId) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/v1/admin/text-reports/${openId}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          action === 'accept' ? { finalText } : action === 'reject' ? { reason: rejectReason } : {}
        ),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        status?: string;
        message?: string;
      };
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      if (data.status === 'pending_reindex') {
        setMessage(
          `Correction saved, but the Qdrant re-index failed: ${data.message || 'unknown error'}. Use "Retry re-index".`
        );
      } else if (data.status === 'resolved') {
        setMessage('Done: the page text is corrected and re-indexed in Qdrant.');
      } else {
        setMessage('Report rejected.');
      }
      // refresh the list + this panel
      router.refresh();
      const res2 = await fetch(`/api/v1/admin/text-reports/${openId}`, { cache: 'no-store' });
      if (res2.ok) setDetail((await res2.json()) as ReportDetail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const status = detail?.report.status;
  // Fixed format (UTC): toLocaleString differs between server and browser and breaks hydration
  const fmt = (iso: string) => `${iso.slice(0, 16).replace('T', ' ')} UTC`;

  return (
    <>
      <div className="space-y-2.5">
        {reports.length === 0 && (
          <div className="rounded-2xl border border-[#E8E3D6] bg-white p-8 text-center text-xs text-[#777777]">
            No reports match these filters.
          </div>
        )}
        {reports.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => void open(r.id)}
            className="w-full text-left rounded-2xl border border-[#E8E3D6] bg-white p-4 hover:border-[#C29D3D] transition-colors space-y-2"
          >
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#777777]">
              <AdminStatusBadge status={STATUS_BADGE[r.status] || 'neutral'} label={r.status.replace('_', ' ')} />
              <span className="font-semibold text-[#292929]" dir="auto">
                {r.bookTitle}
              </span>
              <span>
                vol {r.volumeNumber} · page {r.pageNumber}
              </span>
              <span className="ml-auto">
                {r.reporter} · {fmt(r.createdAt)}
              </span>
            </div>
            <p dir="rtl" className="font-arabic text-sm text-[#292929] line-clamp-2">
              {r.selectedText}
            </p>
            {r.suggestedText && (
              <p dir="rtl" className="font-arabic text-sm text-emerald-700 line-clamp-2">
                → {r.suggestedText}
              </p>
            )}
            {r.adminNote && <p className="text-[11px] text-red-600 line-clamp-2">{r.adminNote}</p>}
          </button>
        ))}
      </div>

      {openId && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/45 p-3 sm:p-6">
          <div className="relative w-full max-w-4xl rounded-3xl border border-[#E8E3D6] bg-[#FFFDF7] shadow-2xl my-4">
            <div className="flex items-center justify-between gap-3 border-b border-[#E8E3D6] px-5 py-3.5">
              <div className="flex items-center gap-2 min-w-0 text-sm font-bold text-[#292929]">
                <span className="truncate" dir="auto">
                  {detail?.book?.title_ar || 'Text report'}
                </span>
                {detail && (
                  <span className="text-[11px] font-medium text-[#777777] shrink-0">
                    vol {detail.report.volume_number} · page {detail.report.page_number}
                  </span>
                )}
                {status && (
                  <AdminStatusBadge status={STATUS_BADGE[status] || 'neutral'} label={status.replace('_', ' ')} />
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {detail?.book && (
                  <Link
                    href={`/read/${detail.book.slug}/${detail.report.page_number}`}
                    target="_blank"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#967323] hover:underline"
                  >
                    Open in reader <ExternalLink className="w-3 h-3" />
                  </Link>
                )}
                <button
                  type="button"
                  onClick={close}
                  aria-label="Close"
                  className="p-1.5 rounded-xl hover:bg-[#C49A3A]/15 text-[#737373]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-5 space-y-5">
              {loading && <p className="text-xs text-[#777777]">Loading…</p>}

              {detail && (
                <>
                  {/* The page, with the reported text highlighted */}
                  <section className="space-y-1.5">
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#777777]">Page text</h3>
                    {detail.page ? (
                      <div
                        dir="rtl"
                        className="font-arabic text-base leading-loose text-[#292929] whitespace-pre-wrap rounded-2xl border border-[#E8E3D6] bg-white p-4 max-h-72 overflow-y-auto"
                      >
                        {detail.page.before}{' '}
                        <mark className="rounded bg-[#F2D675]/70 px-0.5">{detail.page.selected}</mark>{' '}
                        {detail.page.after}
                      </div>
                    ) : (
                      <div
                        className={`flex items-start gap-2 rounded-2xl border p-3 text-xs ${
                          detail.pageLoaded && status !== 'new'
                            ? 'border-[#E8E3D6] bg-[#FCFBF7] text-[#777777]'
                            : 'border-amber-200 bg-amber-50 text-amber-800'
                        }`}
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          {!detail.pageLoaded
                            ? 'The page text could not be loaded.'
                            : status === 'new'
                              ? 'The reported text was not found on the page any more (it may already be corrected). Accepting is disabled.'
                              : 'This report is already handled, so the page text has changed and the original selection can no longer be highlighted. The columns below show the text as it was reported.'}
                        </span>
                      </div>
                    )}
                  </section>

                  {/* Current vs suggested */}
                  <section className="grid sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#777777]">
                        {status === 'new' ? 'Current text' : 'Text as reported'}
                      </h3>
                      <p
                        dir="rtl"
                        className="font-arabic text-base leading-loose rounded-2xl border border-red-200 bg-red-50/60 p-3 whitespace-pre-wrap"
                      >
                        {detail.page?.selected || detail.report.selected_text}
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#777777]">
                        Suggested by the reader
                      </h3>
                      <p
                        dir="rtl"
                        className="font-arabic text-base leading-loose rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3 whitespace-pre-wrap"
                      >
                        {detail.report.suggested_text ?? '—'}
                      </p>
                    </div>
                  </section>

                  {detail.report.note && (
                    <p className="text-xs text-[#555555]" dir="auto">
                      <span className="font-semibold">Reader note:</span> {detail.report.note}
                    </p>
                  )}
                  {detail.report.admin_note && (
                    <p className="text-xs text-red-600" dir="auto">
                      <span className="font-semibold">Admin note:</span> {detail.report.admin_note}
                    </p>
                  )}

                  {status === 'new' && (
                    <>
                      <section className="space-y-1.5">
                        <label className="text-[11px] font-bold uppercase tracking-wider text-[#777777]">
                          Final text (replaces the highlighted text)
                        </label>
                        <textarea
                          dir="rtl"
                          value={finalText}
                          onChange={(e) => setFinalText(e.target.value)}
                          rows={4}
                          className="w-full rounded-2xl border border-[#E8E3D6] bg-white px-3.5 py-2.5 font-arabic text-base leading-loose text-[#292929] resize-y"
                        />
                        <p className="text-[11px] text-[#777777]">
                          The highlighted text is replaced by exactly this text. Any layout marks inside the
                          highlighted part (e.g. a footnote divider) are removed.
                        </p>
                      </section>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busy || !detail.page}
                          onClick={() => void call('accept')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C29D3D] hover:bg-[#967323] text-white text-xs font-semibold disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          {busy ? 'Working…' : 'Accept & re-index'}
                        </button>
                        <input
                          type="text"
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder="Reason for rejecting (optional)"
                          className="flex-1 min-w-[180px] rounded-xl border border-[#E8E3D6] bg-white px-3 py-2 text-xs"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void call('reject')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#E8E3D6] bg-white text-xs font-semibold text-red-600 hover:border-red-300 disabled:opacity-50"
                        >
                          <Ban className="w-3.5 h-3.5" /> Reject
                        </button>
                      </div>
                    </>
                  )}

                  {status === 'pending_reindex' && (
                    <div className="space-y-2">
                      <p className="text-xs text-[#555555]">
                        The corrected text is already saved and shown to readers, but the Qdrant search index
                        for this page is not updated yet.
                      </p>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void call('retry')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C29D3D] hover:bg-[#967323] text-white text-xs font-semibold disabled:opacity-50"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        {busy ? 'Working…' : 'Retry re-index'}
                      </button>
                    </div>
                  )}
                </>
              )}

              {message && (
                <p
                  role="status"
                  className={`text-xs font-semibold ${
                    message.startsWith('Correction saved') ? 'text-amber-700' : 'text-emerald-700'
                  }`}
                >
                  {message}
                </p>
              )}
              {error && (
                <p role="alert" className="text-xs font-semibold text-red-600">
                  {error}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
