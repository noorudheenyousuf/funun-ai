// Server-only data for the admin dashboard: attention counts, 30-day trends,
// signups, feedback split and books per discipline. Every query fails soft so a
// missing table never breaks the page.

import { getAiPause } from '@/lib/ai/pause';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export interface DayPoint {
  dateKey: string;
  label: string;
  ai: number;
  searches: number;
  signups: number;
}

// Only things an admin can resolve in the console belong here, so the card can turn green.
// Payments and failed imports are left out until they have a resolve flow.
export interface AttentionCounts {
  openReports: number;
  /** Thumbs-down answers nobody has marked reviewed yet */
  badAnswers: number;
}

export interface DashboardInsights {
  attention: AttentionCounts;
  days: DayPoint[];
  activeUsers7d: number;
  totalUsers: number;
  suspendedUsers: number;
  feedbackUp: number;
  feedbackDown: number;
  booksByCategory: { name: string; count: number }[];
}

const DAYS = 30;

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

async function safeCount(q: PromiseLike<{ count: number | null; error: unknown }>): Promise<number> {
  try {
    const res = await q;
    return res.error ? 0 : (res.count ?? 0);
  } catch {
    return 0;
  }
}

/** Red count badges for the sidebar, keyed by nav href. */
export async function getAdminNavBadges(): Promise<Record<string, number>> {
  try {
    const supabase = await createServerSupabaseClient();
    const [reports, requests, pause] = await Promise.all([
      safeCount(
        supabase
          .from('text_reports')
          .select('id', { count: 'exact', head: true })
          .in('status', ['new', 'pending_reindex'])
      ),
      safeCount(supabase.from('book_requests').select('id', { count: 'exact', head: true }).is('reviewed_at', null)),
      getAiPause(),
    ]);
    const out: Record<string, number> = {};
    if (reports + requests > 0) out['/admin/feedback'] = reports + requests;
    // A reminder that readers have no AI until it is started again
    if (pause.paused) out['/admin/ai-cost'] = 1;
    return out;
  } catch {
    return {};
  }
}

export async function getDashboardInsights(): Promise<DashboardInsights> {
  const supabase = await createServerSupabaseClient();
  const now = new Date();
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - (DAYS - 1));
  const startIso = start.toISOString();
  const weekAgo = new Date(now.getTime() - 7 * 86400000).toISOString();

  const days: DayPoint[] = [];
  for (let i = 0; i < DAYS; i++) {
    const d = new Date(start);
    d.setUTCDate(start.getUTCDate() + i);
    days.push({
      dateKey: dayKey(d),
      label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
      ai: 0,
      searches: 0,
      signups: 0,
    });
  }
  const byKey = new Map(days.map((d) => [d.dateKey, d]));

  const [
    aiRes,
    searchRes,
    signupRes,
    activeRes,
    openReports,
    badAnswersRes,
    upRes,
    downRes,
    suspended,
    totalUsers,
    booksRes,
    catsRes,
  ] = await Promise.all([
    supabase.from('messages').select('created_at').eq('role', 'assistant').gte('created_at', startIso).limit(20000),
    supabase.from('search_history').select('created_at').gte('created_at', startIso).limit(20000),
    supabase.from('profiles').select('created_at').gte('created_at', startIso).limit(5000),
    supabase.from('search_history').select('user_id').gte('created_at', weekAgo).limit(20000),
    safeCount(
      supabase.from('text_reports').select('id', { count: 'exact', head: true }).in('status', ['new', 'pending_reindex'])
    ),
    supabase
      .from('ai_feedback')
      .select('id', { count: 'exact', head: true })
      .eq('rating', 'down')
      .is('reviewed_at', null),
    safeCount(supabase.from('ai_feedback').select('id', { count: 'exact', head: true }).eq('rating', 'up')),
    safeCount(supabase.from('ai_feedback').select('id', { count: 'exact', head: true }).eq('rating', 'down')),
    safeCount(supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('is_active', false)),
    safeCount(supabase.from('profiles').select('id', { count: 'exact', head: true })),
    supabase.from('books').select('category_id').limit(20000),
    supabase.from('categories').select('id, name_en, name_ar').limit(500),
  ]);

  const bump = (rows: { created_at?: unknown }[] | null, field: 'ai' | 'searches' | 'signups') => {
    for (const r of rows || []) {
      const k = typeof r.created_at === 'string' ? r.created_at.slice(0, 10) : '';
      const bucket = byKey.get(k);
      if (bucket) bucket[field] += 1;
    }
  };
  bump(aiRes.data, 'ai');
  bump(searchRes.data, 'searches');
  bump(signupRes.data, 'signups');

  const activeSet = new Set<string>();
  for (const r of activeRes.data || []) if (r.user_id) activeSet.add(r.user_id as string);

  const catName = new Map<string, string>();
  for (const c of catsRes.data || []) {
    catName.set(c.id as string, (c.name_en as string) || (c.name_ar as string) || 'Other');
  }
  const catCount = new Map<string, number>();
  for (const b of booksRes.data || []) {
    const id = b.category_id as string;
    catCount.set(id, (catCount.get(id) || 0) + 1);
  }
  const booksByCategory = Array.from(catCount.entries())
    .map(([id, count]) => ({ name: catName.get(id) || 'Other', count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  // Before migration 0021 there is no reviewed_at column; fall back to "down-votes this week".
  const badAnswers = badAnswersRes.error
    ? await safeCount(
        supabase.from('ai_feedback').select('id', { count: 'exact', head: true }).eq('rating', 'down').gte('created_at', weekAgo)
      )
    : (badAnswersRes.count ?? 0);

  return {
    attention: { openReports, badAnswers },
    days,
    activeUsers7d: activeSet.size,
    totalUsers,
    suspendedUsers: suspended,
    feedbackUp: upRes,
    feedbackDown: downRes,
    booksByCategory,
  };
}
