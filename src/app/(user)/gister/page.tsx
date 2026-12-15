import React from 'react';
import { redirect } from 'next/navigation';
import { getAuthContext } from '@/lib/auth/guards';
import { GisterStudio } from '@/components/gister/GisterStudio';

export const metadata = {
  title: 'Funun AI LLM — Funun AI',
  description: 'Notebook Workspace powered by 35-chunk retrieval and scholarly synthesis.',
};

export default async function GisterPage() {
  const ctx = await getAuthContext();
  if (!ctx.isAdmin) {
    redirect('/');
  }
  return <GisterStudio />;
}
