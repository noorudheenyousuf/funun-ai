'use client';

import React from 'react';
import { AppShell } from '@/components/layout/AppShell';

interface UserDashboardShellProps {
  children: React.ReactNode;
  userCode: string;
  fullName: string;
  email: string;
  isAdmin: boolean;
  isConfigured: boolean;
  isAuthenticated?: boolean;
}

export function UserDashboardShell({
  children,
  userCode,
  fullName,
  email,
  isAdmin,
  isConfigured,
  isAuthenticated = true,
}: UserDashboardShellProps) {
  return (
    <AppShell
      variant="internal"
      isConfigured={isConfigured}
      user={{
        isAuthenticated,
        fullName,
        email,
        userCode,
        isAdmin,
      }}
    >
      {children}
    </AppShell>
  );
}
