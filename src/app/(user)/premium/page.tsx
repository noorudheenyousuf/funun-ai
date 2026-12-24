import { requireAuthenticatedUser } from '@/lib/auth/guards';
import { ProPlans } from '@/components/billing/ProPlans';
import { getPlanTokens } from '@/lib/ai/planStore';

export const metadata = { title: 'Funoon AI Pro — Funun AI' };

export default async function PremiumPage() {
  await requireAuthenticatedUser();
  return <ProPlans tokens={await getPlanTokens()} />;
}
