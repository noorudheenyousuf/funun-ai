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
  'gemini-4-hydrogen': [{ input: 1.5, cached: 0.075, output: 7.5 }],
  // Up to 100K input tokens, which our prompts stay far below
  'claude-haiku-5-5': [{ input: 0.1, cached: 0.01, output: 0.5 }],
  'openai/gpt-oss-120b': [{ input: 0.33, cached: 0.165, output: 0.71 }],
  'openai/gpt-oss-20b': [{ input: 0.17, cached: 0.085, output: 0.36 }],
};

/** Prices and dollar rates the admin has typed in, on top of the list above. Each counts from its day on. */
export interface PriceBook {
  rates: { from: string; rate: number }[];
  prices: Record<string, ModelPrice[]>;
}

export const NO_CHANGES: PriceBook = { rates: [], prices: {} };

export const isPrice = (n: unknown): n is number => typeof n === 'number' && n >= 0 && n <= 1000;
export const isRate = (n: unknown): n is number => typeof n === 'number' && n >= 50 && n <= 200;
export const isDay = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);

/** Reads the saved book, dropping anything that is not a sensible entry. */
export function priceBook(saved: unknown): PriceBook {
  const given = (saved && typeof saved === 'object' ? saved : {}) as Partial<PriceBook>;
  const rates = (Array.isArray(given.rates) ? given.rates : []).filter((r) => r && isDay(r.from) && isRate(r.rate));
  const prices: PriceBook['prices'] = {};
  for (const [model, list] of Object.entries(given.prices || {})) {
    if (!Array.isArray(list)) continue;
    prices[model] = list.filter((p) => p && isDay(p.from) && isPrice(p.input) && isPrice(p.cached) && isPrice(p.output));
  }
  return { rates, prices };
}

const byDay = (a: { from?: string }, b: { from?: string }) => (a.from || '').localeCompare(b.from || '');
const onDay = <T extends { from?: string }>(list: T[], day: string): T | undefined =>
  list.filter((p) => !p.from || p.from <= day).sort(byDay).pop();

/** The price of a model on a day, or null when it is not in the list. */
export function getModelPrice(model: string, at: Date, book: PriceBook = NO_CHANGES): ModelPrice | null {
  const day = at.toISOString().slice(0, 10);
  return onDay([...(PRICES[model] || []), ...(book.prices[model] || [])], day) ?? null;
}

export function getRate(at: Date, book: PriceBook = NO_CHANGES): number {
  return onDay(book.rates, at.toISOString().slice(0, 10))?.rate ?? USD_TO_INR;
}

/** The first price already listed for a later day, such as an announced rise. */
export function nextPrice(model: string, at: Date, book: PriceBook = NO_CHANGES): ModelPrice | null {
  const day = at.toISOString().slice(0, 10);
  return [...(PRICES[model] || []), ...(book.prices[model] || [])].filter((p) => p.from && p.from > day).sort(byDay)[0] ?? null;
}

export const listedModels = () => Object.keys(PRICES);

/** Cost in rupees, or null when the model's price is not known. */
export function costInr(model: string, use: TokenUsage, at: Date, book: PriceBook = NO_CHANGES): number | null {
  const price = getModelPrice(model, at, book);
  if (!price) return null;
  const cached = Math.min(use.cached, use.input);
  const usd = ((use.input - cached) * price.input + cached * price.cached + use.output * price.output) / 1_000_000;
  return usd * getRate(at, book);
}

/** What one answer cost, per model (dearest first). `paid` false = the free keys, so nothing was charged. */
export interface AnswerCost {
  paid: boolean;
  total: number;
  /** `rupees` is null when the model has no price in the list */
  models: { model: string; rupees: number | null }[];
}

export function answerCost(usage: UsageByModel, paid: boolean, at: Date, book: PriceBook = NO_CHANGES): AnswerCost | null {
  const models = Object.entries(usage)
    .map(([model, used]) => ({ model, rupees: costInr(model, used, at, book) }))
    .sort((a, b) => (b.rupees ?? 0) - (a.rupees ?? 0));
  if (models.length === 0) return null;
  return { paid, total: models.reduce((sum, m) => sum + (m.rupees ?? 0), 0), models };
}
