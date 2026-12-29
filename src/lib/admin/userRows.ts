// Server-only: every account with the numbers the Users pages show.

import { getUserStorageLimitBytes } from '@/lib/library/quota';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getPerUserStorageMap } from '@/lib/admin/telemetry';
import type { ProfileRecord } from '@/types/database';
import { getFreeDailyAiLimit } from '@/lib/ai/providers';
import { BETA_SEATS, getBetaLimit } from '@/lib/ai/beta';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { getPlanTokens } from '@/lib/ai/planStore';
import { PLANS, isPlanId, planExpired, usedThisPeriod, type PlanId } from '@/lib/ai/plans';
import type { AdminUserRow } from '@/components/admin/AdminUsersClient';
import { getAuthContext } from '@/lib/auth/guards';
import { getAiBlocked } from '@/lib/ai/userStop';

export async function getAdminUserRows(): Promise<{ userRows: AdminUserRow[]; betaCount: number; currentAdminId?: string }> {
  const ctx = await getAuthContext();
  const dailyAiLimit = getFreeDailyAiLimit();
  let betaCount = 0;
  let userRows: AdminUserRow[] = [];
  let creditByUser = new Map<string, { tier: string; used: number; monthly: number }>();
  let monthlyByUser = new Map<string, { total: number; deep: number }>();
  const planByUser = new Map<string, NonNullable<AdminUserRow['plan']>>();

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    // All at once: one after another they made this page slow
    const monthKey = new Date().toISOString().slice(0, 7);
    const [{ data: profileData }, { data: rolesData }, creditsRes, monthlyRes, plansRes, planAmounts, betaRes, betaLimit] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at', { ascending: false }).limit(200),
      supabase.from('user_roles').select('user_id, role'),
      // Deep-research credits and this month's notebook usage, keyed by user
      supabase.from('gister_credits').select('user_id, plan_tier, monthly_gister_credits, used_gister_credits'),
      supabase.from('notebook_monthly_usage').select('user_id, total_count, deep_count').eq('month_key', monthKey),
      supabase.from('user_plans').select('user_id, plan, source, period_start, used_tokens'),
      getPlanTokens(),
      ctx.isAdmin ? createServiceRoleClient()?.from('beta_members').select('user_id') : null,
      getBetaLimit(),
    ]);
    const stopped = new Set((await getAiBlocked()) ?? []);
    const betaIds = new Set((betaRes?.data || []).map((b) => b.user_id as string));
    betaCount = betaIds.size;

    const roleMap = new Map<string, string[]>();
    for (const r of rolesData || []) {
      const list = roleMap.get(r.user_id) || [];
      list.push(r.role);
      roleMap.set(r.user_id, list);
    }

    const profiles = (profileData as ProfileRecord[]) ?? [];

    creditByUser = new Map(
      (creditsRes.data || []).map((c) => [
        c.user_id as string,
        {
          tier: String(c.plan_tier),
          used: Number(c.used_gister_credits) || 0,
          monthly: Number(c.monthly_gister_credits) || 0,
        },
      ])
    );
    monthlyByUser = new Map(
      (monthlyRes.data || []).map((m) => [
        m.user_id as string,
        { total: Number(m.total_count) || 0, deep: Number(m.deep_count) || 0 },
      ])
    );
    for (const row of plansRes.data || []) {
      if (!isPlanId(row.plan) || planExpired(row.source as string, row.period_start as string)) continue;
      const total = planAmounts[row.plan as PlanId];
      planByUser.set(row.user_id as string, {
        id: row.plan,
        rupees: PLANS.find((p) => p.id === row.plan)!.rupees,
        source: row.source === 'payment' ? 'payment' : 'admin',
        total,
        left: Math.max(0, total - usedThisPeriod(row.period_start as string, Number(row.used_tokens))),
      });
    }

    const recentCountByUser = new Map<string, number>();
    for (const p of profiles) {
      const recents = Array.isArray(p.reading_preferences?.recentBooks)
        ? p.reading_preferences.recentBooks.length
        : 0;
      recentCountByUser.set(p.id, recents);
    }

    const storageMap = await getPerUserStorageMap(
      profiles.map((p) => p.id),
      recentCountByUser
    );

    userRows = profiles.map((p) => ({
      ...p,
      roles: roleMap.get(p.id) || ['user'],
      storage: storageMap[p.id],
      savedBytes: (storageMap[p.id]?.bookmarksBytes ?? 0) + (storageMap[p.id]?.annotationsBytes ?? 0),
      savedLimitBytes: (roleMap.get(p.id) || []).includes('admin') ? 0 : getUserStorageLimitBytes(planByUser.has(p.id)),
      credits: creditByUser.get(p.id) ?? null,
      notebookMonth: monthlyByUser.get(p.id) ?? null,
      plan: planByUser.get(p.id) ?? null,
      isBeta: betaIds.has(p.id),
      // null: no AI limit (admin); 0: a free user, who has no AI
      aiStopped: stopped.has(p.id),
      aiLimit: roleMap.get(p.id)?.includes('ADMIN')
        ? null
        : planByUser.has(p.id) || p.subscription_tier === 'premium'
          ? dailyAiLimit
          : betaIds.has(p.id)
            ? betaLimit
            : 0,
    }));
  }

  return { userRows, betaCount, currentAdminId: ctx.user?.id };
}
