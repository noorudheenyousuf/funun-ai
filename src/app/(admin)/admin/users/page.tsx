import { UserCog, CheckCircle2, ShieldAlert } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { adminToggleUserStatusAction } from '@/lib/auth/actions';
import type { ProfileRecord } from '@/types/database';

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const ctx = await getAuthContext();
  const params = await searchParams;
  let profiles: ProfileRecord[] = [];

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);
    profiles = (data as ProfileRecord[]) ?? [];
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-5">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <UserCog className="w-6 h-6 text-primary" />
          <span>User Management • إدارة المستخدمين والصلاحيات</span>
        </h1>
        <p className="text-xs text-muted-foreground mt-1">
          View internal Funun User IDs (<code className="font-mono">FN-XXXXX</code>), activate or deactivate scholar accounts, and audit role changes.
        </p>
      </div>

      {params.message === 'user_status_updated' && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>User account status updated and recorded in audit_logs.</span>
        </div>
      )}

      {params.error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4" />
          <span>{params.error}</span>
        </div>
      )}

      {profiles.length === 0 ? (
        <div className="rounded-2xl border border-border bg-surface p-10 text-center text-xs text-muted-foreground">
          No registered user profiles loaded yet. Connect Supabase in <code className="font-mono">.env.local</code> to manage users.
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-surface overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/60 border-b border-border text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">Funun ID</th>
                <th className="px-4 py-3 font-semibold">Full Name</th>
                <th className="px-4 py-3 font-semibold">Email</th>
                <th className="px-4 py-3 font-semibold">Provider</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {profiles.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-mono font-bold text-primary">{p.user_code}</td>
                  <td className="px-4 py-3 font-semibold text-foreground">{p.full_name}</td>
                  <td className="px-4 py-3 text-muted-foreground">{p.email}</td>
                  <td className="px-4 py-3 uppercase font-mono">{p.auth_provider}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2 py-0.5 rounded-full font-semibold text-[10px] ${
                        p.is_active
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                          : 'bg-red-500/15 text-red-700 dark:text-red-400'
                      }`}
                    >
                      {p.is_active ? 'ACTIVE' : 'DEACTIVATED'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {p.id !== ctx.user?.id && (
                      <form action={adminToggleUserStatusAction}>
                        <input type="hidden" name="target_user_id" value={p.id} />
                        <input type="hidden" name="next_active" value={p.is_active ? 'false' : 'true'} />
                        <button
                          type="submit"
                          className="px-3 py-1 rounded-lg border border-border hover:border-primary/50 text-xs font-semibold"
                        >
                          {p.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
