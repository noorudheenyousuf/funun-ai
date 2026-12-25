// ============================================================================
// FUNUN AI (فنون AI) — Server-Side Zero-Loss Cost & Quota Safety Guards
// ============================================================================

import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthenticatedContext } from '@/lib/auth/guards';

export type NotebookModelChoice = 'gemini' | 'claude' | 'chatgpt';

export const NOTEBOOK_LIMITS = {
  FREE_MAX_BOOKS: 5,
  PREMIUM_MAX_BOOKS: 8,
  FREE_MONTHLY_TOTAL: 20, // same number as in consume_notebook_quota (migration 0032)
  PREMIUM_MONTHLY_TOTAL: 40,
  PREMIUM_MONTHLY_DEEP: 20, // Claude / ChatGPT cap for ₹200/month zero-loss guarantee
  MAX_OUTPUT_TOKENS: 3000,
} as const;

export class SafetyGuardError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 403, code = 'safety_guard_blocked') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function isUserPremium(ctx: AuthenticatedContext): boolean {
  if (ctx.isAdmin) return true;
  const tier = ctx.profile?.subscription_tier || 'free';
  if (tier !== 'premium') return false;
  const expiresAt = ctx.profile?.subscription_expires_at;
  if (!expiresAt) return true;
  const ts = Date.parse(expiresAt);
  return !Number.isNaN(ts) && ts > Date.now();
}

export function assertPremiumModelAllowed(
  ctx: AuthenticatedContext,
  modelChoice: NotebookModelChoice
): void {
  if (modelChoice === 'gemini') return;
  if (!isUserPremium(ctx)) {
    throw new SafetyGuardError(
      'Claude and ChatGPT models are available for Premium members only. Please upgrade or select Gemini.',
      403,
      'premium_required'
    );
  }
}

export function enforceNotebookBookLimit(
  bookIds: string[],
  isPremium: boolean,
  isAdmin: boolean
): void {
  if (isAdmin) return;
  const maxBooks = isPremium ? NOTEBOOK_LIMITS.PREMIUM_MAX_BOOKS : NOTEBOOK_LIMITS.FREE_MAX_BOOKS;
  if (bookIds.length > maxBooks) {
    throw new SafetyGuardError(
      `Maximum ${maxBooks} books allowed per notebook on your current plan.`,
      400,
      'max_books_exceeded'
    );
  }
}

export function clampNotebookMaxTokens(requested?: number): number {
  const n = Number(requested) || NOTEBOOK_LIMITS.MAX_OUTPUT_TOKENS;
  return Math.min(Math.max(256, n), NOTEBOOK_LIMITS.MAX_OUTPUT_TOKENS);
}

export interface NotebookQuotaResult {
  allowed: boolean;
  reason?: string;
  total_count?: number;
  total_limit?: number;
  deep_count?: number;
  deep_limit?: number;
  remaining_total?: number;
  remaining_deep?: number;
}

export async function consumeNotebookQuotaOrThrow(
  supabase: SupabaseClient,
  ctx: AuthenticatedContext,
  isDeepModel: boolean
): Promise<NotebookQuotaResult> {
  if (ctx.isAdmin) {
    return { allowed: true, remaining_total: 999999, remaining_deep: 999999 };
  }

  const premium = isUserPremium(ctx);
  if (isDeepModel && !premium) {
    throw new SafetyGuardError(
      'Claude and ChatGPT require a Premium subscription.',
      403,
      'premium_required'
    );
  }

  const { data, error } = await supabase.rpc('consume_notebook_quota', {
    p_is_deep_model: isDeepModel,
    p_is_premium: premium,
  });

  if (error) {
    throw new SafetyGuardError(
      'Could not verify monthly quota. Please ensure migration 0013 is applied.',
      500,
      'quota_rpc_error'
    );
  }

  const result = (data || {}) as NotebookQuotaResult;
  if (!result.allowed) {
    if (result.reason === 'deep_quota_exceeded') {
      throw new SafetyGuardError(
        `Monthly Claude/ChatGPT limit (${result.deep_limit ?? 20}/month) reached. You can still use Gemini for remaining questions.`,
        402,
        'deep_quota_exceeded'
      );
    }
    throw new SafetyGuardError(
      `Monthly notebook limit (${result.total_limit ?? (premium ? NOTEBOOK_LIMITS.PREMIUM_MONTHLY_TOTAL : NOTEBOOK_LIMITS.FREE_MONTHLY_TOTAL)}/month) reached.`,
      402,
      'monthly_quota_exceeded'
    );
  }

  return result;
}
