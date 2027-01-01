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
  { id: 'p500', rupees: 500, tokens: 10_600_000 },
];

/**
 * Taken from the balance for one question. A deep answer runs on a far dearer model. Set so that a plan used up
 * entirely on the largest fiqh questions still leaves a little profit after GST and the payment fee: raise them
 * whenever a question gets bigger or a model dearer.
 */
export const STANDARD_TOKENS = 80_000;
export const DEEP_TOKENS = 400_000;

/** What one question takes. The two numbers above are the defaults; the admin can change them. */
export interface QuestionTokens {
  standard: number;
  deep: number;
}

export const QUESTION_TOKENS: QuestionTokens = { standard: STANDARD_TOKENS, deep: DEEP_TOKENS };

export const isQuestionTokens = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 10_000 && (n as number) <= 2_000_000;

export function questionTokens(saved: unknown): QuestionTokens {
  const given = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
  return {
    standard: isQuestionTokens(given.standard) ? given.standard : STANDARD_TOKENS,
    deep: isQuestionTokens(given.deep) ? given.deep : DEEP_TOKENS,
  };
}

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
export function approxQuestions(tokens: number, deep = false, cost: QuestionTokens = QUESTION_TOKENS): number {
  const n = Math.floor(tokens / (deep ? cost.deep : cost.standard));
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
export function canBuyPlan(wanted: PlanId, current: { plan: PlanId; left: number } | null, standard = STANDARD_TOKENS): boolean {
  if (!current || current.left < standard) return true;
  const rupees = (id: PlanId) => PLANS.find((p) => p.id === id)!.rupees;
  return rupees(wanted) > rupees(current.plan);
}

export const formatTokens = (n: number) => n.toLocaleString('en-IN');
