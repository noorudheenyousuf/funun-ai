import type { AuthenticatedContext } from '@/lib/auth/guards';

/** Accounts listed in PAYMENT_TESTER_EMAILS (comma separated). */
export function isPaymentTester(ctx: Pick<AuthenticatedContext, 'user'>): boolean {
  const email = ctx.user?.email.trim().toLowerCase();
  if (!email) return false;
  return (process.env.PAYMENT_TESTER_EMAILS || '')
    .split(',')
    .some((allowed) => allowed.trim().toLowerCase() === email);
}
