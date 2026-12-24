import React from 'react';
import { getAuthContext } from '@/lib/auth/guards';
import { getReaderAccess } from '@/lib/ai/access';
import { AccountSession } from '@/components/layout/AccountSession';
import { UserDashboardShell } from '@/components/layout/UserDashboardShell';
import { DeviceReset } from '@/components/layout/DeviceReset';
import { TabStateProvider } from '@/components/layout/TabStateProvider';

export default async function UserDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await getAuthContext();

  const aiOpen = Boolean(await getReaderAccess(ctx));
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
        {ctx.user && ctx.profile && (
          <AccountSession
            key={ctx.user.id}
            userId={ctx.user.id}
            createdAt={ctx.profile.created_at}
            welcomeSeen={ctx.profile.reading_preferences?.welcomeSeen === true}
            aiOpen={aiOpen}
            madhhab={ctx.profile.reading_preferences?.madhhab || ''}
          />
        )}
        {children}
      </UserDashboardShell>
    </TabStateProvider>
    </>
  );
}
