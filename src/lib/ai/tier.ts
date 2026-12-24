// Server-only: which keys and which answer model the current question uses. Kept in the request's
// async context so the planner, re-ranker, embedding and answer all pick it up without extra options.

import { AsyncLocalStorage } from 'node:async_hooks';

export interface AiTier {
  /** Every Gemini call of this request uses the billed key */
  paid: boolean;
  /** The answer is written by Claude (Gemini stays the backup) */
  claude: boolean;
  /** A paid answer comes from the model that was paid for, or not at all: no weaker backup */
  strict: boolean;
  /** A free reader's question that may use the deep model (their first of the day) */
  freeDeep?: boolean;
}

const current = new AsyncLocalStorage<AiTier>();

export function withAiTier<T>(tier: AiTier, work: () => T): T {
  return current.run(tier, work);
}

export function aiTier(): AiTier {
  return current.getStore() ?? { paid: false, claude: false, strict: false };
}

function envKey(name: string): string {
  const key = (process.env[name] || '').trim().replace(/^["']|["']$/g, '').trim();
  return key && !key.includes('your-') ? key : '';
}

/** The billed Gemini key. It is used only inside a paid request, never as a fallback for free ones. */
export const paidGeminiKey = () => envKey('GEMINI_PAID_API_KEY');
export const anthropicKey = () => envKey('ANTHROPIC_API_KEY');
