// The paid plans and their token balance. Safe to import anywhere (no secrets, no server code).
// A question costs a fixed number of tokens, so a reader can tell in advance what is left.

export type PlanId = 'p99' | 'p500';

export interface Plan {
  id: PlanId;
  rupees: number;
  /** Default monthly balance; the admin can change it */
  tokens: number;
}

export const PLANS: Plan[] = [
  { id: 'p99', rupees: 99, tokens: 2_000_000 },
  { id: 'p500', rupees: 500, tokens: 11_000_000 },
];

/**
 * Taken from the balance for one question. A deep answer runs on a far dearer model. Set so that a plan used up
 * entirely on the largest fiqh questions still leaves a little profit after GST and the payment fee: raise them
 * whenever a question gets bigger or a model dearer.
 */
export const STANDARD_TOKENS = 85_000;
export const DEEP_TOKENS = 320_000;

/** A balance lasts this long, then starts full again. Unused tokens are not carried over. */
export const PERIOD_DAYS = 30;

export type PlanTokens = Record<PlanId, number>;

export function isPlanId(value: unknown): value is PlanId {
  return PLANS.some((p) => p.id === value);
}

/** The monthly balances: the admin's numbers where they are sensible, else the defaults. */
export function planTokens(saved: unknown): PlanTokens {
  const given = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
  return Object.fromEntries(
    PLANS.map((p) => {
      const n = Number(given[p.id]);
      return [p.id, Number.isInteger(n) && n >= STANDARD_TOKENS && n <= 1_000_000_000 ? n : p.tokens];
    })
  ) as PlanTokens;
}

/** About how many questions a balance pays for, rounded down to a round number. */
export function approxQuestions(tokens: number, deep = false): number {
  const n = Math.floor(tokens / (deep ? DEEP_TOKENS : STANDARD_TOKENS));
  return n >= 20 ? Math.floor(n / 5) * 5 : n;
}

/** Tokens used in the current period: nothing once the saved period is over. */
export function usedThisPeriod(periodStart: string, used: number, now: number = Date.now()): number {
  return now - Date.parse(periodStart) >= PERIOD_DAYS * 86_400_000 ? 0 : used;
}

/** A bought plan ends after one period. A plan the admin gave stays until the admin removes it. */
export function planExpired(source: string, periodStart: string, now: number = Date.now()): boolean {
  return source === 'payment' && now - Date.parse(periodStart) >= PERIOD_DAYS * 86_400_000;
}

/** A plan can be bought with none running, when the balance is used up, or to move to a dearer one. */
export function canBuyPlan(wanted: PlanId, current: { plan: PlanId; left: number } | null): boolean {
  if (!current || current.left < STANDARD_TOKENS) return true;
  const rupees = (id: PlanId) => PLANS.find((p) => p.id === id)!.rupees;
  return rupees(wanted) > rupees(current.plan);
}

export const formatTokens = (n: number) => n.toLocaleString('en-IN');
