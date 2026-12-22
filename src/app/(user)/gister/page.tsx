import React from 'react';
import { redirect } from 'next/navigation';
import { getAuthContext } from '@/lib/auth/guards';
import { GisterStudio } from '@/components/gister/GisterStudio';

export const metadata = {
  title: 'FUNOON NOTEBOOK — Funun AI',
  description: 'Add books, files, links and recordings, then ask and study from them.',
};

export default async function GisterPage() {
  const ctx = await getAuthContext();
  if (!ctx.isAdmin) {
    redirect('/');
  }
  return <GisterStudio />;
}
