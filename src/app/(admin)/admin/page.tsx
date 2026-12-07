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
  HardDrive,
  Sparkles,
  BookPlus,
  Activity,
  ArrowUpRight,
  ShieldCheck,
} from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { getAdminTelemetry } from '@/lib/admin/telemetry';
import { StorageMonitor } from '@/components/admin/StorageMonitor';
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

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
}

export default async function AdminOverviewPage() {
  const ctx = await getAuthContext();
  const telemetry = await getAdminTelemetry(ctx.isConfigured);

  const adminName = ctx.profile?.full_name || 'Admin';
  const greeting = getTimeGreeting();
  const todayFormatted = new Date().toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const { libraryStats, storage, aiUsage, recentActivity } = telemetry;

  return (
    <div className="space-y-6">
      {/* 1. VERY TOP: Admin Overview & Name (Gold Greeting Hero Banner) */}
      <section className="rounded-3xl bg-gradient-to-r from-[#C29D3D] via-[#CFA949] to-[#D6B45F] text-[#292929] p-5 sm:p-6 shadow-xs border border-[#967323]/20">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-widest text-[#292929]/75">
              FUNUN AI · ADMIN OVERVIEW · {todayFormatted}
            </p>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white drop-shadow-2xs truncate">
              {greeting}, {adminName}
            </h1>
            <p className="text-xs text-white/90 font-medium">
              Your library at a glance
            </p>
          </div>

          <div className="w-12 h-12 rounded-full bg-white/85 border border-white flex items-center justify-center shrink-0 shadow-xs">
            <ShieldCheck className="w-6 h-6 text-[#967323]" strokeWidth={2} />
          </div>
        </div>

        <div className="mt-4 pt-3.5 border-t border-white/25 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/admin/books/new"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#292929] text-[#FCFBF7] text-xs font-semibold hover:bg-[#171717] transition-colors"
            >
              <BookPlus className="w-3.5 h-3.5 text-[#D6B45F]" />
              <span>Add Book</span>
            </Link>
            <Link
              href="/admin/import"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white/90 text-[#292929] text-xs font-semibold hover:bg-white transition-colors"
            >
              <UploadCloud className="w-3.5 h-3.5 text-[#967323]" />
              <span>Import Books</span>
            </Link>
          </div>
          <span className="text-[11px] font-semibold text-white/95">
            {ctx.isConfigured && storage.qdrant.reachable
              ? '● Database & Qdrant Online'
              : '● Check Service Status'}
          </span>
        </div>
      </section>

      {/* 2. DIRECTLY BELOW: Round Storage Gauge + Separated Service Storage */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#292929]">Storage Overview</h2>
          <Link
            href="/admin/statistics"
            className="text-xs font-semibold text-[#967323] hover:underline"
          >
            Storage &amp; Services →
          </Link>
        </div>

        {/* Circular Radial Storage Gauge + Free/Pro Capacity & Est. Books/Pages Fit */}
        <StorageMonitor
          stats={storage.database}
          rpcMissing={storage.databaseRpcMissing}
          compact
        />

        {/* Separated Service Storage Cards: File Storage vs Qdrant Vector DB */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div className="rounded-2xl border border-[#E8E3D6] bg-white p-4 sm:p-5 space-y-2.5 shadow-2xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-[#F7F0DE] flex items-center justify-center">
                  <HardDrive className="w-3.5 h-3.5 text-[#967323]" />
                </span>
                <h3 className="text-xs font-bold text-[#292929]">
                  Supabase File Storage
                </h3>
              </div>
              <AdminStatusBadge
                status={storage.fileStorage.checked ? 'active' : 'pending'}
                label={storage.fileStorage.checked ? `${storage.fileStorage.bucketCount} Buckets` : 'Limited'}
              />
            </div>
            <div className="flex items-center justify-between text-xs pt-1">
              <span className="text-[#777777]">
                Used: <strong className="text-[#292929]">{formatBytes(storage.fileStorage.totalBytes)}</strong>
              </span>
              <span className="text-[#777777]">Quota: <strong>Not Available</strong></span>
            </div>
            <p className="text-[11px] text-[#777777]">{storage.fileStorage.note}</p>
          </div>

          <div className="rounded-2xl border border-[#E8E3D6] bg-white p-4 sm:p-5 space-y-2.5 shadow-2xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-[#F7F0DE] flex items-center justify-center">
                  <Sparkles className="w-3.5 h-3.5 text-[#967323]" />
                </span>
                <h3 className="text-xs font-bold text-[#292929]">
                  Qdrant Vector Database
                </h3>
              </div>
              <AdminStatusBadge
                status={storage.qdrant.reachable ? 'active' : 'failed'}
                label={storage.qdrant.reachable ? storage.qdrant.status || 'Online' : 'Unavailable'}
              />
            </div>
            <div className="flex items-center justify-between text-xs pt-1">
              <span className="text-[#777777]">
                Vectors:{' '}
                <strong className="text-[#292929]">
                  {storage.qdrant.pointsCount !== null
                    ? storage.qdrant.pointsCount.toLocaleString()
                    : 'Not Available'}
                </strong>
              </span>
              <span className="text-[#777777]">Disk Quota: <strong>Not Available</strong></span>
            </div>
            <p className="text-[11px] text-[#777777]">
              Collection: <code className="font-mono font-semibold">{storage.qdrant.collection}</code>
              {storage.qdrant.vectorSize ? ` (${storage.qdrant.vectorSize}d)` : ''}
            </p>
          </div>
        </div>
      </section>

      {/* 3. Library Statistics (2x2 Mobile, 4-Column Desktop) */}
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
            href="/admin/import?tab=history"
          />
          <AdminStatCard
            label="Users"
            value={libraryStats.totalUsers.toLocaleString()}
            icon={UserRoundCog}
            href="/admin/users"
          />
        </div>
      </section>

      {/* 4. AI Usage Today & 7-Day Horizontal AI Activity */}
      <AdminAIUsageChart {...aiUsage} />

      {/* 5. Recent Activity */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#292929] flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#C29D3D]" />
            <span>Recent Activity</span>
          </h2>
          <Link
            href="/admin/settings?tab=audit"
            className="text-xs font-semibold text-[#967323] hover:underline"
          >
            View Audit Logs →
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-[#E8E3D6] bg-white p-5 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#777777]">
                Recent Books
              </h3>
              <Link
                href="/admin/books"
                className="text-[11px] font-semibold text-[#967323] hover:underline inline-flex items-center gap-0.5"
              >
                <span>View All</span>
                <ArrowUpRight className="w-3 h-3" />
              </Link>
            </div>
            {recentActivity.recentBooks.length === 0 ? (
              <p className="text-xs text-[#777777]">No books added yet.</p>
            ) : (
              <div className="divide-y divide-[#E8E3D6] text-xs">
                {recentActivity.recentBooks.map((b) => (
                  <div key={b.id} className="py-2.5 flex items-center justify-between gap-2">
                    <Link
                      href={`/library/books/${b.slug}`}
                      dir="rtl"
                      className="font-arabic font-semibold text-[#292929] hover:text-[#C29D3D] truncate"
                    >
                      {b.title_ar}
                    </Link>
                    <AdminStatusBadge status={b.publication_status} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[#E8E3D6] bg-white p-5 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#777777]">
                Recent Imports
              </h3>
              <Link
                href="/admin/import?tab=history"
                className="text-[11px] font-semibold text-[#967323] hover:underline inline-flex items-center gap-0.5"
              >
                <span>View All</span>
                <ArrowUpRight className="w-3 h-3" />
              </Link>
            </div>
            {recentActivity.recentImports.length === 0 ? (
              <p className="text-xs text-[#777777]">No import jobs recorded yet.</p>
            ) : (
              <div className="divide-y divide-[#E8E3D6] text-xs">
                {recentActivity.recentImports.map((job) => (
                  <div key={job.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#292929] truncate">{job.source_name}</p>
                      <p className="text-[10px] text-[#777777]">
                        {job.processed_items}/{job.total_items}
                        {job.failed_items > 0 ? ` · ${job.failed_items} failed` : ''}
                      </p>
                    </div>
                    <AdminStatusBadge status={job.status} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[#E8E3D6] bg-white p-5 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#777777]">
                Admin Actions
              </h3>
              <Link
                href="/admin/settings?tab=audit"
                className="text-[11px] font-semibold text-[#967323] hover:underline inline-flex items-center gap-0.5"
              >
                <span>View All</span>
                <ArrowUpRight className="w-3 h-3" />
              </Link>
            </div>
            {recentActivity.recentAudits.length === 0 ? (
              <p className="text-xs text-[#777777]">No audit events recorded yet.</p>
            ) : (
              <div className="divide-y divide-[#E8E3D6] text-xs">
                {recentActivity.recentAudits.map((log) => (
                  <div key={log.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0 truncate">
                      <span className="font-mono font-bold text-[#967323]">{log.action}</span>{' '}
                      <span className="text-[#777777]">({log.target_table})</span>
                    </div>
                    <span className="text-[10px] text-[#777777] shrink-0">
                      {new Date(log.created_at).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
