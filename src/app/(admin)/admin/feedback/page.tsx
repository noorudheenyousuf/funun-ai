import Link from 'next/link';
import { Flag, ThumbsDown, ThumbsUp } from 'lucide-react';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { AdminPageHeader, AdminStatusBadge } from '@/components/admin/AdminPrimitives';
import { BarList, CHART_COLORS, Donut } from '@/components/admin/charts';
import { ReviewAllButton, ReviewButton } from '@/components/admin/AdminFeedbackReviewButton';
import {
  AdminTextReportsClient,
  type AdminTextReportRow,
} from '@/components/admin/AdminTextReportsClient';

// Reads are done with the signed-in admin's own client, so RLS (is_admin) decides what is visible.
export const dynamic = 'force-dynamic';

const STATUSES = ['new', 'pending_reindex', 'resolved', 'rejected'] as const;
const REASONS = ['wrong_answer', 'wrong_source', 'incomplete', 'other'] as const;
const LIMIT = 100;

type SearchParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || '';

function tabHref(tab: string, params: Record<string, string>) {
  const q = new URLSearchParams({ tab, ...params });
  for (const [k, v] of Array.from(q.entries())) if (!v) q.delete(k);
  return `/admin/feedback?${q.toString()}`;
}

export default async function AdminFeedbackPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;
  const tab = one(sp.tab) === 'ai' ? 'ai' : 'reports';
  const status = (STATUSES as readonly string[]).includes(one(sp.status)) ? one(sp.status) : '';
  const bookFilter = one(sp.book);
  const rating = one(sp.rating) === 'up' || one(sp.rating) === 'down' ? one(sp.rating) : '';
  const reason = (REASONS as readonly string[]).includes(one(sp.reason)) ? one(sp.reason) : '';
  const review = one(sp.review) === 'open' || one(sp.review) === 'done' ? one(sp.review) : '';

  const supabase = await createServerSupabaseClient();

  // ---- per-book report counts (always shown) ----
  const { data: allReports } = await supabase
    .from('text_reports')
    .select('book_id, status')
    .limit(5000);
  const perBook = new Map<string, { total: number; open: number }>();
  for (const r of allReports || []) {
    const entry = perBook.get(r.book_id as string) || { total: 0, open: 0 };
    entry.total += 1;
    if (r.status === 'new' || r.status === 'pending_reindex') entry.open += 1;
    perBook.set(r.book_id as string, entry);
  }
  const bookIdsWithReports = Array.from(perBook.keys());
  const { data: bookRows } = bookIdsWithReports.length
    ? await supabase.from('books').select('id, slug, title_ar').in('id', bookIdsWithReports)
    : { data: [] as Array<{ id: string; slug: string; title_ar: string }> };
  const bookById = new Map((bookRows || []).map((b) => [b.id as string, b]));

  const openTotal = Array.from(perBook.values()).reduce((n, e) => n + e.open, 0);

  const filterParams = { status, book: bookFilter, rating, reason, review };

  // ---- summary charts (all ratings, not just the filtered page) ----
  const { data: fbAll } = await supabase.from('ai_feedback').select('rating, reason').limit(5000);
  const fbUp = (fbAll || []).filter((f) => f.rating === 'up').length;
  const fbDown = (fbAll || []).filter((f) => f.rating === 'down').length;
  const reasonCounts = new Map<string, number>();
  for (const f of fbAll || []) {
    if (f.rating === 'down' && f.reason) {
      reasonCounts.set(f.reason as string, (reasonCounts.get(f.reason as string) || 0) + 1);
    }
  }
  const { count: openDownCount } = await supabase
    .from('ai_feedback')
    .select('id', { count: 'exact', head: true })
    .eq('rating', 'down')
    .is('reviewed_at', null);
  const statusCounts = new Map<string, number>();
  for (const r of allReports || []) {
    statusCounts.set(r.status as string, (statusCounts.get(r.status as string) || 0) + 1);
  }

  // ---- tab data ----
  let reportRows: AdminTextReportRow[] = [];
  let aiRows: Array<{
    id: string;
    created_at: string;
    rating: string;
    reason: string | null;
    reviewed_at?: string | null;
    comment: string | null;
    question: string;
    answer: string;
    model: string | null;
    source_ids: unknown;
    user_id: string;
  }> = [];

  if (tab === 'reports') {
    let query = supabase
      .from('text_reports')
      .select(
        'id, user_id, book_id, volume_number, page_number, selected_text, suggested_text, note, status, admin_note, created_at'
      )
      .order('created_at', { ascending: false })
      .limit(LIMIT);
    if (status) query = query.eq('status', status);
    if (bookFilter) query = query.eq('book_id', bookFilter);
    const { data } = await query;

    const userIds = Array.from(new Set((data || []).map((r) => r.user_id as string)));
    const { data: profiles } = userIds.length
      ? await supabase.from('profiles').select('id, user_code, full_name').in('id', userIds)
      : { data: [] as Array<{ id: string; user_code: string | null; full_name: string | null }> };
    const profileById = new Map((profiles || []).map((p) => [p.id as string, p]));

    reportRows = (data || []).map((r) => {
      const book = bookById.get(r.book_id as string);
      const profile = profileById.get(r.user_id as string);
      return {
        id: r.id as string,
        status: r.status as string,
        bookTitle: book?.title_ar || 'Unknown book',
        bookSlug: book?.slug || null,
        volumeNumber: r.volume_number as number,
        pageNumber: r.page_number as number,
        selectedText: r.selected_text as string,
        suggestedText: (r.suggested_text as string | null) ?? null,
        note: (r.note as string | null) ?? null,
        adminNote: (r.admin_note as string | null) ?? null,
        createdAt: r.created_at as string,
        reporter: profile?.user_code || profile?.full_name || 'user',
      };
    });
  } else {
    const build = (cols: string, withReview: boolean) => {
      let q = supabase.from('ai_feedback').select(cols).order('created_at', { ascending: false }).limit(LIMIT);
      if (rating) q = q.eq('rating', rating);
      if (reason) q = q.eq('reason', reason);
      if (withReview && review === 'open') q = q.eq('rating', 'down').is('reviewed_at', null);
      if (withReview && review === 'done') q = q.not('reviewed_at', 'is', null);
      return q;
    };
    const first = await build(
      'id, user_id, created_at, rating, reason, reviewed_at, comment, question, answer, model, source_ids',
      true
    );
    // Before migration 0021 the reviewed_at column does not exist: fall back so the page still loads.
    const res = first.error
      ? await build('id, user_id, created_at, rating, reason, comment, question, answer, model, source_ids', false)
      : first;
    aiRows = (res.data || []) as unknown as typeof aiRows;
  }

  const selectCls =
    'rounded-xl border border-[#E8E3D6] bg-white px-3 py-2 text-xs text-[#292929]';

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Feedback & Reports"
        subtitle="AI answer ratings from readers and text-error reports. Accepting a report corrects the page and re-indexes it in Qdrant."
        icon={Flag}
      />

      <section className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-[#E8E3D6] bg-white shadow-2xs p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#292929]">Answer ratings</h2>
          {fbUp + fbDown === 0 ? (
            <p className="text-xs text-[#777777]">No ratings yet.</p>
          ) : (
            <Donut
              size={110}
              centerValue={`${Math.round((fbUp / (fbUp + fbDown)) * 100)}%`}
              centerLabel="helpful"
              segments={[
                { label: 'Helpful', value: fbUp, color: CHART_COLORS.green },
                { label: 'Not helpful', value: fbDown, color: CHART_COLORS.red },
              ]}
            />
          )}
        </div>
        <div className="rounded-2xl border border-[#E8E3D6] bg-white shadow-2xs p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#292929]">Why answers were rated down</h2>
          <BarList
            color={CHART_COLORS.red}
            emptyText="No down-votes with a reason yet."
            rows={Array.from(reasonCounts.entries())
              .sort((a, b) => b[1] - a[1])
              .map(([k, v]) => ({ label: k.replace('_', ' '), value: v }))}
          />
        </div>
        <div className="rounded-2xl border border-[#E8E3D6] bg-white shadow-2xs p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#292929]">Text reports by status</h2>
          <BarList
            emptyText="No text reports yet."
            rows={STATUSES.filter((s) => statusCounts.get(s)).map((s) => ({
              label: s.replace('_', ' '),
              value: statusCounts.get(s) || 0,
            }))}
          />
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={tabHref('reports', {})}
          className={`px-4 py-2 rounded-xl border text-xs font-semibold ${
            tab === 'reports'
              ? 'border-[#C29D3D] bg-[#F7F0DE] text-[#967323]'
              : 'border-[#E8E3D6] bg-white text-[#777777]'
          }`}
        >
          Text reports{openTotal > 0 ? ` (${openTotal} open)` : ''}
        </Link>
        <Link
          href={tabHref('ai', {})}
          className={`px-4 py-2 rounded-xl border text-xs font-semibold ${
            tab === 'ai'
              ? 'border-[#C29D3D] bg-[#F7F0DE] text-[#967323]'
              : 'border-[#E8E3D6] bg-white text-[#777777]'
          }`}
        >
          AI answer feedback
        </Link>
      </div>

      {tab === 'reports' ? (
        <>
          {bookIdsWithReports.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-[#777777]">
                Reports per book
              </h2>
              <div className="flex flex-wrap gap-2">
                {bookIdsWithReports
                  .sort((a, b) => (perBook.get(b)!.total - perBook.get(a)!.total))
                  .map((id) => {
                    const entry = perBook.get(id)!;
                    const active = bookFilter === id;
                    return (
                      <Link
                        key={id}
                        href={tabHref('reports', { ...filterParams, book: active ? '' : id })}
                        className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs ${
                          active
                            ? 'border-[#C29D3D] bg-[#F7F0DE]'
                            : 'border-[#E8E3D6] bg-white hover:border-[#C29D3D]'
                        }`}
                      >
                        <span dir="auto" className="font-semibold text-[#292929]">
                          {bookById.get(id)?.title_ar || 'Unknown book'}
                        </span>
                        <span className="text-[#777777]">{entry.total}</span>
                        {entry.open > 0 && <AdminStatusBadge status="pending" label={`${entry.open} open`} />}
                      </Link>
                    );
                  })}
              </div>
            </section>
          )}

          <form method="get" className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="tab" value="reports" />
            {bookFilter && <input type="hidden" name="book" value={bookFilter} />}
            <select name="status" defaultValue={status} className={selectCls}>
              <option value="">All statuses</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s.replace('_', ' ')}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#C29D3D] hover:bg-[#967323] text-white text-xs font-semibold"
            >
              Filter
            </button>
            {(status || bookFilter) && (
              <Link href={tabHref('reports', {})} className="text-xs font-semibold text-[#967323] hover:underline">
                Clear filters
              </Link>
            )}
          </form>

          <AdminTextReportsClient reports={reportRows} />
        </>
      ) : (
        <>
          <form method="get" className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="tab" value="ai" />
            <select name="rating" defaultValue={rating} className={selectCls}>
              <option value="">Up and down</option>
              <option value="down">Thumbs down</option>
              <option value="up">Thumbs up</option>
            </select>
            <select name="review" defaultValue={review} className={selectCls}>
              <option value="">Any review state</option>
              <option value="open">Needs review</option>
              <option value="done">Reviewed</option>
            </select>
            <select name="reason" defaultValue={reason} className={selectCls}>
              <option value="">Any reason</option>
              {REASONS.map((r) => (
                <option key={r} value={r}>
                  {r.replace('_', ' ')}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#C29D3D] hover:bg-[#967323] text-white text-xs font-semibold"
            >
              Filter
            </button>
            <ReviewAllButton openCount={openDownCount ?? 0} />
            {(rating || reason || review) && (
              <Link href={tabHref('ai', {})} className="text-xs font-semibold text-[#967323] hover:underline">
                Clear filters
              </Link>
            )}
          </form>

          <div className="space-y-2.5">
            {aiRows.length === 0 && (
              <div className="rounded-2xl border border-[#E8E3D6] bg-white p-8 text-center text-xs text-[#777777]">
                No feedback matches these filters.
              </div>
            )}
            {aiRows.map((f) => {
              const sources = Array.isArray(f.source_ids)
                ? (f.source_ids as Array<{ text_block_id?: string }>)
                    .map((s) => s.text_block_id)
                    .filter(Boolean)
                : [];
              return (
                <details key={f.id} className="rounded-2xl border border-[#E8E3D6] bg-white p-4 group">
                  <summary className="cursor-pointer list-none flex flex-wrap items-center gap-2 text-[11px] text-[#777777]">
                    {f.rating === 'down' ? (
                      <ThumbsDown className="w-4 h-4 text-red-600" />
                    ) : (
                      <ThumbsUp className="w-4 h-4 text-emerald-600" />
                    )}
                    {f.reason && <AdminStatusBadge status="gold" label={f.reason.replace('_', ' ')} />}
                    {f.rating === 'down' && (
                      <AdminStatusBadge
                        status={f.reviewed_at ? 'completed' : 'failed'}
                        label={f.reviewed_at ? 'reviewed' : 'needs review'}
                      />
                    )}
                    <span dir="auto" className="text-sm font-semibold text-[#292929] line-clamp-1 flex-1 min-w-[160px]">
                      {f.question}
                    </span>
                    <span>{`${f.created_at.slice(0, 16).replace('T', ' ')} UTC`}</span>
                  </summary>
                  <div className="mt-3 space-y-3 text-xs text-[#292929]">
                    {f.comment && (
                      <p dir="auto">
                        <span className="font-semibold">Comment:</span> {f.comment}
                      </p>
                    )}
                    <div>
                      <p className="font-semibold text-[#777777] mb-1">Question</p>
                      <p dir="auto" className="whitespace-pre-wrap">
                        {f.question}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-[#777777] mb-1">Answer</p>
                      <p dir="auto" className="whitespace-pre-wrap max-h-64 overflow-y-auto">
                        {f.answer}
                      </p>
                    </div>
                    {f.rating === 'down' && (
                      <div>
                        <ReviewButton id={f.id} reviewed={Boolean(f.reviewed_at)} />
                      </div>
                    )}
                    <p className="text-[11px] text-[#777777]">
                      Model: {f.model || '—'} · Sources: {sources.length > 0 ? sources.join(', ') : 'none'}
                    </p>
                  </div>
                </details>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
