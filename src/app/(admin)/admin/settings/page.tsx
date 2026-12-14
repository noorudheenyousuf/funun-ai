import { ShieldCheck } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { getUnifiedActivityFeed } from '@/lib/admin/telemetry';
import { AdminPageHeader } from '@/components/admin/AdminPrimitives';
import { AdminAuditLogsClient } from '@/components/admin/AdminAuditLogsClient';

export default async function AdminSettingsPage() {
  const ctx = await getAuthContext();
  const events = ctx.isConfigured ? await getUnifiedActivityFeed(100) : [];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Activity & Audit Logs"
        subtitle="Chronological log of both administrator actions and user activities (bookmarks, notes, AI chats, and imports) with exact date, time, and actor."
        icon={ShieldCheck}
      />

      <AdminAuditLogsClient events={events} />
    </div>
  );
}
