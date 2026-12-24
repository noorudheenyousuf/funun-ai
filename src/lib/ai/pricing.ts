// Paid-plan prices in US dollars per 1 million tokens, used only to show costs in the admin panel.
// Check them against ai.google.dev/gemini-api/docs/pricing and groq.com/pricing when a bill differs.
// When a price changes, add a new entry with its start date so older questions keep the old price.

export interface ModelPrice {
  input: number;
  cached: number;
  output: number;
  /** First day (UTC) this price applies; the earliest entry has none */
  from?: string;
}

/** Tokens one question used on one model. `input` includes the cached part, `output` includes thinking. */
export interface TokenUsage {
  calls: number;
  input: number;
  cached: number;
  output: number;
}

export type UsageByModel = Record<string, TokenUsage>;

export const PRICES_CHECKED_ON = '2026-12-23';
export const USD_TO_INR = 93;

const PRICES: Record<string, ModelPrice[]> = {
  'gemini-3.5-flash-lite': [{ input: 0.3, cached: 0.03, output: 2.5 }],
  'gemini-3.1-flash-lite': [{ input: 0.25, cached: 0.025, output: 1.5 }],
  'gemini-3.8-flash': [
    { input: 0.75, cached: 0.075, output: 3.75 },
    { input: 1.5, cached: 0.15, output: 7.5, from: '2027-01-01' },
  ],
  // Up to 100K input tokens, which our prompts stay far below
  'claude-haiku-5-5': [{ input: 0.1, cached: 0.01, output: 0.5 }],
  'openai/gpt-oss-120b': [{ input: 0.33, cached: 0.165, output: 0.71 }],
  'openai/gpt-oss-20b': [{ input: 0.17, cached: 0.085, output: 0.36 }],
};

/** The price of a model on a day, or null when it is not in the list. */
export function getModelPrice(model: string, at: Date): ModelPrice | null {
  const day = at.toISOString().slice(0, 10);
  return (PRICES[model] || []).filter((p) => !p.from || p.from <= day).pop() ?? null;
}

/** Cost in rupees, or null when the model's price is not known. */
export function costInr(model: string, use: TokenUsage, at: Date): number | null {
  const price = getModelPrice(model, at);
  if (!price) return null;
  const cached = Math.min(use.cached, use.input);
  const usd = ((use.input - cached) * price.input + cached * price.cached + use.output * price.output) / 1_000_000;
  return usd * USD_TO_INR;
}
