import React from 'react';
import { requireAdminUser } from '@/lib/auth/guards';
import { getAdminNavBadges } from '@/lib/admin/insights';
import { AdminDashboardShell } from '@/components/layout/AdminDashboardShell';

export default async function AdminGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await requireAdminUser();
  const badges = ctx.isConfigured ? await getAdminNavBadges() : {};

  return (
    <AdminDashboardShell
      userCode={ctx.profile?.user_code || 'FN-10001'}
      fullName={ctx.profile?.full_name || 'Administrator'}
      email={ctx.profile?.email || 'Configure .env.local for live session'}
      isSupabaseConnected={ctx.isConfigured}
      badges={badges}
    >
      {children}
    </AdminDashboardShell>
  );
}
