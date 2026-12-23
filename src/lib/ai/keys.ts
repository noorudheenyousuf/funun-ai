// Server-only: which AI key a request may use.
// Beta 20 questions run inside `runWithBetaKey`. There only GEMINI_BETA_API_KEY exists: no other
// Gemini key, no Groq, no OpenRouter, so a used-up free quota can never turn into a bill.

import { AsyncLocalStorage } from 'node:async_hooks';

const betaScope = new AsyncLocalStorage<true>();

export function runWithBetaKey<T>(work: () => T): T {
  return betaScope.run(true, work);
}

export function isBetaScope(): boolean {
  return betaScope.getStore() === true;
}

/** The key without stray quotes, or '' when unset or still the template text. */
export function envKey(name: string): string {
  const key = (process.env[name] || '').trim().replace(/^["']|["']$/g, '').trim();
  return key.includes('your-') ? '' : key;
}

/** Admins test on their own key (separate Google account) so they never use up the readers' quota. */
export function getGeminiApiKey(isAdmin?: boolean): string {
  if (isBetaScope()) return envKey('GEMINI_BETA_API_KEY');
  return (isAdmin && envKey('GEMINI_ADMIN_API_KEY')) || envKey('GEMINI_API_KEY');
}
