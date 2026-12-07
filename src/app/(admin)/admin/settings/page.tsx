import Link from 'next/link';
import { Settings, ShieldCheck, Lock } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { AdminPageHeader, AdminStatusBadge } from '@/components/admin/AdminPrimitives';
import { AdminAuditLogsClient } from '@/components/admin/AdminAuditLogsClient';
import type { AuditLogRecord } from '@/types/database';

export default async function AdminSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const ctx = await getAuthContext();
  const params = await searchParams;
  const activeTab = params.tab === 'audit' ? 'audit' : 'settings';
  let logs: AuditLogRecord[] = [];

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);
    logs = (data as AuditLogRecord[]) ?? [];
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={activeTab === 'audit' ? 'Security & Audit Logs' : 'System Settings'}
        subtitle="Platform security configuration, Row-Level Security posture, and administrative audit trail (public.audit_logs)."
        icon={activeTab === 'audit' ? ShieldCheck : Settings}
        actions={
          <div className="inline-flex rounded-xl border border-[#E8E3D6] dark:border-border bg-white dark:bg-surface p-1 gap-1">
            <Link
              href="/admin/settings"
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'settings'
                  ? 'bg-[#C29D3D] text-white'
                  : 'text-[#777777] hover:text-[#292929]'
              }`}
            >
              System Settings
            </Link>
            <Link
              href="/admin/settings?tab=audit"
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'audit'
                  ? 'bg-[#C29D3D] text-white'
                  : 'text-[#777777] hover:text-[#292929]'
              }`}
            >
              Security &amp; Audit Logs ({logs.length})
            </Link>
          </div>
        }
      />

      {activeTab === 'settings' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-[#E8E3D6] dark:border-border bg-white dark:bg-surface p-5 space-y-2.5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-[#292929] dark:text-foreground flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#C29D3D]" />
                <span>Authorization &amp; RLS Guards</span>
              </span>
              <AdminStatusBadge status="active" label="Enforced" />
            </div>
            <p className="text-xs text-[#777777] leading-relaxed">
              All administrative routes require <code className="font-mono">requireAdminUser()</code> on the server and <code className="font-mono">public.is_admin()</code> in PostgreSQL RLS policies.
            </p>
          </div>

          <div className="rounded-2xl border border-[#E8E3D6] dark:border-border bg-white dark:bg-surface p-5 space-y-2.5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-[#292929] dark:text-foreground flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#C29D3D]" />
                <span>Audit Trail Recording</span>
              </span>
              <AdminStatusBadge status="active" label="Active" />
            </div>
            <p className="text-xs text-[#777777] leading-relaxed">
              Administrative mutations (book publishing, user status toggles, and role changes) are automatically recorded in <code className="font-mono">public.audit_logs</code>.
            </p>
          </div>
        </div>
      )}

      <AdminAuditLogsClient logs={logs} />
    </div>
  );
}
