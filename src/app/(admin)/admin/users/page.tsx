import { getUserStorageLimitBytes } from '@/lib/library/quota';
import { CheckCircle2, ShieldAlert } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { adminResetUserAction, adminToggleUserStatusAction } from '@/lib/auth/actions';
import { getPerUserStorageMap } from '@/lib/admin/telemetry';
import { AdminUsersClient, type AdminUserRow } from '@/components/admin/AdminUsersClient';
import type { ProfileRecord } from '@/types/database';
import { getFreeDailyAiLimit } from '@/lib/ai/providers';
import { getPlanTokens } from '@/lib/ai/planStore';
import { PLANS, isPlanId, planExpired, usedThisPeriod, type PlanId } from '@/lib/ai/plans';
import { Sparkline } from '@/components/admin/charts';

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const ctx = await getAuthContext();
  const params = await searchParams;
  let userRows: AdminUserRow[] = [];
  let creditByUser = new Map<string, { tier: string; used: number; monthly: number }>();
  let monthlyByUser = new Map<string, { total: number; deep: number }>();
  const planByUser = new Map<string, NonNullable<AdminUserRow['plan']>>();

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    // All at once: one after another they made this page slow
    const monthKey = new Date().toISOString().slice(0, 7);
    const [{ data: profileData }, { data: rolesData }, creditsRes, monthlyRes, plansRes, planAmounts] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at', { ascending: false }).limit(200),
      supabase.from('user_roles').select('user_id, role'),
      // Deep-research credits and this month's notebook usage, keyed by user
      supabase.from('gister_credits').select('user_id, plan_tier, monthly_gister_credits, used_gister_credits'),
      supabase.from('notebook_monthly_usage').select('user_id, total_count, deep_count').eq('month_key', monthKey),
      supabase.from('user_plans').select('user_id, plan, source, period_start, used_tokens'),
      getPlanTokens(),
    ]);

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
    }));
  }

  // 30-day signups, account status and beta seats, all from the loaded profiles
  const signupDays: { label: string; key: string; n: number }[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() - i);
    signupDays.push({
      key: d.toISOString().slice(0, 10),
      label: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
      n: 0,
    });
  }
  for (const u of userRows) {
    const day = signupDays.find((d) => d.key === String(u.created_at).slice(0, 10));
    if (day) day.n += 1;
  }
  const activeCount = userRows.filter((u) => u.is_active).length;
  const proCount = userRows.filter((u) => u.plan).length;
  const maxBeta = Number(process.env.MAX_BETA_USERS) || 20;
  const dailyAiLimit = getFreeDailyAiLimit();

  const signupTotal = signupDays.reduce((sum, d) => sum + d.n, 0);
  const activePct = userRows.length ? (activeCount / userRows.length) * 100 : 0;
  const box = 'flex flex-col min-w-0 rounded-2xl border border-[#E8E3D6] bg-white p-[11px] lg:p-4';
  const accountRows = [
    { label: 'Active', n: activeCount },
    { label: 'Suspended', n: userRows.length - activeCount },
    { label: 'Pro', n: proCount },
  ];

  return (
    <div className="max-w-xl md:max-w-none mx-auto space-y-2.5 lg:space-y-4">
      <h1 className="text-xl lg:text-2xl font-bold text-[#292929]">Users</h1>

      {params.message === 'user_status_updated' && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>User account status updated and recorded in audit_logs.</span>
        </div>
      )}

      {params.message === 'user_reset' && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>The account was reset. They start fresh.</span>
        </div>
      )}

      {params.error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-700 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4" />
          <span>{params.error}</span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 lg:gap-3">
        <section className={box}>
          <h2 className="mb-1.5 flex items-center justify-between gap-1 text-[12.5px] font-bold text-[#292929]">
            Sign-ups
            <span className="text-[11.5px] font-semibold text-[#77736a] whitespace-nowrap">{signupTotal} in 30d</span>
          </h2>
          <div
            className="mt-auto"
            role="img"
            aria-label={
              signupDays.filter((d) => d.n > 0).map((d) => `${d.label}: ${d.n}`).join(', ') || 'No sign-ups in the last 30 days'
            }
          >
            <Sparkline values={signupDays.map((d) => d.n)} color="#3f9369" height={54} />
          </div>
          <p className="mt-1 flex justify-between text-[10.5px] text-[#77736a]">
            <span>{signupDays[0].label}</span>
            <span>{signupDays[signupDays.length - 1].label}</span>
          </p>
        </section>

        <section className={box}>
          <h2 className="mb-1.5 text-[12.5px] font-bold text-[#292929]">Accounts</h2>
          <div className="flex items-center gap-2">
            <div
              className="w-[52px] h-[52px] shrink-0 rounded-full flex items-center justify-center"
              style={{
                background: userRows.length
                  ? `conic-gradient(#bd9d4f ${activePct}%, #c93a32 0)`
                  : '#f1ecdd',
              }}
            >
              <span className="w-[38px] h-[38px] rounded-full bg-white flex items-center justify-center text-lg font-extrabold text-[#292929] tabular-nums">
                {userRows.length}
              </span>
            </div>
            <ul className="flex-1 min-w-0 text-[11px] text-[#77736a]">
              {accountRows.map((r) => (
                <li key={r.label} className="flex justify-between gap-1">
                  {r.label}
                  <b className="text-[#292929] tabular-nums">{r.n}</b>
                </li>
              ))}
            </ul>
          </div>
          <p className="mt-auto flex justify-between pt-2 text-[11.5px] text-[#77736a]">
            <span>Beta seats</span>
            <b className="text-[#292929] tabular-nums">
              {userRows.length} / {maxBeta}
            </b>
          </p>
        </section>
      </div>

      <AdminUsersClient
        profiles={userRows}
        dailyAiLimit={dailyAiLimit}
        currentAdminId={ctx.user?.id}
        toggleUserStatusAction={adminToggleUserStatusAction}
        resetUserAction={adminResetUserAction}
      />
    </div>
  );
}
