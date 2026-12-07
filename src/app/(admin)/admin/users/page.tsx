import Link from 'next/link';
import { UserRoundCog, CheckCircle2, ShieldAlert } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { adminToggleUserStatusAction } from '@/lib/auth/actions';
import { AdminPageHeader } from '@/components/admin/AdminPrimitives';
import { AdminUsersClient, type AdminUserRow } from '@/components/admin/AdminUsersClient';
import {
  PaymentApprovalsPanel,
  type AdminPaymentOrderRow,
} from '@/components/admin/PaymentApprovalsPanel';
import type { ProfileRecord } from '@/types/database';

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string; tab?: string }>;
}) {
  const ctx = await getAuthContext();
  const params = await searchParams;
  const activeTab =
    params.tab === 'status' || params.tab === 'roles' ? params.tab : 'all';

  let userRows: AdminUserRow[] = [];
  let paymentOrders: AdminPaymentOrderRow[] = [];

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    const [{ data: profileData }, { data: rolesData }, { data: orderData }] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at', { ascending: false }).limit(200),
      supabase.from('user_roles').select('user_id, role'),
      supabase
        .from('payment_orders')
        .select('id, user_id, plan_id, amount_inr, duration_days, upi_utr, status, created_at')
        .order('created_at', { ascending: false })
        .limit(30),
    ]);

    const roleMap = new Map<string, string[]>();
    for (const r of rolesData || []) {
      const list = roleMap.get(r.user_id) || [];
      list.push(r.role);
      roleMap.set(r.user_id, list);
    }

    const profiles = (profileData as ProfileRecord[]) ?? [];
    userRows = profiles.map((p) => ({
      ...p,
      roles: roleMap.get(p.id) || ['user'],
    }));

    const profileMap = new Map(profiles.map((p) => [p.id, p]));
    if (Array.isArray(orderData)) {
      paymentOrders = orderData.map((o) => {
        const prof = profileMap.get(o.user_id as string);
        return {
          id: o.id as string,
          user_id: o.user_id as string,
          user_code: prof?.user_code || 'FN-USER',
          full_name: prof?.full_name || 'Scholar',
          email: prof?.email || '',
          plan_id: o.plan_id as string,
          amount_inr: Number(o.amount_inr) || 499,
          duration_days: Number(o.duration_days) || 90,
          upi_utr: o.upi_utr as string,
          status: o.status as 'pending' | 'approved' | 'rejected',
          created_at: o.created_at as string,
        };
      });
    }
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={
          activeTab === 'status'
            ? 'Account Status'
            : activeTab === 'roles'
              ? 'Roles & Permissions'
              : 'User Management'
        }
        subtitle="Search Funun User IDs (FN-XXXXX), manage account activation, review role assignments, and approve premium orders."
        icon={UserRoundCog}
        actions={
          <div className="inline-flex rounded-xl border border-[#E8E3D6] dark:border-border bg-white dark:bg-surface p-1 gap-1">
            <Link
              href="/admin/users"
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'all'
                  ? 'bg-[#C29D3D] text-white'
                  : 'text-[#777777] hover:text-[#292929]'
              }`}
            >
              All Users
            </Link>
            <Link
              href="/admin/users?tab=status"
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'status'
                  ? 'bg-[#C29D3D] text-white'
                  : 'text-[#777777] hover:text-[#292929]'
              }`}
            >
              Account Status
            </Link>
            <Link
              href="/admin/users?tab=roles"
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'roles'
                  ? 'bg-[#C29D3D] text-white'
                  : 'text-[#777777] hover:text-[#292929]'
              }`}
            >
              Roles &amp; Permissions
            </Link>
          </div>
        }
      />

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

      {activeTab === 'roles' && (
        <div className="rounded-2xl border border-[#E8E3D6] dark:border-border bg-white dark:bg-surface p-5 space-y-2 text-xs">
          <h2 className="text-sm font-bold text-[#292929] dark:text-foreground">
            Server-Enforced Role-Based Access Control
          </h2>
          <p className="text-[#777777] leading-relaxed">
            Administrator privileges are enforced on the server via <code className="font-mono">public.is_admin()</code> and Supabase Row-Level Security. Role mutations are audited in <code className="font-mono">public.audit_logs</code>.
          </p>
        </div>
      )}

      <PaymentApprovalsPanel initialOrders={paymentOrders} />

      <AdminUsersClient
        profiles={userRows}
        currentAdminId={ctx.user?.id}
        toggleUserStatusAction={adminToggleUserStatusAction}
      />
    </div>
  );
}
