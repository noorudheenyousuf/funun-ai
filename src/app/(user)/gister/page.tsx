import React from 'react';
import { getAuthContext } from '@/lib/auth/guards';
import { GisterStudio } from '@/components/gister/GisterStudio';
import { NotebookComingSoon } from '@/components/gister/NotebookComingSoon';
import { canUseNotebook } from '@/lib/notebooks/access';

export const metadata = {
  title: 'FUNOON NOTEBOOK — Funun AI',
  description: 'Add books, files, links and recordings, then ask and study from them.',
};

export default async function GisterPage() {
  const ctx = await getAuthContext();
  if (!canUseNotebook(ctx)) return <NotebookComingSoon />;
  return <GisterStudio />;
}
