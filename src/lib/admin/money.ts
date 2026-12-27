// What is left of a plan payment once everyone else has taken their part. Safe to import anywhere.

/** Razorpay keeps 2%, plus 18% GST on that fee. */
export const RAZORPAY_FEE = 0.0236;
/** GST Google and Anthropic add to their bills in India. */
export const AI_GST = 0.18;

export const netLeft = (received: number, aiCost: number) => received * (1 - RAZORPAY_FEE) - aiCost * (1 + AI_GST);

/** Profit a plan should still leave when it is used up entirely on the largest questions. */
export const MIN_PROFIT = 10;

/** Tokens a large fiqh question sends and gets back, on the answering model and on the small one that picks pages. */
export const LARGE_QUESTION = {
  answer: { calls: 1, input: 65_000, cached: 0, output: 2_500 },
  utility: { calls: 3, input: 20_000, cached: 0, output: 250 },
};

export interface PlanCheck {
  rupees: number;
  /** Questions a full balance pays for */
  questions: number;
  /** Profit (negative = loss) if every one of them is a large question */
  worst: number;
  /** Tokens a question should take to leave MIN_PROFIT */
  needed: number;
}

export function checkPlan(rupees: number, balance: number, perQuestion: number, cost: number): PlanCheck {
  const questions = Math.floor(balance / perQuestion);
  const enough = Math.max(1, Math.floor((netLeft(rupees, 0) - MIN_PROFIT) / (cost * (1 + AI_GST))));
  return {
    rupees,
    questions,
    worst: netLeft(rupees, questions * cost),
    needed: Math.ceil(balance / enough / 5000) * 5000,
  };
}

/** The most a question may cost in AI (before GST) for every plan, used up on such questions, to lose nothing. */
export function coveredUpTo(plans: { rupees: number; questions: number }[]): number {
  const each = plans.filter((p) => p.questions > 0).map((p) => netLeft(p.rupees, 0) / (p.questions * (1 + AI_GST)));
  return each.length ? Math.min(...each) : 0;
}
