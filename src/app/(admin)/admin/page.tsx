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
  History,
  Plus,
  Search,
  Sparkles,
  UserRoundCog,
  Wallet,
  ThumbsDown,
  type LucideIcon,
} from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { getAdminTelemetry, getUnifiedActivityFeed } from '@/lib/admin/telemetry';
import { getDashboardInsights, type DashboardInsights } from '@/lib/admin/insights';
import {
  AreaChart,
  BarList,
  CHART_COLORS,
  Delta,
  Donut,
  Gauge,
  Sparkline,
} from '@/components/admin/charts';
import { AdminStatusBadge } from '@/components/admin/AdminPrimitives';

// Free Supabase tier database size; the gauge warns as it fills.
const DB_LIMIT_BYTES = 500 * 1024 * 1024;

const card = 'rounded-2xl border border-[#E8E3D6] bg-white shadow-2xs';

function greeting(hour: number) {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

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
      className={`${card} group p-4 flex flex-col gap-2 hover:border-[#C29D3D] hover:-translate-y-0.5 hover:shadow-sm transition-all duration-200 motion-reduce:transition-none motion-reduce:hover:translate-y-0`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-xs font-semibold text-[#777777]">
          <span className="w-7 h-7 rounded-lg bg-[#F7F0DE] flex items-center justify-center">
            <Icon className="w-3.5 h-3.5 text-[#967323]" />
          </span>
          {label}
        </span>
        {delta}
      </div>
      <p className="text-3xl font-bold text-[#292929] tracking-tight tabular-nums leading-none">{value}</p>
      <p className="text-[11px] text-[#777777]">{caption}</p>
      {spark && <Sparkline values={spark} color={sparkColor} />}
    </Link>
  );
}

function AttentionStrip({ a }: { a: DashboardInsights['attention'] }) {
  const items = [
    { n: a.openReports, label: 'text reports to review', href: '/admin/feedback', icon: Flag },
    { n: a.pendingPayments, label: 'payments waiting', href: '/admin/users', icon: Wallet },
    { n: a.failedImports, label: 'failed imports (30 days)', href: '/admin/import', icon: History },
    { n: a.badAnswers, label: 'poorly rated answers (7 days)', href: '/admin/feedback?tab=ai&rating=down', icon: ThumbsDown },
  ].filter((i) => i.n > 0);

  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex items-center gap-2.5 text-sm text-emerald-800">
        <CheckCircle2 className="w-4 h-4 shrink-0" />
        <span className="font-semibold">Nothing needs your attention right now.</span>
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3 sm:p-4">
      <p className="flex items-center gap-2 text-sm font-bold text-amber-900 mb-2.5">
        <AlertTriangle className="w-4 h-4" />
        Needs your attention
      </p>
      <div className="flex flex-wrap gap-2">
        {items.map((i) => {
          const Icon = i.icon;
          return (
            <Link
              key={i.label}
              href={i.href}
              className="inline-flex items-center gap-2 rounded-xl bg-white border border-amber-200 px-3 py-2 text-xs hover:border-[#C29D3D] hover:shadow-sm transition-all"
            >
              <Icon className="w-3.5 h-3.5 text-amber-700" />
              <span className="font-bold text-[#292929] tabular-nums">{i.n}</span>
              <span className="text-[#777777]">{i.label}</span>
              <ArrowUpRight className="w-3 h-3 text-[#967323]" />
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
  const [telemetry, activity, insights] = await Promise.all([
    getAdminTelemetry(configured),
    configured ? getUnifiedActivityFeed(6) : Promise.resolve([]),
    configured ? getDashboardInsights() : Promise.resolve(null),
  ]);

  const { libraryStats, storage, aiUsage } = telemetry;
  const adminName = ctx.profile?.full_name || 'Admin';
  const now = new Date();
  const dateText = now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

  const days = insights?.days ?? [];
  const aiSeries = days.map((d) => d.ai);
  const searchSeries = days.map((d) => d.searches);
  const signupSeries = days.map((d) => d.signups);
  const last = (arr: number[], back = 0) => arr[arr.length - 1 - back] ?? 0;

  const maxBeta = Number(process.env.MAX_BETA_USERS) || 20;
  const dbBytes = storage.database?.total_db_bytes ?? 0;
  const qd = storage.qdrant;
  const fbTotal = (insights?.feedbackUp ?? 0) + (insights?.feedbackDown ?? 0);
  const satisfaction = fbTotal > 0 ? Math.round(((insights?.feedbackUp ?? 0) / fbTotal) * 100) : null;

  return (
    <div className="space-y-5">
      {/* Title row with the three actions an admin reaches for most */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#292929]">
            {greeting(now.getHours())}, {adminName}
          </h1>
          <p className="text-xs text-[#777777] mt-1">{dateText}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/books/new"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#C29D3D] hover:bg-[#967323] text-white text-xs font-semibold transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Add book
          </Link>
          <Link
            href="/admin/feedback"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E8E3D6] bg-white hover:border-[#C29D3D] text-xs font-semibold text-[#292929] transition-colors"
          >
            <Flag className="w-3.5 h-3.5 text-[#967323]" /> Review reports
          </Link>
          <Link
            href="/admin/users"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E8E3D6] bg-white hover:border-[#C29D3D] text-xs font-semibold text-[#292929] transition-colors"
          >
            <UserRoundCog className="w-3.5 h-3.5 text-[#967323]" /> Users
          </Link>
        </div>
      </div>

      {insights && <AttentionStrip a={insights.attention} />}

      {/* KPIs with trend */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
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

      {/* 30 day trend */}
      <section className={`${card} p-4 sm:p-5`}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-bold text-[#292929] flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#C29D3D]" /> Usage, last 30 days
          </h2>
          <div className="flex items-center gap-4 text-xs text-[#777777]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full" style={{ background: CHART_COLORS.gold }} /> AI questions{' '}
              <b className="text-[#292929] tabular-nums">{sum(aiSeries)}</b>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full" style={{ background: CHART_COLORS.blue }} /> Searches{' '}
              <b className="text-[#292929] tabular-nums">{sum(searchSeries)}</b>
            </span>
          </div>
        </div>
        {days.length > 0 ? (
          <AreaChart
            labels={days.map((d) => d.label)}
            series={[
              { name: 'AI questions', color: CHART_COLORS.gold, values: aiSeries },
              { name: 'Searches', color: CHART_COLORS.blue, values: searchSeries },
            ]}
          />
        ) : (
          <p className="text-xs text-[#777777] py-8 text-center">Connect Supabase to see usage trends.</p>
        )}
      </section>

      {/* Breakdown row */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className={`${card} p-4 sm:p-5 space-y-4`}>
          <h2 className="text-sm font-bold text-[#292929]">Books by status</h2>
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

        <div className={`${card} p-4 sm:p-5 space-y-4`}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#292929]">Books by discipline</h2>
            <Link href="/admin/categories" className="text-[11px] font-semibold text-[#967323] hover:underline">
              Manage
            </Link>
          </div>
          <BarList rows={(insights?.booksByCategory ?? []).map((c) => ({ label: c.name, value: c.count }))} />
        </div>

        <div className={`${card} p-4 sm:p-5 space-y-4`}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#292929]">Answer ratings</h2>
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
      </section>

      {/* Health */}
      <section className={`${card} p-4 sm:p-5`}>
        <h2 className="text-sm font-bold text-[#292929] mb-4 flex items-center gap-2">
          <Database className="w-4 h-4 text-[#C29D3D]" /> System health
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 items-start">
          <Gauge
            value={dbBytes}
            max={DB_LIMIT_BYTES}
            label="Database"
            sublabel={storage.database ? `${(dbBytes / 1048576).toFixed(0)} MB of 500 MB` : 'Storage stats unavailable'}
          />
          <Gauge
            value={libraryStats.totalUsers}
            max={maxBeta}
            label="Beta seats"
            sublabel={`${libraryStats.totalUsers} of ${maxBeta} used`}
            warnAt={0.75}
            dangerAt={1}
          />
          <div className="flex flex-col items-center text-center gap-2 pt-2">
            <span className="w-14 h-14 rounded-2xl bg-[#F7F0DE] flex items-center justify-center">
              <Sparkles className="w-6 h-6 text-[#967323]" />
            </span>
            <div>
              <p className="text-xs font-bold text-[#292929]">Search index</p>
              <div className="mt-1">
                <AdminStatusBadge
                  status={qd.reachable ? 'active' : 'failed'}
                  label={qd.reachable ? 'Online' : 'Unreachable'}
                />
              </div>
              <p className="text-[11px] text-[#777777] mt-1.5">
                {qd.pointsCount !== null ? `${qd.pointsCount.toLocaleString()} vectors` : 'No data'}
              </p>
            </div>
          </div>
          <div className="flex flex-col items-center text-center gap-2 pt-2">
            <span className="w-14 h-14 rounded-2xl bg-[#F7F0DE] flex items-center justify-center">
              <Cpu className="w-6 h-6 text-[#967323]" />
            </span>
            <div>
              <p className="text-xs font-bold text-[#292929]">AI model</p>
              <div className="mt-1">
                <AdminStatusBadge
                  status={aiUsage.providerConfigured ? 'active' : 'pending'}
                  label={aiUsage.providerConfigured ? 'Key set' : 'Key missing'}
                />
              </div>
              <p className="text-[11px] text-[#777777] mt-1.5 truncate max-w-[10rem]">{aiUsage.activeModel}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Recent activity */}
      <section className={`${card} p-4 sm:p-5 space-y-3`}>
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#292929] flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#C29D3D]" /> Recent activity
          </h2>
          <Link
            href="/admin/settings"
            className="text-xs font-semibold text-[#967323] hover:underline inline-flex items-center gap-0.5"
          >
            See all <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        {activity.length === 0 ? (
          <p className="text-xs text-[#777777]">Nothing recorded yet. Admin actions and reader activity show up here.</p>
        ) : (
          <div className="divide-y divide-[#E8E3D6] text-xs">
            {activity.map((ev) => (
              <div key={ev.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-[#292929] truncate">
                    <span className="text-[#967323]">{ev.action.replace(/_/g, ' ').toLowerCase()}</span> · {ev.actor}
                  </p>
                  <p className="text-[11px] text-[#777777] truncate">{ev.details}</p>
                </div>
                <span className="text-[10px] text-[#777777] whitespace-nowrap shrink-0">
                  {new Date(ev.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
