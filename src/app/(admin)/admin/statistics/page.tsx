import { Database, HardDrive, Sparkles, Cpu, Server } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { getAdminTelemetry } from '@/lib/admin/telemetry';
import { StorageMonitor } from '@/components/admin/StorageMonitor';
import { AdminPageHeader, AdminStatusBadge } from '@/components/admin/AdminPrimitives';

export default async function AdminStatisticsPage() {
  const ctx = await getAuthContext();
  const telemetry = await getAdminTelemetry(ctx.isConfigured);
  const { storage, aiUsage } = telemetry;

  const services = [
    {
      name: 'Supabase Database',
      icon: Database,
      status: ctx.isConfigured && !storage.databaseRpcMissing ? 'active' : 'pending',
      badge: ctx.isConfigured ? 'Connected' : 'Not Configured',
      detail: storage.database
        ? `${(storage.database.total_db_bytes / (1024 * 1024)).toFixed(1)} MB used • ${storage.database.pages_count.toLocaleString()} pages`
        : 'Run 0006_storage_stats.sql for telemetry',
    },
    {
      name: 'Supabase Storage',
      icon: HardDrive,
      status: storage.fileStorage.checked ? 'active' : 'pending',
      badge: storage.fileStorage.checked ? `${storage.fileStorage.bucketCount} Buckets` : 'Unavailable',
      detail: storage.fileStorage.note,
    },
    {
      name: 'Qdrant Vector DB',
      icon: Sparkles,
      status: storage.qdrant.reachable ? 'active' : 'failed',
      badge: storage.qdrant.reachable ? storage.qdrant.status || 'Online' : 'Unreachable',
      detail:
        storage.qdrant.pointsCount !== null
          ? `${storage.qdrant.pointsCount.toLocaleString()} vectors (${storage.qdrant.vectorSize || '?'}d) in ${storage.qdrant.collection}`
          : `Collection: ${storage.qdrant.collection}`,
    },
    {
      name: 'AI Provider (Gemini)',
      icon: Cpu,
      status: aiUsage.providerConfigured ? 'active' : 'pending',
      badge: aiUsage.providerConfigured ? 'Key Configured' : 'Key Missing',
      detail: `Active model: ${aiUsage.activeModel}`,
    },
    {
      name: 'Application Backend',
      icon: Server,
      status: 'active',
      badge: 'Healthy',
      detail: 'Next.js App Router + Server Actions + RLS guards active',
    },
  ];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Storage & Service Status"
        subtitle="Live PostgreSQL disk telemetry, separated Supabase Storage & Qdrant Vector metrics, and backend service health."
        icon={Database}
      />

      {/* 5-Service Health Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {services.map((svc) => {
          const Icon = svc.icon;
          return (
            <div
              key={svc.name}
              className="rounded-2xl border border-[#E8E3D6] dark:border-border bg-white dark:bg-surface p-4 space-y-2 shadow-2xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-bold text-[#292929] dark:text-foreground">
                  <Icon className="w-4 h-4 text-[#C29D3D]" />
                  <span>{svc.name}</span>
                </span>
                <AdminStatusBadge status={svc.status} label={svc.badge} />
              </div>
              <p className="text-xs text-[#777777] dark:text-muted-foreground leading-relaxed">
                {svc.detail}
              </p>
            </div>
          );
        })}
      </div>

      {/* Detailed PostgreSQL StorageMonitor */}
      <StorageMonitor stats={storage.database} rpcMissing={storage.databaseRpcMissing} />
    </div>
  );
}
