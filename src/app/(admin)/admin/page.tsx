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
  Activity,
  ArrowUpRight,
} from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { getAdminTelemetry, getUnifiedActivityFeed } from '@/lib/admin/telemetry';
import { AdminGreetingCard } from '@/components/admin/AdminGreetingCard';
import { StorageMonitor } from '@/components/admin/StorageMonitor';

export default async function AdminOverviewPage() {
  const ctx = await getAuthContext();
  const [telemetry, unifiedActivity] = await Promise.all([
    getAdminTelemetry(ctx.isConfigured),
    ctx.isConfigured ? getUnifiedActivityFeed(4) : Promise.resolve([]),
  ]);

  const adminName = ctx.profile?.full_name || 'Noorudheen';
  const { libraryStats, storage } = telemetry;

  const compactStats = [
    {
      label: 'Total Books',
      value: libraryStats.totalBooks.toLocaleString(),
      icon: BookOpen,
      href: '/admin/books',
    },
    {
      label: 'Total Pages',
      value: libraryStats.totalPages.toLocaleString(),
      icon: FileText,
      href: '/admin/statistics',
    },
    {
      label: 'Authors',
      value: libraryStats.totalAuthors.toLocaleString(),
      icon: UsersRound,
      href: '/admin/authors',
    },
    {
      label: 'Disciplines',
      value: libraryStats.totalCategories.toLocaleString(),
      icon: Layers,
      href: '/admin/categories',
    },
    {
      label: 'Published',
      value: libraryStats.publishedBooks.toLocaleString(),
      icon: BookCheck,
      href: '/admin/books?status=published',
    },
    {
      label: 'Draft Books',
      value: libraryStats.draftBooks.toLocaleString(),
      icon: FileEdit,
      href: '/admin/books?status=draft',
    },
    {
      label: 'Import Jobs',
      value: libraryStats.totalImportJobs.toLocaleString(),
      icon: UploadCloud,
      href: '/admin/import',
    },
    {
      label: 'Users',
      value: libraryStats.totalUsers.toLocaleString(),
      icon: UserRoundCog,
      href: '/admin/users',
    },
  ];

  return (
    <div className="space-y-5">
      {/* 1. Clean Greeting Card (No Pie Diagram) */}
      <AdminGreetingCard adminName={adminName} />

      {/* 2. Live PostgreSQL Disk Usage (Pie Diagram + Healthy Space + 4 Metric Divs + Table Data/Indexes + Full Details Link) */}
      <StorageMonitor
        stats={storage.database}
        rpcMissing={storage.databaseRpcMissing}
        heroOnly
      />

      {/* 3. Compact Library Statistics */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#292929]">Library Statistics</h2>
          <Link
            href="/admin/books"
            className="text-xs font-semibold text-[#967323] hover:underline"
          >
            Manage Books →
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {compactStats.map((stat) => {
            const Icon = stat.icon;
            return (
              <Link
                key={stat.label}
                href={stat.href}
                className="rounded-xl border border-[#E8E3D6] bg-white px-3.5 py-3 hover:border-[#C29D3D] transition-colors flex items-center gap-3 shadow-2xs"
              >
                <span className="w-8 h-8 rounded-lg bg-[#F7F0DE] flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4 text-[#967323]" strokeWidth={2} />
                </span>
                <div className="min-w-0">
                  <p className="text-base sm:text-lg font-bold text-[#292929] leading-tight">
                    {stat.value}
                  </p>
                  <p className="text-[11px] text-[#777777] truncate">{stat.label}</p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 4. Compact Recent Activity (Latest 4 Events + More Link) */}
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
