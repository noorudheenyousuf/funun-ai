import Link from 'next/link';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { FeedbackFilterBar } from '@/components/admin/AdminFeedbackList';
import { AdminAiFeedbackClient, type AdminAiFeedbackRow } from '@/components/admin/AdminAiFeedbackClient';
import { AdminTextReportsClient, type AdminTextReportRow } from '@/components/admin/AdminTextReportsClient';
import { AdminBookRequestsClient, type AdminBookRequestRow } from '@/components/admin/AdminBookRequestsClient';
import { FeedbackSummary } from '@/components/admin/FeedbackSummary';

// Reads are done with the signed-in admin's own client, so RLS (is_admin) decides what is visible.
export const dynamic = 'force-dynamic';

const REASON_LABEL: Record<string, string> = {
  wrong_answer: 'Wrong answer',
  wrong_source: 'Wrong source',
  incomplete: 'Incomplete',
  other: 'Other reason',
};
/** "Open" covers new reports and corrections still waiting for the search index */
const OPEN_STATUSES = ['new', 'pending_reindex'];
const LIMIT = 100;

type SearchParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || '';

function hrefFor(params: Record<string, string>) {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  return `/admin/feedback?${q.toString()}`;
}

export default async function AdminFeedbackPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const tab = one(sp.tab) === 'ai' ? 'ai' : one(sp.tab) === 'books' ? 'books' : 'reports';
  const supabase = await createServerSupabaseClient();

  // Everything needed for the summary, the counts and the tab badges
  const [{ data: reportData }, { data: ratingData }, { count: openRequests }] = await Promise.all([
    supabase.from('text_reports').select('book_id, status').limit(5000),
    supabase.from('ai_feedback').select('rating, reason, reviewed_at').limit(5000),
    supabase.from('book_requests').select('id', { count: 'exact', head: true }).is('reviewed_at', null),
  ]);
  const allReports = (reportData || []) as Array<{ book_id: string; status: string }>;
  const allRatings = (ratingData || []) as Array<{ rating: string; reason: string | null; reviewed_at: string | null }>;
  const isOpenRating = (f: (typeof allRatings)[number]) => f.rating === 'down' && !f.reviewed_at;
  const openReports = allReports.filter((r) => OPEN_STATUSES.includes(r.status)).length;
  const openRatings = allRatings.filter(isOpenRating).length;

  const reasonCounts = new Map<string, number>();
  for (const f of allRatings) {
    if (f.rating === 'down' && f.reason) reasonCounts.set(f.reason, (reasonCounts.get(f.reason) || 0) + 1);
  }
  const topReason = [...reasonCounts.entries()].sort((a, b) => b[1] - a[1])[0];
  const down = allRatings.filter((f) => f.rating === 'down').length;

  const tabs = [
    { key: 'reports', label: 'Text reports', open: openReports },
    { key: 'ai', label: 'AI answers', open: openRatings },
    { key: 'books', label: 'Book requests', open: openRequests ?? 0 },
  ];

  return (
    <div className="max-w-2xl xl:max-w-none mx-auto">
      <h1 className="text-xl lg:text-2xl font-bold text-[#292929] mb-2 lg:mb-4">Feedback</h1>
      <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_21rem] xl:gap-5 xl:items-start">
      <div className="xl:col-start-2 xl:row-start-1 xl:sticky xl:top-20">
      <FeedbackSummary
        rated={allRatings.length}
        helpful={allRatings.length - down}
        problem={topReason ? { label: REASON_LABEL[topReason[0]] ?? topReason[0], count: topReason[1] } : { label: 'Not helpful', count: down }}
        reports={allReports.length}
        resolved={allReports.filter((r) => r.status === 'resolved').length}
      />
      </div>
      <div className="min-w-0 xl:col-start-1 xl:row-start-1">

      <div className="adm-bar sticky z-20 top-[calc(3.5rem+env(safe-area-inset-top))] sm:top-[calc(4rem+env(safe-area-inset-top))] -mx-4 px-4 lg:mx-0 lg:px-0 mt-1.5 xl:mt-0 bg-[#FCFBF7] border-b border-[#E8E3D6] grid grid-cols-3">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={hrefFor({ tab: t.key })}
            scroll={false}
            aria-current={tab === t.key ? 'page' : undefined}
            className={`flex items-center justify-center gap-1.5 py-2.5 text-[13px] border-b-[3px] transition-colors ${
              tab === t.key ? 'border-[#C29D3D] text-[#292929] font-bold' : 'border-transparent text-[#777777]'
            }`}
          >
            {t.label}
            {t.open > 0 && (
              <span
                aria-label={`${t.open} open`}
                className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] leading-[18px] font-bold text-center"
              >
                {t.open}
              </span>
            )}
          </Link>
        ))}
      </div>

      <div className="space-y-2 pt-2">{tab === 'reports' ? await renderReports() : tab === 'ai' ? await renderRatings() : await renderRequests()}</div>
      </div>
      </div>
    </div>
  );

  async function renderReports() {
    const asked = one(sp.status);
    const status = OPEN_STATUSES.includes(asked) ? 'open' : ['open', 'resolved', 'rejected'].includes(asked) ? asked : '';
    const perBook = new Map<string, number>();
    for (const r of allReports) perBook.set(r.book_id, (perBook.get(r.book_id) || 0) + 1);
    const book = perBook.has(one(sp.book)) ? one(sp.book) : '';

    let query = supabase
      .from('text_reports')
      .select(
        'id, user_id, book_id, volume_number, page_number, selected_text, suggested_text, note, status, admin_note, created_at'
      )
      .order('created_at', { ascending: false })
      .limit(LIMIT);
    if (status === 'open') query = query.in('status', OPEN_STATUSES);
    else if (status) query = query.eq('status', status);
    if (book) query = query.eq('book_id', book);

    const bookIds = [...perBook.keys()];
    const [{ data }, { data: books }] = await Promise.all([
      query,
      bookIds.length
        ? supabase.from('books').select('id, slug, title_ar').in('id', bookIds)
        : Promise.resolve({ data: [] as Array<{ id: string; slug: string; title_ar: string }> }),
    ]);
    const bookById = new Map((books || []).map((b) => [b.id as string, b]));
    const userIds = [...new Set((data || []).map((r) => r.user_id as string))];
    const { data: profiles } = userIds.length
      ? await supabase.from('profiles').select('id, user_code, full_name').in('id', userIds)
      : { data: [] as Array<{ id: string; user_code: string | null; full_name: string | null }> };
    const profileById = new Map((profiles || []).map((p) => [p.id as string, p]));

    const rows: AdminTextReportRow[] = (data || []).map((r) => {
      const b = bookById.get(r.book_id as string);
      const profile = profileById.get(r.user_id as string);
      return {
        id: r.id as string,
        status: r.status as string,
        bookTitle: b?.title_ar || 'Unknown book',
        bookSlug: b?.slug || null,
        volumeNumber: r.volume_number as number,
        pageNumber: r.page_number as number,
        selectedText: r.selected_text as string,
        suggestedText: (r.suggested_text as string | null) ?? null,
        note: (r.note as string | null) ?? null,
        adminNote: (r.admin_note as string | null) ?? null,
        createdAt: r.created_at as string,
        reporter: profile?.user_code || profile?.full_name || 'Reader',
      };
    });

    const inBook = allReports.filter((r) => !book || r.book_id === book);
    const segment = (key: string, label: string, count: number) => ({
      label,
      count,
      active: status === key,
      href: hrefFor({ tab: 'reports', status: key, book }),
    });
    return (
      <>
        <FeedbackFilterBar
          segments={[
            segment('', 'All', inBook.length),
            segment('open', 'Open', inBook.filter((r) => OPEN_STATUSES.includes(r.status)).length),
            segment('resolved', 'Resolved', inBook.filter((r) => r.status === 'resolved').length),
            segment('rejected', 'Rejected', inBook.filter((r) => r.status === 'rejected').length),
          ]}
          optionsTitle="Book"
          options={[
            { label: 'All books', count: allReports.length, active: !book, href: hrefFor({ tab: 'reports', status }) },
            ...[...perBook.entries()]
              .sort((a, b) => b[1] - a[1])
              .map(([id, count]) => ({
                label: bookById.get(id)?.title_ar || 'Unknown book',
                count,
                active: book === id,
                href: hrefFor({ tab: 'reports', status, book: id }),
              })),
          ]}
        />
        <AdminTextReportsClient reports={rows} />
      </>
    );
  }

  async function renderRequests() {
    const { data, error } = await supabase
      .from('book_requests')
      .select('id, user_id, title, author, note, created_at, reviewed_at')
      .order('reviewed_at', { ascending: false, nullsFirst: true })
      .order('created_at', { ascending: false })
      .limit(LIMIT);
    const userIds = [...new Set((data || []).map((r) => r.user_id as string))];
    const { data: profiles } = userIds.length
      ? await supabase.from('profiles').select('id, user_code, full_name').in('id', userIds)
      : { data: [] as Array<{ id: string; user_code: string | null; full_name: string | null }> };
    const profileById = new Map((profiles || []).map((p) => [p.id as string, p]));
    const rows: AdminBookRequestRow[] = (data || []).map((r) => {
      const profile = profileById.get(r.user_id as string);
      return {
        id: r.id as string,
        title: r.title as string,
        author: (r.author as string | null) ?? null,
        note: (r.note as string | null) ?? null,
        createdAt: r.created_at as string,
        done: Boolean(r.reviewed_at),
        reader: profile?.user_code || profile?.full_name || 'Reader',
      };
    });
    return <AdminBookRequestsClient rows={rows} tableMissing={Boolean(error)} />;
  }

  async function renderRatings() {
    const review = ['open', 'done', 'up'].includes(one(sp.review)) ? one(sp.review) : '';
    const reason = one(sp.reason) in REASON_LABEL ? one(sp.reason) : '';

    let query = supabase
      .from('ai_feedback')
      .select('id, created_at, rating, reason, reviewed_at, comment, question, answer, model, source_ids')
      .order('created_at', { ascending: false })
      .limit(LIMIT);
    if (review === 'open') query = query.eq('rating', 'down').is('reviewed_at', null);
    if (review === 'done') query = query.eq('rating', 'down').not('reviewed_at', 'is', null);
    if (review === 'up') query = query.eq('rating', 'up');
    if (reason) query = query.eq('reason', reason);
    const { data } = await query;

    const rows: AdminAiFeedbackRow[] = (data || []).map((f) => ({
      id: f.id as string,
      createdAt: f.created_at as string,
      rating: f.rating === 'down' ? 'down' : 'up',
      reason: f.reason ? (REASON_LABEL[f.reason as string] ?? (f.reason as string)) : null,
      reviewed: Boolean(f.reviewed_at),
      comment: (f.comment as string | null) ?? null,
      question: (f.question as string | null) ?? '',
      answer: (f.answer as string | null) ?? '',
      model: (f.model as string | null) ?? null,
      sources: (Array.isArray(f.source_ids) ? (f.source_ids as Array<{ text_block_id?: string | null }>) : [])
        .map((s) => s.text_block_id)
        .filter((id): id is string => Boolean(id)),
    }));

    const matching = allRatings.filter((f) => !reason || f.reason === reason);
    const segment = (key: string, label: string, count: number) => ({
      label,
      count,
      active: review === key,
      href: hrefFor({ tab: 'ai', review: key, reason }),
    });
    return (
      <>
        <FeedbackFilterBar
          segments={[
            segment('', 'All', matching.length),
            segment('open', 'Open', matching.filter(isOpenRating).length),
            segment('done', 'Reviewed', matching.filter((f) => f.rating === 'down' && f.reviewed_at).length),
            segment('up', 'Helpful', matching.filter((f) => f.rating === 'up').length),
          ]}
          optionsTitle="Reason"
          options={[
            { label: 'Any reason', count: allRatings.length, active: !reason, href: hrefFor({ tab: 'ai', review }) },
            ...Object.entries(REASON_LABEL).map(([key, label]) => ({
              label,
              count: reasonCounts.get(key) || 0,
              active: reason === key,
              href: hrefFor({ tab: 'ai', review, reason: key }),
            })),
          ]}
        />
        <AdminAiFeedbackClient rows={rows} openCount={openRatings} />
      </>
    );
  }
}
