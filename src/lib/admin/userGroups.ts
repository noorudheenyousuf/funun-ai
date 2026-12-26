// The four kinds of reader on the Users page. Safe to import anywhere.

export const USER_GROUPS = [
  { id: 'free', label: 'Free', hint: 'No AI' },
  { id: 'beta', label: 'Beta', hint: 'Free AI' },
  { id: 'p99', label: '₹99', hint: 'Plan' },
  { id: 'p500', label: '₹500', hint: 'Plan' },
] as const;

export type UserGroup = (typeof USER_GROUPS)[number]['id'];

/** Admins belong to no group. */
export function groupOf(user: { roles: string[]; plan: { id: string } | null; isBeta: boolean }): UserGroup | null {
  if (user.roles.some((r) => r.toUpperCase() === 'ADMIN')) return null;
  if (user.plan?.id === 'p99' || user.plan?.id === 'p500') return user.plan.id;
  return user.isBeta ? 'beta' : 'free';
}
