import Link from 'next/link';
import {
  BookOpen,
  BookCheck,
  FileEdit,
  FileText,
  UsersRound,
  Layers,
  UploadCloud,
  UserRoundCog,
  Sparkles,
  Activity,
  ArrowUpRight,
  Bookmark,
  StickyNote,
  MessageSquare,
  Database,
} from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { getAdminTelemetry, getUnifiedActivityFeed } from '@/lib/admin/telemetry';
import { AdminGreetingCard } from '@/components/admin/AdminGreetingCard';
import { AdminStatCard, AdminStatusBadge } from '@/components/admin/AdminPrimitives';
import { AdminAIUsageChart } from '@/components/admin/AdminAIUsageChart';

function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return 'Not Available';
  if (bytes <= 0) return '0 B';
  const kb = 1024;
  const mb = kb * 1024;
  const gb = mb * 1024;
  if (bytes >= gb) return `${(bytes / gb).toFixed(2)} GB`;
  if (bytes >= mb) return `${(bytes / mb).toFixed(1)} MB`;
  return `${Math.round(bytes / kb)} KB`;
}

export default async function AdminOverviewPage() {
  const ctx = await getAuthContext();
  const [telemetry, unifiedActivity] = await Promise.all([
    getAdminTelemetry(ctx.isConfigured),
    ctx.isConfigured ? getUnifiedActivityFeed(4) : Promise.resolve([]),
  ]);

  const adminName = ctx.profile?.full_name || 'Noorudheen';
  const { libraryStats, storage, aiUsage } = telemetry;
  const dbStats = storage.database;
  const dbUsedBytes = dbStats?.total_db_bytes ?? null;

  // Sum database consumption by feature category across all users & library
  const tableBytes = (names: string[]) =>
    dbStats
      ? dbStats.tables
          .filter((t) => names.includes(t.table_name))
          .reduce((sum, t) => sum + (t.total_bytes || 0), 0)
      : null;

  const userFeatureStorage = [
    {
      label: 'Bookmarks',
      bytes: tableBytes(['bookmarks']),
      icon: Bookmark,
    },
    {
      label: 'Notes & Annotations',
      bytes: tableBytes(['personal_notes']),
      icon: StickyNote,
    },
    {
      label: 'AI Chats & History',
      bytes: tableBytes(['conversations', 'messages', 'search_history']),
      icon: MessageSquare,
    },
    {
      label: 'Books & Pages',
      bytes: tableBytes(['books', 'volumes', 'pages', 'book_sections', 'text_blocks']),
      icon: Database,
    },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Greeting Card with Local Time, Full Wrapping Name, and Clickable Pie DB Gauge */}
      <AdminGreetingCard adminName={adminName} usedBytes={dbUsedBytes} />

      {/* 2. Overall Database Storage Breakdown + Compact Qdrant Card */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#292929]">Database Storage Breakdown</h2>
          <Link
            href="/admin/statistics"
            className="text-xs font-semibold text-[#967323] hover:underline"
          >
            Full Details →
          </Link>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {userFeatureStorage.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.label}
                href="/admin/statistics"
                className="rounded-2xl border border-[#E8E3D6] bg-white p-3.5 hover:border-[#C29D3D] transition-colors space-y-1.5 shadow-2xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-[#777777] truncate">
                    {item.label}
                  </span>
                  <Icon className="w-3.5 h-3.5 text-[#967323] shrink-0" />
                </div>
                <p className="text-base font-bold text-[#292929]">
                  {formatBytes(item.bytes)}
                </p>
              </Link>
            );
          })}
        </div>

        {/* Compact Qdrant Vector DB Card */}
        <div className="rounded-2xl border border-[#E8E3D6] bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-[#F7F0DE] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-[#967323]" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#292929]">Qdrant Vector DB</p>
              <p className="text-[11px] text-[#777777] truncate">
                {storage.qdrant.pointsCount !== null
                  ? `${storage.qdrant.pointsCount.toLocaleString()} vectors (${storage.qdrant.vectorSize || 768}d) · ${storage.qdrant.collection}`
                  : `Collection: ${storage.qdrant.collection}`}
              </p>
            </div>
          </div>
          <AdminStatusBadge
            status={storage.qdrant.reachable ? 'active' : 'failed'}
            label={storage.qdrant.reachable ? storage.qdrant.status || 'Online' : 'Offline'}
          />
        </div>
      </section>

      {/* 3. Library Statistics */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#292929]">Library Statistics</h2>
          <Link
            href="/admin/books"
            className="text-xs font-semibold text-[#967323] hover:underline"
          >
            Manage Books →
          </Link>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <AdminStatCard
            label="Total Books"
            value={libraryStats.totalBooks.toLocaleString()}
            sublabel={`${libraryStats.publishedBooks} published · ${libraryStats.draftBooks} draft`}
            icon={BookOpen}
            href="/admin/books"
          />
          <AdminStatCard
            label="Total Pages"
            value={libraryStats.totalPages.toLocaleString()}
            sublabel="Indexed scholarly pages"
            icon={FileText}
            href="/admin/statistics"
          />
          <AdminStatCard
            label="Authors"
            value={libraryStats.totalAuthors.toLocaleString()}
            sublabel="Classical & modern scholars"
            icon={UsersRound}
            href="/admin/authors"
          />
          <AdminStatCard
            label="Disciplines"
            value={libraryStats.totalCategories.toLocaleString()}
            sublabel="Knowledge categories"
            icon={Layers}
            href="/admin/categories"
          />
          <AdminStatCard
            label="Published"
            value={libraryStats.publishedBooks.toLocaleString()}
            icon={BookCheck}
            href="/admin/books?status=published"
          />
          <AdminStatCard
            label="Draft Books"
            value={libraryStats.draftBooks.toLocaleString()}
            icon={FileEdit}
            href="/admin/books?status=draft"
          />
          <AdminStatCard
            label="Import Jobs"
            value={libraryStats.totalImportJobs.toLocaleString()}
            icon={UploadCloud}
            href="/admin/import"
          />
          <AdminStatCard
            label="Users"
            value={libraryStats.totalUsers.toLocaleString()}
            icon={UserRoundCog}
            href="/admin/users"
          />
        </div>
      </section>

      {/* 4. Compact / Expandable AI Activity (No Tokens "Not Available") */}
      <AdminAIUsageChart {...aiUsage} />

      {/* 5. Compact Recent Activity (Latest 4 Events + More Link) */}
      <section className="rounded-2xl border border-[#E8E3D6] bg-white p-4 sm:p-5 space-y-3 shadow-2xs">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#292929] flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#C29D3D]" />
            <span>Recent Activity</span>
          </h2>
          <Link
            href="/admin/settings"
            className="text-xs font-semibold text-[#967323] hover:underline inline-flex items-center gap-0.5"
          >
            <span>More</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {unifiedActivity.length === 0 ? (
          <p className="text-xs text-[#777777]">No recent activity recorded yet.</p>
        ) : (
          <div className="divide-y divide-[#E8E3D6] text-xs">
            {unifiedActivity.map((ev) => (
              <div key={ev.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-[#292929] truncate">
                    <span className="font-mono text-[#967323]">{ev.action}</span> · {ev.actor}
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
