import { getUserStorageLimitBytes } from '@/lib/library/quota';
import { UserRoundCog, CheckCircle2, ShieldAlert } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { adminToggleUserStatusAction } from '@/lib/auth/actions';
import { getPerUserStorageMap } from '@/lib/admin/telemetry';
import { AdminPageHeader } from '@/components/admin/AdminPrimitives';
import { AdminUsersClient, type AdminUserRow } from '@/components/admin/AdminUsersClient';
import type { ProfileRecord } from '@/types/database';
import { getFreeDailyAiLimit } from '@/lib/ai/providers';
import { AreaChart, BarList, CHART_COLORS, Donut, Gauge } from '@/components/admin/charts';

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

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    const [{ data: profileData }, { data: rolesData }] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at', { ascending: false }).limit(200),
      supabase.from('user_roles').select('user_id, role'),
    ]);

    const roleMap = new Map<string, string[]>();
    for (const r of rolesData || []) {
      const list = roleMap.get(r.user_id) || [];
      list.push(r.role);
      roleMap.set(r.user_id, list);
    }

    const profiles = (profileData as ProfileRecord[]) ?? [];

    // Deep-research credits and this month's notebook usage, keyed by user
    const monthKey = new Date().toISOString().slice(0, 7);
    const [creditsRes, monthlyRes] = await Promise.all([
      supabase.from('gister_credits').select('user_id, plan_tier, monthly_gister_credits, used_gister_credits'),
      supabase.from('notebook_monthly_usage').select('user_id, total_count, deep_count').eq('month_key', monthKey),
    ]);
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
      credits: creditByUser.get(p.id) ?? null,
      notebookMonth: monthlyByUser.get(p.id) ?? null,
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
      label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
      n: 0,
    });
  }
  for (const u of userRows) {
    const day = signupDays.find((d) => d.key === String(u.created_at).slice(0, 10));
    if (day) day.n += 1;
  }
  const activeCount = userRows.filter((u) => u.is_active).length;
  const premiumCount = userRows.filter((u) => u.subscription_tier === 'premium').length;
  const maxBeta = Number(process.env.MAX_BETA_USERS) || 20;
  const storageLimitBytes = getUserStorageLimitBytes();
  const dailyAiLimit = getFreeDailyAiLimit();

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="User Management"
        subtitle="Who is using the app, how much of their daily AI limit and credits they have used, and how much space they take. Open a card for details."
        icon={UserRoundCog}
      />

      {params.message === 'user_status_updated' && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>User account status updated and recorded in audit_logs.</span>
        </div>
      )}

      {params.error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-700 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4" />
          <span>{params.error}</span>
        </div>
      )}

      {userRows.length > 0 && (
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div className="rounded-2xl border border-[#E8E3D6] bg-white shadow-2xs p-4 sm:p-5 lg:col-span-2">
            <h2 className="text-sm font-bold text-[#292929] mb-3">New sign-ups, last 30 days</h2>
            <AreaChart
              height={150}
              labels={signupDays.map((d) => d.label)}
              series={[{ name: 'Sign-ups', color: CHART_COLORS.green, values: signupDays.map((d) => d.n) }]}
            />
          </div>
          <div className="rounded-2xl border border-[#E8E3D6] bg-white shadow-2xs p-4 sm:p-5 space-y-4">
            <h2 className="text-sm font-bold text-[#292929]">Accounts</h2>
            <Donut
              size={110}
              centerValue={String(userRows.length)}
              centerLabel="users"
              segments={[
                { label: 'Active', value: activeCount, color: CHART_COLORS.gold },
                { label: 'Suspended', value: userRows.length - activeCount, color: CHART_COLORS.red },
              ]}
            />
            <div className="flex items-center justify-between text-xs text-[#777777] border-t border-[#E8E3D6] pt-3">
              <span>Beta seats</span>
              <b className="text-[#292929] tabular-nums">{userRows.length} / {maxBeta}</b>
            </div>
            <div className="flex items-center justify-between text-xs text-[#777777]">
              <span>Premium</span>
              <b className="text-[#292929] tabular-nums">{premiumCount}</b>
            </div>
          </div>
        </section>
      )}

      <AdminUsersClient
        profiles={userRows}
        dailyAiLimit={dailyAiLimit}
        storageLimitBytes={storageLimitBytes}
        currentAdminId={ctx.user?.id}
        toggleUserStatusAction={adminToggleUserStatusAction}
      />
    </div>
  );
}
