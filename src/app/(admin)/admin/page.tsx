import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Cpu,
  Database,
  Flag,
  Search,
  Sparkles,
  UserRoundCog,
  ThumbsDown,
  type LucideIcon,
} from 'lucide-react';
import { BETA_SEATS } from '@/lib/ai/beta';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { getAuthContext } from '@/lib/auth/guards';
import { getAdminTelemetry } from '@/lib/admin/telemetry';
import { getActivityPage } from '@/lib/admin/activity';
import { getDashboardInsights, type DashboardInsights } from '@/lib/admin/insights';
import {
  AreaChart,
  CHART_COLORS,
  Delta,
  Donut,
  Gauge,
  Sparkline,
} from '@/components/admin/charts';
import { AdminStatusBadge } from '@/components/admin/AdminPrimitives';
import { AdminGreeting, LocalTime, UsageTrend } from '@/components/admin/DashboardClient';

// Free Supabase tier database size; the gauge warns as it fills.
const DB_LIMIT_BYTES = 500 * 1024 * 1024;

function activityIcon(kind: string): LucideIcon {
  if (kind.startsWith('BOOK_STATUS') || kind.startsWith('BOOKS_')) return BookOpen;
  if (kind.startsWith('USER_')) return UserRoundCog;
  if (kind.includes('TEXT_REPORT')) return Flag;
  if (kind.startsWith('AI_RATED') || kind.startsWith('FEEDBACK')) return ThumbsDown;
  if (kind === 'SEARCHED') return Search;
  return Sparkles;
}

const card = 'rounded-2xl border border-[#E8E3D6] bg-white shadow-2xs';

function sum(values: number[]) {
  return values.reduce((a, b) => a + b, 0);
}

function KpiCard({
  label,
  value,
  caption,
  icon: Icon,
  spark,
  sparkColor,
  delta,
  href,
}: {
  label: string;
  value: string;
  caption: string;
  icon: LucideIcon;
  spark?: number[];
  sparkColor?: string;
  delta?: React.ReactNode;
  href: string;
}) {
  return (
    <Link
      href={href}
      className={`${card} group p-3 flex flex-col gap-1.5 hover:border-[#C29D3D] hover:-translate-y-0.5 hover:shadow-sm transition-all duration-200 motion-reduce:transition-none motion-reduce:hover:translate-y-0`}
    >
      <div className="flex items-center gap-2">
        <span className="w-[34px] h-[34px] shrink-0 rounded-[11px] bg-[#F7F0DE] flex items-center justify-center">
          <Icon className="w-[17px] h-[17px] text-[#967323]" />
        </span>
        <span className="flex-1 min-w-0 text-[23px] font-bold text-[#211C10] tracking-tight tabular-nums leading-none">{value}</span>
        {delta}
      </div>
      <div>
        <p className="text-[13px] font-semibold text-[#211C10] leading-snug">{label}</p>
        <p className="text-xs text-[#777777] leading-snug">{caption}</p>
      </div>
      {spark && <Sparkline values={spark} color={sparkColor} />}
    </Link>
  );
}

function AttentionStrip({
  a,
  helpful,
}: {
  a: DashboardInsights['attention'];
  helpful: number;
}) {
  const items = [
    { n: a.openReports, label: 'text reports to review', href: '/admin/feedback', icon: Flag },
    { n: a.badAnswers, label: 'poorly rated answers to review', href: '/admin/feedback?tab=ai&review=open', icon: ThumbsDown },
  ].filter((i) => i.n > 0);

  // One bad item turns the whole card red; when all is clear the greeting card shows the good news.
  if (items.length === 0) return null;
  return (
    <div className="rounded-2xl bg-red-600 text-white p-4 shadow-sm">
      <p className="flex items-center gap-2 text-sm font-bold mb-3">
        <AlertTriangle className="w-5 h-5" />
        Needs your attention
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {items.map((i) => {
          const Icon = i.icon;
          return (
            <Link
              key={i.label}
              href={i.href}
              className="flex items-center gap-3 rounded-xl bg-white/15 hover:bg-white/25 px-3.5 py-3 transition-colors"
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="text-2xl font-bold tabular-nums leading-none">{i.n}</span>
              <span className="text-xs text-white/90 flex-1">{i.label}</span>
              <ArrowUpRight className="w-4 h-4 shrink-0" />
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export default async function AdminOverviewPage() {
  const ctx = await getAuthContext();
  const configured = ctx.isConfigured;
  const [telemetry, activity, insights, beta] = await Promise.all([
    getAdminTelemetry(configured),
    configured ? getActivityPage({ limit: 6 }).then((p) => p.events) : Promise.resolve([]),
    configured ? getDashboardInsights() : Promise.resolve(null),
    ctx.isAdmin ? createServiceRoleClient()?.from('beta_members').select('user_id', { count: 'exact', head: true }) : null,
  ]);

  const { libraryStats, storage, aiUsage } = telemetry;

  // Show runs of the same event once, with a count
  const recent: { ev: (typeof activity)[number]; times: number }[] = [];
  for (const ev of activity) {
    const prev = recent[recent.length - 1];
    if (prev && prev.ev.kind === ev.kind && prev.ev.detail === ev.detail && prev.ev.actor === ev.actor) prev.times += 1;
    else recent.push({ ev, times: 1 });
  }
  const firstName = (ctx.profile?.full_name || '').trim().split(/\s+/)[0] || '';

  const days = insights?.days ?? [];
  const aiSeries = days.map((d) => d.ai);
  const searchSeries = days.map((d) => d.searches);
  const signupSeries = days.map((d) => d.signups);
  const last = (arr: number[], back = 0) => arr[arr.length - 1 - back] ?? 0;

  const dbBytes = storage.database?.total_db_bytes ?? 0;
  const qd = storage.qdrant;
  const fbTotal = (insights?.feedbackUp ?? 0) + (insights?.feedbackDown ?? 0);
  const satisfaction = fbTotal > 0 ? Math.round(((insights?.feedbackUp ?? 0) / fbTotal) * 100) : null;

  return (
    <div className="space-y-5">
      <AdminGreeting name={firstName}>
        {insights && insights.attention.openReports + insights.attention.badAnswers === 0 && (
          <Link
            href="/admin/feedback?tab=ai"
            className="mt-3.5 flex items-center gap-2.5 rounded-[14px] bg-white px-3 py-2.5 text-[13.5px] leading-snug text-[#245c43]"
          >
            <span className="w-6 h-6 rounded-full bg-[#3f9369] text-white flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </span>
            <span>
              All clear. Every report and poor rating is reviewed.
              {insights.feedbackUp > 0 && (
                <span className="block text-[11px] text-[#56796a] mt-0.5">{insights.feedbackUp} readers found answers helpful so far.</span>
              )}
            </span>
          </Link>
        )}
      </AdminGreeting>

      {insights && <AttentionStrip a={insights.attention} helpful={insights.feedbackUp} />}

      {/* KPIs with trend */}
      <section className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <KpiCard
          label="AI questions today"
          value={String(last(aiSeries))}
          caption={`${sum(aiSeries.slice(-7))} in the last 7 days`}
          icon={Cpu}
          spark={aiSeries.slice(-14)}
          delta={<Delta current={last(aiSeries)} previous={last(aiSeries, 1)} />}
          href="/admin/ai-config"
        />
        <KpiCard
          label="Searches today"
          value={String(last(searchSeries))}
          caption={`${sum(searchSeries.slice(-7))} in the last 7 days`}
          icon={Search}
          spark={searchSeries.slice(-14)}
          sparkColor={CHART_COLORS.blue}
          delta={<Delta current={last(searchSeries)} previous={last(searchSeries, 1)} />}
          href="/admin/settings"
        />
        <KpiCard
          label="Users"
          value={String(libraryStats.totalUsers)}
          caption={`${insights?.activeUsers7d ?? 0} active this week · ${sum(signupSeries)} joined in 30 days`}
          icon={UserRoundCog}
          spark={signupSeries}
          sparkColor={CHART_COLORS.green}
          href="/admin/users"
        />
        <KpiCard
          label="Books"
          value={libraryStats.totalBooks.toLocaleString()}
          caption={`${libraryStats.totalPages.toLocaleString()} pages · ${libraryStats.totalAuthors.toLocaleString()} authors`}
          icon={BookOpen}
          href="/admin/books"
        />
      </section>

      {/* One grid: phones read top to bottom, wide screens put system health beside the trend */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {/* Usage trend, 7 or 30 days */}
        <div className="min-w-0 md:col-span-2 xl:order-1 grid">
          {days.length > 0 ? (
            <UsageTrend labels={days.map((d) => d.label)} ai={aiSeries} searches={searchSeries} />
          ) : (
            <section className={`${card} p-5`}>
              <p className="text-xs text-[#777777] py-6 text-center">Connect Supabase to see usage trends.</p>
            </section>
          )}
        </div>

        <div className={`${card} min-w-0 xl:order-3 p-4 sm:p-5 space-y-4`}>
          <h2 className="text-sm font-bold text-[#211C10]">Books by status</h2>
          <Donut
            centerValue={libraryStats.totalBooks.toLocaleString()}
            centerLabel="books"
            segments={[
              { label: 'Published', value: libraryStats.publishedBooks, color: CHART_COLORS.gold },
              { label: 'Draft', value: libraryStats.draftBooks, color: '#d6c28a' },
              {
                label: 'Archived',
                value: Math.max(0, libraryStats.totalBooks - libraryStats.publishedBooks - libraryStats.draftBooks),
                color: '#bdb8a8',
              },
            ]}
          />
        </div>

        <div className={`${card} min-w-0 xl:order-3 p-4 sm:p-5 space-y-4`}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#211C10]">Books by discipline</h2>
            <Link href="/admin/categories" className="text-[11px] font-semibold text-[#967323] hover:underline">
              Manage
            </Link>
          </div>
          {(insights?.booksByCategory ?? []).length === 0 ? (
            <p className="text-xs text-[#777777]">No books filed yet.</p>
          ) : (
            <div className="space-y-3">
              {(insights?.booksByCategory ?? []).map((c, i, arr) => (
                <div key={c.name}>
                  <div className="flex items-baseline justify-between gap-3 text-[13px]">
                    <span className="text-[#211C10] truncate">{c.name}</span>
                    <b className="tabular-nums text-[#211C10]">{c.count.toLocaleString()}</b>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#F7F0DE] mt-1.5 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#C29D3D] admin-grow origin-left"
                      style={{ width: `${Math.max(2, (c.count / Math.max(1, arr[0].count)) * 100)}%`, animationDelay: `${i * 40}ms` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={`${card} min-w-0 xl:order-3 p-4 sm:p-5 space-y-4`}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#211C10]">Answer ratings</h2>
            <Link href="/admin/feedback?tab=ai" className="text-[11px] font-semibold text-[#967323] hover:underline">
              Open
            </Link>
          </div>
          {fbTotal === 0 ? (
            <p className="text-xs text-[#777777]">No ratings yet. They appear when readers use 👍 or 👎 on an answer.</p>
          ) : (
            <Donut
              centerValue={`${satisfaction}%`}
              centerLabel="helpful"
              segments={[
                { label: 'Helpful', value: insights?.feedbackUp ?? 0, color: CHART_COLORS.green },
                { label: 'Not helpful', value: insights?.feedbackDown ?? 0, color: CHART_COLORS.red },
              ]}
            />
          )}
        </div>

      {/* Health */}
      <section className={`${card} min-w-0 xl:order-2 p-4 sm:p-5`}>
        <h2 className="text-sm font-bold text-[#211C10] mb-4 flex items-center gap-2">
          <Database className="w-4 h-4 text-[#C29D3D]" /> System health
        </h2>
        <div className="grid grid-cols-2 gap-4 max-w-md mx-auto">
          <Gauge
            size={96}
            value={dbBytes}
            max={DB_LIMIT_BYTES}
            label="Database"
            sublabel={storage.database ? `${(dbBytes / 1048576).toFixed(0)} of 500 MB` : 'Stats unavailable'}
          />
          <Gauge
            size={96}
            value={beta?.count ?? 0}
            max={BETA_SEATS}
            label="Beta 20"
            sublabel={`${beta?.count ?? 0} of ${BETA_SEATS} seats`}
            warnAt={2}
            dangerAt={2}
          />
        </div>
        <div className="mt-4 divide-y divide-[#E8E3D6] text-[13px]">
          <Link href="/admin/qdrant" className="flex items-center justify-between gap-3 py-3 hover:bg-[#FCFBF7] transition-colors">
            <span className="min-w-0">
              <span className="block font-semibold text-[#211C10]">Search index</span>
              <span className="block text-[11px] text-[#777777]">
                {qd.pointsCount !== null ? `${qd.pointsCount.toLocaleString()} vectors` : 'No data'}
              </span>
            </span>
            <AdminStatusBadge status={qd.reachable ? 'active' : 'failed'} label={qd.reachable ? 'Online' : 'Unreachable'} />
          </Link>
          <Link href="/admin/ai-config" className="flex items-center justify-between gap-3 py-3 hover:bg-[#FCFBF7] transition-colors">
            <span className="min-w-0">
              <span className="block font-semibold text-[#211C10]">AI model</span>
              <span className="block text-[11px] text-[#777777] truncate">{aiUsage.activeModel}</span>
            </span>
            <AdminStatusBadge
              status={aiUsage.providerConfigured ? 'active' : 'pending'}
              label={aiUsage.providerConfigured ? 'Key set' : 'Key missing'}
            />
          </Link>
        </div>
      </section>

      {/* Recent activity */}
      <section className={`${card} min-w-0 md:col-span-2 xl:col-span-3 xl:order-4 p-4 sm:p-5`}>
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-sm font-bold text-[#211C10] flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#C29D3D]" /> Recent activity
          </h2>
          <Link
            href="/admin/settings"
            className="h-8 px-3 rounded-full bg-[#F7F0DE] text-xs font-semibold text-[#7a5c17] inline-flex items-center gap-0.5 hover:bg-[#F1E6C6] transition-colors"
          >
            See all <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        {recent.length === 0 ? (
          <p className="text-xs text-[#777777]">Nothing recorded yet. Admin actions and reader activity show up here.</p>
        ) : (
          <ul className="divide-y divide-[#F0EBDC]">
            {recent.map(({ ev, times }) => {
              const Icon = activityIcon(ev.kind);
              return (
                <li key={ev.id} className="flex items-center gap-3 py-2.5">
                  <span className="w-9 h-9 rounded-xl bg-[#F7F0DE] text-[#967323] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 flex-1 text-[13px]">
                    <p className="font-semibold text-[#211C10] truncate">
                      {ev.title}
                      {times > 1 && <span className="font-normal text-[#777777]"> × {times}</span>}
                    </p>
                    <p dir="auto" className="text-[11px] text-[#777777] truncate lg:text-left">
                      {ev.detail || ev.actor}
                    </p>
                  </div>
                  <LocalTime iso={ev.created_at} />
                </li>
              );
            })}
          </ul>
        )}
      </section>
      </div>
    </div>
  );
}
