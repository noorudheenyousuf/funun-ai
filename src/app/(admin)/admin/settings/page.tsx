import { Settings, ShieldCheck } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { AuditLogRecord } from '@/types/database';

export default async function AdminSettingsPage() {
  const ctx = await getAuthContext();
  let logs: AuditLogRecord[] = [];

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(30);
    logs = (data as AuditLogRecord[]) ?? [];
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-5">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <Settings className="w-6 h-6 text-primary" />
          <span>System Settings &amp; Audit Logs • إعدادات النظام وسجل التدقيق</span>
        </h1>
        <p className="text-xs text-muted-foreground mt-1">
          Security audit trail of administrative actions and role changes (<code className="font-mono">public.audit_logs</code>).
        </p>
      </div>

      <div className="rounded-2xl border border-border bg-surface p-6 space-y-4">
        <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-primary" />
          <span>Recent Security Audit Events</span>
        </h2>

        {logs.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No audit events recorded yet. Role grants, account activations, and book publications are logged automatically via database triggers.
          </p>
        ) : (
          <div className="divide-y divide-border text-xs">
            {logs.map((log) => (
              <div key={log.id} className="py-3 flex items-center justify-between gap-4">
                <div>
                  <span className="font-mono font-bold text-primary">{log.action}</span>{' '}
                  <span className="text-muted-foreground">on {log.target_table}</span>
                </div>
                <span className="text-muted-foreground">
                  {new Date(log.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
