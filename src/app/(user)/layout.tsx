import React from 'react';
import { getAuthContext } from '@/lib/auth/guards';
import { UserDashboardShell } from '@/components/layout/UserDashboardShell';

export default async function UserDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await getAuthContext();

  return (
    <UserDashboardShell
      userCode={ctx.profile?.user_code || 'FN-10001'}
      fullName={ctx.profile?.full_name || 'Authenticated Scholar'}
      email={ctx.profile?.email || 'Configure .env.local for live session'}
      isAdmin={ctx.isAdmin}
      isConfigured={ctx.isConfigured}
    >
      {children}
    </UserDashboardShell>
  );
}
