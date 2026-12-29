// Server-only: collects the tokens of every AI call made while answering one question.
// A question makes several calls in different files, so they report to the current request here.

import { AsyncLocalStorage } from 'node:async_hooks';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { TokenUsage, UsageByModel } from './pricing';

type Tokens = Omit<TokenUsage, 'calls'>;

export class UsageCollector {
  private calls: { model: string; tokens: Tokens | null }[] = [];

  /** Starts one call. Report as often as counts arrive: they are running totals, so the last one wins. */
  start(model: string): (tokens: Tokens) => void {
    const call: { model: string; tokens: Tokens | null } = { model, tokens: null };
    this.calls.push(call);
    return (tokens) => {
      call.tokens = tokens;
    };
  }

  /** Totals per model. Calls that never reported tokens (refused, timed out) are left out. */
  totals(): UsageByModel {
    const out: UsageByModel = {};
    for (const { model, tokens } of this.calls) {
      if (!tokens) continue;
      const sum = (out[model] ??= { calls: 0, input: 0, cached: 0, output: 0 });
      sum.calls += 1;
      sum.input += tokens.input;
      sum.cached += tokens.cached;
      sum.output += tokens.output;
    }
    return out;
  }
}

const current = new AsyncLocalStorage<UsageCollector>();

export function collectUsage<T>(collector: UsageCollector, work: () => T): T {
  return current.run(collector, work);
}

/** Outside `collectUsage` nothing is recorded. */
export function startUsageCall(model: string): (tokens: Tokens) => void {
  return current.getStore()?.start(model) ?? (() => {});
}

interface GeminiUsage {
  promptTokenCount?: number;
  toolUsePromptTokenCount?: number;
  cachedContentTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
}

export function fromGemini(u: GeminiUsage): Tokens {
  return {
    input: (u.promptTokenCount || 0) + (u.toolUsePromptTokenCount || 0),
    cached: u.cachedContentTokenCount || 0,
    output: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0),
  };
}

export interface GroqUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  prompt_tokens_details?: { cached_tokens?: number } | null;
}

export function fromGroq(u: GroqUsage): Tokens {
  return {
    input: u.prompt_tokens || 0,
    cached: u.prompt_tokens_details?.cached_tokens || 0,
    output: u.completion_tokens || 0,
  };
}

/** Saves one question's usage (service role). Never throws: an answer must not fail because of this. */
export async function saveAiUsage(
  db: SupabaseClient | null,
  /** `messageId`: the saved answer; the row takes the same id, so the admin can see what that answer cost */
  who: { userId: string; isAdmin: boolean; paid?: boolean; messageId?: string | null },
  collector: UsageCollector
): Promise<void> {
  const usage = collector.totals();
  if (!db || Object.keys(usage).length === 0) return;
  try {
    const { error } = await db.from('ai_usage').insert({
      ...(who.messageId ? { id: who.messageId } : {}),
      user_id: who.userId,
      is_admin: who.isAdmin,
      usage,
      // Sent only when true, so free questions are still saved before migration 0027 is run
      ...(who.paid ? { paid: true } : {}),
    });
    if (error) console.error('[AI usage] not saved:', error.message);
  } catch (err) {
    console.error('[AI usage] not saved:', err instanceof Error ? err.message : err);
  }
}
