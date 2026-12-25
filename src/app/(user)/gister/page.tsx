import React from 'react';
import { redirect } from 'next/navigation';
import { getExtrasVisibility } from '@/lib/billing/visibility';
import { getAuthContext } from '@/lib/auth/guards';
import { GisterStudio } from '@/components/gister/GisterStudio';
import { NotebookComingSoon } from '@/components/gister/NotebookComingSoon';
import { canUseNotebook, isNotebookTester } from '@/lib/notebooks/access';

export const metadata = {
  title: 'FUNOON NOTEBOOK — Funoon AI',
  description: 'Add books, files, links and recordings, then ask and study from them.',
};

export default async function GisterPage() {
  const ctx = await getAuthContext();
  if (!(await getExtrasVisibility(ctx)).notebook) redirect('/profile');
  if (!(await canUseNotebook(ctx))) return <NotebookComingSoon />;
  return <GisterStudio isAdmin={ctx.isAdmin} allSources={isNotebookTester(ctx)} />;
}
