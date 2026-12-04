import { Database } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { StorageMonitor, type DatabaseStorageStats } from '@/components/admin/StorageMonitor';

export default async function AdminStatisticsPage() {
  const ctx = await getAuthContext();
  let storageStats: DatabaseStorageStats | null = null;
  let rpcMissing = false;

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.rpc('get_database_storage_stats');
    if (error) {
      rpcMissing = true;
    } else if (data) {
      storageStats = data as DatabaseStorageStats;
    }
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-5">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <Database className="w-6 h-6 text-primary" />
          <span>Database &amp; Storage Statistics • إحصاءات المساحة وقاعدة البيانات</span>
        </h1>
        <p className="text-xs text-muted-foreground mt-1">
          Live PostgreSQL disk consumption, remaining Free/Pro capacity estimator, and Data vs. Index breakdown across all public tables.
        </p>
      </div>

      <StorageMonitor stats={storageStats} rpcMissing={rpcMissing} />
    </div>
  );
}
