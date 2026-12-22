import { getAuthContext } from '@/lib/auth/guards';
import { getActivityPage } from '@/lib/admin/activity';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { AdminAuditLogsClient, type ActivityPerson } from '@/components/admin/AdminAuditLogsClient';

export const dynamic = 'force-dynamic';

async function getPeople(): Promise<ActivityPerson[]> {
  const client = createServiceRoleClient() ?? (await createServerSupabaseClient());
  const { data } = await client.from('profiles').select('id, full_name, user_code').order('full_name').limit(500);
  return (data || []).map((p) => ({ id: p.id, name: p.full_name || 'Reader', code: p.user_code || '' }));
}

export default async function AdminSettingsPage() {
  const ctx = await getAuthContext();
  const [first, people] = ctx.isConfigured
    ? await Promise.all([getActivityPage({ limit: 40 }), getPeople()])
    : [{ events: [], nextBefore: null }, []];

  return <AdminAuditLogsClient initial={first} people={people} />;
}
