import { UserRoundCog, CheckCircle2, ShieldAlert } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { adminToggleUserStatusAction } from '@/lib/auth/actions';
import { getPerUserStorageMap } from '@/lib/admin/telemetry';
import { AdminPageHeader } from '@/components/admin/AdminPrimitives';
import { AdminUsersClient, type AdminUserRow } from '@/components/admin/AdminUsersClient';
import type { ProfileRecord } from '@/types/database';

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const ctx = await getAuthContext();
  const params = await searchParams;
  let userRows: AdminUserRow[] = [];

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    const [{ data: profileData }, { data: rolesData }] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at', { ascending: false }).limit(200),
      supabase.from('user_roles').select('user_id, role'),
    ]);

    const roleMap = new Map<string, string[]>();
    for (const r of rolesData || []) {
      const list = roleMap.get(r.user_id) || [];
      list.push(r.role);
      roleMap.set(r.user_id, list);
    }

    const profiles = (profileData as ProfileRecord[]) ?? [];
    const recentCountByUser = new Map<string, number>();
    for (const p of profiles) {
      const recents = Array.isArray(p.reading_preferences?.recentBooks)
        ? p.reading_preferences.recentBooks.length
        : 0;
      recentCountByUser.set(p.id, recents);
    }

    const storageMap = await getPerUserStorageMap(
      profiles.map((p) => p.id),
      recentCountByUser
    );

    userRows = profiles.map((p) => ({
      ...p,
      roles: roleMap.get(p.id) || ['user'],
      storage: storageMap[p.id],
    }));
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="User Management"
        subtitle="Inspect per-user database storage usage across bookmarks, notes, annotations, and AI chats. Click any user card for full details."
        icon={UserRoundCog}
      />

      {params.message === 'user_status_updated' && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>User account status updated and recorded in audit_logs.</span>
        </div>
      )}

      {params.error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-700 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4" />
          <span>{params.error}</span>
        </div>
      )}

      <AdminUsersClient
        profiles={userRows}
        currentAdminId={ctx.user?.id}
        toggleUserStatusAction={adminToggleUserStatusAction}
      />
    </div>
  );
}
