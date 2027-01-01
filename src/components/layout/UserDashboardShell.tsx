'use client';

import React from 'react';
import { AppShell } from '@/components/layout/AppShell';

interface UserDashboardShellProps {
  children: React.ReactNode;
  userCode: string;
  fullName: string;
  email: string;
  avatarUrl?: string | null;
  isAdmin: boolean;
  isConfigured: boolean;
  isAuthenticated?: boolean;
  showNotebook?: boolean;
  badges?: Record<string, number>;
}

export function UserDashboardShell({
  children,
  userCode,
  fullName,
  email,
  avatarUrl,
  isAdmin,
  isConfigured,
  isAuthenticated = true,
  showNotebook,
  badges,
}: UserDashboardShellProps) {
  return (
    <AppShell
      variant="internal"
      isConfigured={isConfigured}
      showNotebook={showNotebook}
      badges={badges}
      user={{
        isAuthenticated,
        fullName,
        email,
        userCode,
        avatarUrl,
        isAdmin,
      }}
    >
      {children}
    </AppShell>
  );
}
