import { redirect } from 'next/navigation';
import { requireAuthenticatedUser } from '@/lib/auth/guards';
import { getExtrasVisibility } from '@/lib/billing/visibility';
import { ProPlans } from '@/components/billing/ProPlans';
import { getPlanTokens, getQuestionTokens, getUserPlan } from '@/lib/ai/planStore';
import { canPay, isTestKey, paymentsReady } from '@/lib/billing/razorpay';

export const metadata = { title: 'Funoon AI Pro — Funoon AI' };

export default async function PremiumPage() {
  const ctx = await requireAuthenticatedUser();
  if (!(await getExtrasVisibility(ctx)).pro) redirect('/profile');
  const payable = canPay(ctx) && (await paymentsReady());
  const [tokens, question, current] = await Promise.all([getPlanTokens(), getQuestionTokens(), ctx.user ? getUserPlan(ctx.user.id) : null]);
  return <ProPlans tokens={tokens} question={question} payable={payable} testMode={payable && isTestKey()} current={current} />;
}
