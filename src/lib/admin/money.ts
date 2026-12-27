// What is left of a plan payment once everyone else has taken their part. Safe to import anywhere.

/** Razorpay keeps 2%, plus 18% GST on that fee. */
export const RAZORPAY_FEE = 0.0236;
/** GST Google and Anthropic add to their bills in India. */
export const AI_GST = 0.18;

export const netLeft = (received: number, aiCost: number) => received * (1 - RAZORPAY_FEE) - aiCost * (1 + AI_GST);
