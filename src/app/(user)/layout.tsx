import React from 'react';
import { getAuthContext } from '@/lib/auth/guards';
import { UserDashboardShell } from '@/components/layout/UserDashboardShell';
import { DeviceReset } from '@/components/layout/DeviceReset';
import { TabStateProvider } from '@/components/layout/TabStateProvider';

export default async function UserDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await getAuthContext();

  const resetAt = ctx.profile?.reading_preferences?.resetAt;

  return (
    <>
    {ctx.user && resetAt ? <DeviceReset userId={ctx.user.id} resetAt={resetAt} /> : null}
    <TabStateProvider>
      <UserDashboardShell
        userCode={ctx.profile?.user_code || 'FN-10001'}
        fullName={ctx.profile?.full_name || 'Scholar'}
        email={ctx.profile?.email || ''}
        avatarUrl={ctx.profile?.avatar_url || null}
        isAdmin={ctx.isAdmin}
        isConfigured={ctx.isConfigured}
        isAuthenticated={Boolean(ctx.user)}
      >
        {children}
      </UserDashboardShell>
    </TabStateProvider>
    </>
  );
}
