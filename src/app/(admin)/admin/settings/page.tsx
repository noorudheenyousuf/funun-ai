import { ShieldCheck } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { getActivityPage } from '@/lib/admin/activity';
import { AdminPageHeader } from '@/components/admin/AdminPrimitives';
import { AdminAuditLogsClient } from '@/components/admin/AdminAuditLogsClient';

export const dynamic = 'force-dynamic';

export default async function AdminSettingsPage() {
  const ctx = await getAuthContext();
  const first = ctx.isConfigured ? await getActivityPage({ limit: 40 }) : { events: [], nextBefore: null };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Activity log"
        subtitle="Every change an administrator makes, and what readers do. Newest first; load more to go back in time."
        icon={ShieldCheck}
      />

      <AdminAuditLogsClient initial={first} />
    </div>
  );
}
