import React from 'react';
import { GisterStudio } from '@/components/gister/GisterStudio';

export const metadata = {
  title: 'Gister Studio — Funun AI',
  description: 'Deep Fiqh Research Workspace powered by 35-chunk retrieval and two-stage scholarly synthesis.',
};

export default function GisterPage() {
  return <GisterStudio />;
}
