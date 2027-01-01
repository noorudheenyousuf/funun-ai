// ============================================================================
// FUNUN AI (فنون AI) — Server-Only AI Engine
// Chain: Gemini primary (`gemini-3.5-flash-lite`) -> Gemini secondary
// (`gemini-3.1-flash-lite`) -> Groq (`openai/gpt-oss-120b` -> `openai/gpt-oss-20b`).
// An optional slower "deep" Gemini model (`gemini-3.8-flash`) is used only for admins.
// Every hop supports mid-stream continuation: if a model dies after emitting text,
// the next model continues from that exact point instead of restarting.
// SECURITY: Never import this module in client components. Keys stay server-only.
// ============================================================================

import { GoogleGenAI } from '@google/genai';
import type { AIProviderKey } from '@/types/database';
import { streamClaude } from './claude';
import { aiTier, paidGeminiKey } from './tier';
import { fromGemini, fromGroq, startUsageCall, type GroqUsage } from './usage';

export interface ProviderModelOption {
  id: string;
  label: string;
  tier: 'fast' | 'deep';
}

export interface ProviderInfo {
  key: AIProviderKey;
  label: string;
  vendor: string;
  configured: boolean;
  requiresPremium: boolean;
  defaultModel: string;
  models: ProviderModelOption[];
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface GenerateCompletionOptions {
  /** No backup model: the answer is the requested model's or none */
  onlyRequestedModel?: boolean;
  provider?: AIProviderKey;
  model?: string;
  systemPrompt: string;
  messages: ChatTurn[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  isAdmin?: boolean;
  /** Fall back to Groq when every Gemini model fails (default true). */
  allowGroqFallback?: boolean;
  /** Try at most this many Gemini models (default: all). */
  maxModels?: number;
  /** A short step (choosing pages): a Gemini 4 model thinks as little as it can */
  lightThinking?: boolean;
}

export interface GenerateCompletionResult {
  text: string;
  provider: AIProviderKey;
  model: string;
}

// ---------------------------------------------------------------------------
// Model configuration (all overridable from env)
// ---------------------------------------------------------------------------

function envModel(name: string, fallback: string): string {
  return (process.env[name] || '').trim() || fallback;
}

/** Fast primary model used for every normal request. */
export function getPrimaryGeminiModel(): string {
  return envModel('GEMINI_PRIMARY_MODEL', 'gemini-3.5-flash-lite');
}

/** Second Gemini model (separate free-tier quota) used when the primary fails. */
export function getSecondaryGeminiModel(): string {
  return envModel('GEMINI_SECONDARY_MODEL', 'gemini-3.1-flash-lite');
}

/**
 * Slower, stronger model. A paid request has its own; the free one serves admins and a reader's first
 * questions of the day. Outside a request's tier, say which one you mean.
 */
export function getDeepGeminiModel(paid = aiTier().paid): string {
  return paid
    ? envModel('GEMINI_PAID_DEEP_MODEL', 'gemini-4-hydrogen')
    : envModel('GEMINI_DEEP_MODEL', 'gemini-3.8-flash');
}

/** Small/fast model for query planning and other short utility calls. */
export function getUtilityGeminiModel(): string {
  return envModel('GEMINI_UTILITY_MODEL', getSecondaryGeminiModel());
}

/** Back-compat aliases used across the app. */
export function getFlashGeminiModel(): string {
  return getPrimaryGeminiModel();
}

export function getDefaultGeminiModel(): string {
  return getPrimaryGeminiModel();
}

export function getFallbackGeminiModels(): string[] {
  const raw = (process.env.GEMINI_FALLBACK_MODELS || '').trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);
}

export function getGeminiModelOptions(): ProviderModelOption[] {
  const primary = getPrimaryGeminiModel();
  const deep = getDeepGeminiModel();
  const options: ProviderModelOption[] = [{ id: primary, label: 'Gemini Flash Lite', tier: 'fast' }];
  if (deep !== primary) {
    options.push({ id: deep, label: 'Gemini Flash (Deep)', tier: 'deep' });
  }
  return options;
}

/** Legacy/UI model ids that mean "the deep model". */
const DEEP_MODEL_ALIASES = new Set(['gemini-4-hydrogen', 'gemini-2.5-pro', 'deep']);

function cleanEnvKey(raw?: string): string {
  return (raw || '').trim().replace(/^["']|["']$/g, '').trim();
}

export function getGeminiApiKey(isAdmin?: boolean): string {
  // A paid request (tier.ts) runs wholly on the billed key, for readers and admins alike
  if (aiTier().paid && paidGeminiKey()) return paidGeminiKey();
  if (isAdmin) {
    const adminKey = cleanEnvKey(process.env.GEMINI_ADMIN_API_KEY);
    if (adminKey && !adminKey.includes('your-')) return adminKey;
  }
  const key = cleanEnvKey(process.env.GEMINI_API_KEY);
  if (!key || key.includes('your-')) return '';
  return key;
}

export function isProviderConfigured(_provider: AIProviderKey = 'gemini'): boolean {
  return getGeminiApiKey().length > 0;
}

export function resolveModel(_provider: AIProviderKey = 'gemini', requested?: string): string {
  const trimmed = (requested || '').trim();
  if (DEEP_MODEL_ALIASES.has(trimmed)) return getDeepGeminiModel();
  const known = new Set([
    getPrimaryGeminiModel(),
    getSecondaryGeminiModel(),
    getDeepGeminiModel(),
    getUtilityGeminiModel(),
    ...getFallbackGeminiModels(),
  ]);
  if (trimmed && known.has(trimmed)) return trimmed;
  return getPrimaryGeminiModel();
}

export function getProviderAvailability(): ProviderInfo[] {
  const models = getGeminiModelOptions();
  return [
    {
      key: 'gemini',
      label: 'Gemini',
      vendor: 'Google',
      configured: isProviderConfigured('gemini'),
      requiresPremium: false,
      defaultModel: models[0].id,
      models,
    },
  ];
}

/**
 * Ordered list of Gemini models to try. The deep model is only honoured for admins;
 * everyone else is silently moved to the fast chain, except on a paid plan and for a reader's
 * first question of the day (freeDeep).
 */
function buildGeminiCandidates(requested: string | undefined, isAdmin?: boolean): string[] {
  const resolved = resolveModel('gemini', requested);
  const deep = getDeepGeminiModel();
  const tier = aiTier();
  const first = resolved === deep && !isAdmin && !tier.paid && !tier.freeDeep ? getPrimaryGeminiModel() : resolved;
  return Array.from(
    new Set([first, getPrimaryGeminiModel(), getSecondaryGeminiModel(), ...getFallbackGeminiModels()])
  );
}

/**
 * Gemini 4 always thinks (HIGH unless told otherwise), and its thinking is taken out of `maxOutputTokens`: without
 * room of its own it used up the whole limit and returned an empty, but charged, answer.
 */
const THINKS_BY_LEVEL = /^gemini-4/i;
const THINKING_ROOM = 12_000;

/** An empty reply because the limit ran out: asking again the same way would only be charged again. */
class OutOfRoomError extends Error {}
export const ranOutOfRoom = (err: unknown): boolean => err instanceof OutOfRoomError;

function emptyReply(what: string, finishReason?: string): Error {
  const message = `Gemini returned an empty ${what} (${finishReason || 'no reason given'}).`;
  return finishReason === 'MAX_TOKENS' ? new OutOfRoomError(message) : new Error(message);
}

/**
 * Thinking config is model-specific: `gemini-3.5-flash-lite` rejects `thinkingBudget`
 * with HTTP 400, and newer flash models are not faster with it. Only legacy 2.5 flash
 * models get `thinkingBudget: 0`.
 */
function buildGeminiConfig(
  model: string,
  systemPrompt: string,
  temperature: number,
  maxOutputTokens: number,
  abortSignal?: AbortSignal,
  lightThinking = false
): Record<string, unknown> {
  const config: Record<string, unknown> = { systemInstruction: systemPrompt, temperature, maxOutputTokens };
  if (/^gemini-2\.5-flash/i.test(model)) {
    config.thinkingConfig = { thinkingBudget: 0 };
  }
  if (THINKS_BY_LEVEL.test(model)) {
    config.thinkingConfig = { thinkingLevel: lightThinking ? 'LOW' : 'MEDIUM' };
    config.maxOutputTokens = maxOutputTokens + THINKING_ROOM;
  }
  if (abortSignal) config.abortSignal = abortSignal;
  return config;
}

function toGeminiContents(messages: ChatTurn[]) {
  return messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err || '');
}

function isBusyError(msg: string): boolean {
  return /503|unavailable|high demand|429|quota|resource_exhausted|rate limit/i.test(msg);
}

/** Time (ms) we wait for the first token before moving on to the next model. */
function firstTokenTimeoutMs(model: string): number {
  if (THINKS_BY_LEVEL.test(model)) return 75_000;
  if (model === getDeepGeminiModel()) return Number(process.env.GEMINI_DEEP_FIRST_TOKEN_MS) || 30_000;
  return Number(process.env.GEMINI_FIRST_TOKEN_MS) || 12_000;
}

/** Max silence (ms) between chunks once streaming has started. */
const STREAM_IDLE_TIMEOUT_MS = 20_000;

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string, onTimeout?: () => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          onTimeout?.();
          reject(new Error(`${label} timeout (${ms}ms)`));
        }, ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function buildContinuationMessages(messages: ChatTurn[], accumulatedText: string): ChatTurn[] {
  return [
    ...messages,
    { role: 'assistant', content: accumulatedText },
    {
      role: 'user',
      content:
        'Your previous answer (above) was cut off mid-way. Continue seamlessly from the exact character where it stopped. Do NOT repeat any earlier text, do NOT add a preface, and keep the same language, format and citation style.',
    },
  ];
}

// ---------------------------------------------------------------------------
// Non-streaming completion
// ---------------------------------------------------------------------------

export async function generateCompletion(
  options: GenerateCompletionOptions
): Promise<GenerateCompletionResult> {
  const apiKey = getGeminiApiKey(options.isAdmin);
  const temperature = options.temperature ?? 0.0;
  const maxOutputTokens = options.maxTokens ?? 4096;
  const perAttemptTimeout = options.timeoutMs && options.timeoutMs > 0 ? options.timeoutMs : 45_000;
  const diagnostics: string[] = [];
  let lastErr: unknown = null;

  if (apiKey) {
    const ai = new GoogleGenAI({ apiKey });
    const contents = toGeminiContents(options.messages);

    const candidates = buildGeminiCandidates(options.model, options.isAdmin).slice(
      0,
      options.maxModels && options.maxModels > 0 ? options.maxModels : undefined
    );
    for (const candidateModel of candidates) {
      const controller = new AbortController();
      const reportUsage = startUsageCall(candidateModel);
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model: candidateModel,
            contents,
            config: buildGeminiConfig(
              candidateModel,
              options.systemPrompt,
              temperature,
              maxOutputTokens,
              controller.signal,
              options.lightThinking
            ),
          }),
          perAttemptTimeout,
          `Gemini ${candidateModel}`,
          () => controller.abort()
        );
        if (response.usageMetadata) reportUsage(fromGemini(response.usageMetadata));
        const text = (response.text || '').trim();
        if (!text) throw emptyReply('response', response.candidates?.[0]?.finishReason);
        return { text, provider: 'gemini', model: candidateModel };
      } catch (err) {
        lastErr = err;
        diagnostics.push(`${candidateModel}: ${summarizeTierError(err)}`);
        console.error(`[AI] Gemini ${candidateModel} failed:`, errorMessage(err));
      }
    }
  } else {
    diagnostics.push('Gemini: no key configured');
  }

  const groqKey = getGroqApiKey();
  if (options.allowGroqFallback !== false && groqKey) {
    for (const groqModel of getGroqModels()) {
      try {
        let text = '';
        for await (const part of streamGroq({
          apiKey: groqKey,
          model: groqModel,
          systemPrompt: options.systemPrompt,
          messages: options.messages,
          temperature,
          maxTokens: Math.min(maxOutputTokens, 4096),
        })) {
          text += part.delta;
        }
        if (text.trim()) return { text: text.trim(), provider: 'groq', model: groqModel };
      } catch (err) {
        lastErr = err;
        diagnostics.push(`Groq(${groqModel}): ${summarizeTierError(err)}`);
      }
    }
  }

  console.error('[AI] generateCompletion: all models failed:', diagnostics.join(' | '));
  if (isBusyError(errorMessage(lastErr))) {
    throw new Error('AI servers are temporarily busy due to high demand. Please try again in a few seconds.');
  }
  throw lastErr instanceof Error ? lastErr : new Error('AI failed to generate a response.');
}

// ---------------------------------------------------------------------------
// Streaming (Gemini chain with mid-stream continuation)
// ---------------------------------------------------------------------------

interface StreamState {
  /** Full text emitted to the client so far, across every model. */
  text: string;
  diagnostics: string[];
  lastErr: unknown;
}

/**
 * Streams through the Gemini candidates. If a model fails BEFORE emitting text the next
 * model starts fresh; if it fails AFTER emitting text the next model receives a
 * continuation prompt, so the user never sees duplicated text.
 * Returns true when a model finished cleanly.
 */
async function* streamGeminiChain(
  options: GenerateCompletionOptions,
  state: StreamState
): AsyncGenerator<{ delta: string; model: string }, boolean> {
  const apiKey = getGeminiApiKey(options.isAdmin);
  if (!apiKey) {
    state.diagnostics.push('Gemini: no key configured');
    return false;
  }

  const ai = new GoogleGenAI({ apiKey });
  const temperature = options.temperature ?? 0.0;
  const maxOutputTokens = options.maxTokens ?? 4096;

  const candidates = buildGeminiCandidates(options.model, options.isAdmin);
  for (const candidateModel of options.onlyRequestedModel ? candidates.slice(0, 1) : candidates) {
    const messages =
      state.text.length > 0 ? buildContinuationMessages(options.messages, state.text) : options.messages;
    const controller = new AbortController();
    let emittedThisAttempt = false;
    let finishReason: string | undefined;
    const reportUsage = startUsageCall(candidateModel);

    try {
      const stream = await withTimeout(
        ai.models.generateContentStream({
          model: candidateModel,
          contents: toGeminiContents(messages),
          config: buildGeminiConfig(
            candidateModel,
            options.systemPrompt,
            temperature,
            maxOutputTokens,
            controller.signal
          ),
        }),
        firstTokenTimeoutMs(candidateModel),
        `Gemini ${candidateModel}`,
        () => controller.abort()
      );

      const iterator = stream[Symbol.asyncIterator]();
      while (true) {
        const next = await withTimeout(
          iterator.next(),
          emittedThisAttempt ? STREAM_IDLE_TIMEOUT_MS : firstTokenTimeoutMs(candidateModel),
          `Gemini ${candidateModel} stream`,
          () => controller.abort()
        );
        if (next.done) break;
        if (next.value.usageMetadata) reportUsage(fromGemini(next.value.usageMetadata));
        finishReason = next.value.candidates?.[0]?.finishReason ?? finishReason;
        const delta = next.value.text || '';
        if (delta) {
          emittedThisAttempt = true;
          state.text += delta;
          yield { delta, model: candidateModel };
        }
      }

      if (emittedThisAttempt) return true;
      throw emptyReply('stream', finishReason);
    } catch (err) {
      controller.abort();
      state.lastErr = err;
      state.diagnostics.push(
        `${candidateModel}${emittedThisAttempt ? ' (mid-stream)' : ''}: ${summarizeTierError(err)}`
      );
      console.error(`[AI Fallback] Gemini ${candidateModel} failed:`, errorMessage(err));
    }
  }
  return false;
}

/**
 * Gemini-only streamer (primary -> secondary, with mid-stream continuation).
 * Prefer `streamWithGeminiAndGroqFallback` when Groq messages are available.
 */
export async function* generateCompletionStream(
  options: GenerateCompletionOptions
): AsyncGenerator<{ delta: string; model: string }> {
  const state: StreamState = { text: '', diagnostics: [], lastErr: null };
  const finished = yield* streamGeminiChain(options, state);
  if (finished) return;

  // Groq as last resort (same messages; continuation if Gemini emitted partial text)
  const groqKey = getGroqApiKey();
  if (groqKey && options.allowGroqFallback !== false) {
    const groqFinished = yield* streamGroqChain(
      {
        apiKey: groqKey,
        systemPrompt: options.systemPrompt,
        messages: options.messages,
        temperature: options.temperature,
        maxTokens: options.maxTokens,
      },
      state
    );
    if (groqFinished) return;
  }

  throw buildAllFailedError(state);
}

function buildAllFailedError(state: StreamState): Error {
  console.error('[AI Fallback] All steps failed:', state.diagnostics.join(' | '));
  const summary = state.diagnostics.length > 0 ? ` (${state.diagnostics.join(' | ')})` : '';
  return new Error(`AI servers are temporarily busy. Please tap Retry in a few seconds.${summary}`);
}

// ---------------------------------------------------------------------------
// Groq
// ---------------------------------------------------------------------------

function getGroqApiKey(): string {
  const key = cleanEnvKey(process.env.GROQ_API_KEY);
  if (!key || key.includes('your-')) return '';
  return key;
}

function getGroqModels(): string[] {
  const configured = (process.env.GROQ_MODEL || '').trim();
  return Array.from(
    new Set([
      ...(configured ? [configured] : []),
      'openai/gpt-oss-120b',
      'openai/gpt-oss-20b',
    ])
  );
}

function summarizeTierError(err: unknown): string {
  if (ranOutOfRoom(err)) return 'limit used up by thinking';
  const msg = errorMessage(err);
  const httpMatch = msg.match(/HTTP\s+(\d{3})/i);
  if (httpMatch) return `HTTP ${httpMatch[1]}`;
  if (/timeout/i.test(msg)) return 'timeout';
  if (/503|high demand|unavailable/i.test(msg)) return '503 busy';
  if (/429|quota|rate limit|tpm|resource_exhausted/i.test(msg)) return '429 rate-limit';
  if (/404|not_found|no longer available/i.test(msg)) return '404 model-unavailable';
  if (/413|too large|context|tokens/i.test(msg)) return '413 too-large';
  if (/401|403|unauthorized|invalid.*key|api key/i.test(msg)) return '401 auth';
  if (/400|invalid argument/i.test(msg)) return '400 bad-request';
  if (/empty stream|premature/i.test(msg)) return 'interrupted';
  return msg.slice(0, 48) || 'error';
}

async function* streamGroq(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  messages: ChatTurn[];
  temperature?: number;
  maxTokens?: number;
}): AsyncGenerator<{ delta: string; model: string }> {
  const controller = new AbortController();
  const connectTimer = setTimeout(() => controller.abort(), 20_000);
  let response: Response;
  try {
    response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: params.model,
        messages: [{ role: 'system', content: params.systemPrompt }, ...params.messages],
        temperature: params.temperature ?? 0.0,
        max_tokens: params.maxTokens ?? 4096,
        stream: true,
        ...(params.model.startsWith('openai/gpt-oss') ? { reasoning_effort: 'low' } : {}),
      }),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(connectTimer);
  }

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Groq (${params.model}) HTTP ${response.status}: ${errText.slice(0, 240)}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let emitted = false;
  let receivedDone = false;
  const reportUsage = startUsageCall(params.model);

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (!payload) continue;
        if (payload === '[DONE]') {
          receivedDone = true;
          continue;
        }

        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{
              delta?: { content?: string };
              finish_reason?: string | null;
            }>;
            usage?: GroqUsage | null;
            x_groq?: { usage?: GroqUsage | null } | null;
          };
          const usage = parsed.usage || parsed.x_groq?.usage;
          if (usage) reportUsage(fromGroq(usage));
          const choice = parsed.choices?.[0];
          const delta = choice?.delta?.content || '';
          if (delta) {
            emitted = true;
            yield { delta, model: params.model };
          }
          if (choice?.finish_reason) {
            receivedDone = true;
          }
        } catch {
          // Ignore malformed SSE keepalive frames
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (!emitted) {
    throw new Error(`Groq (${params.model}) returned an empty stream.`);
  }

  if (!receivedDone) {
    throw new Error(`Groq (${params.model}) stream ended prematurely.`);
  }
}

/** Streams through the Groq models with the same mid-stream continuation rules. */
async function* streamGroqChain(
  params: {
    apiKey: string;
    systemPrompt: string;
    messages: ChatTurn[];
    temperature?: number;
    maxTokens?: number;
  },
  state: StreamState
): AsyncGenerator<{ delta: string; model: string }, boolean> {
  for (const groqModel of getGroqModels()) {
    const messages =
      state.text.length > 0 ? buildContinuationMessages(params.messages, state.text) : params.messages;
    let emittedThisAttempt = false;
    try {
      for await (const part of streamGroq({
        apiKey: params.apiKey,
        model: groqModel,
        systemPrompt: params.systemPrompt,
        messages,
        temperature: params.temperature,
        maxTokens: Math.min(params.maxTokens ?? 4096, 1800),
      })) {
        emittedThisAttempt = true;
        state.text += part.delta;
        yield part;
      }
      return true;
    } catch (err) {
      state.lastErr = err;
      state.diagnostics.push(
        `Groq(${groqModel})${emittedThisAttempt ? ' (mid-stream)' : ''}: ${summarizeTierError(err)}`
      );
      console.error(`[AI Fallback] Groq (${groqModel}) failed:`, errorMessage(err));
    }
  }
  return false;
}

export interface FourLayerStreamOptions {
  systemPrompt: string;
  geminiMessages: ChatTurn[];
  groqMessages: ChatTurn[];
  /** Optional shorter system prompt used only for Groq (free plan has a small per-request cap). */
  groqSystemPrompt?: string;
  requestedModel?: string;
  temperature?: number;
  maxTokens?: number;
  isAdmin?: boolean;
  /** Called before each extra Gemini attempt after a busy (503) / timeout failure. */
  onRetry?: () => void;
  /** Request start (ms): Gemini retries are skipped once 35 s of the 60 s budget are used. */
  startedAt?: number;
}

/** Gemini failures that usually clear within seconds (capacity, not quota or key problems). */
function isTransientGeminiFailure(state: StreamState): boolean {
  if (state.diagnostics.length === 0) return false;
  return state.diagnostics.every((d) => /503 busy|timeout|interrupted/.test(d));
}

const GEMINI_RETRY_DELAYS_MS = [2500, 3000];

export const PAID_ANSWER_FAILED = 'The AI is busy right now. Your tokens were not taken. Please tap Retry.';

/**
 * A paid answer: Claude, or the deep Gemini model, tried once more if it failed before writing
 * anything. No other model takes over, so nobody pays for a weaker answer (the tokens are given back).
 */
async function* streamPaidAnswer(
  options: FourLayerStreamOptions,
  state: StreamState
): AsyncGenerator<{ delta: string; model: string; provider: string }> {
  const startedAt = options.startedAt ?? Date.now();
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      if (aiTier().claude) {
        for await (const part of streamClaude({
          systemPrompt: options.systemPrompt,
          messages: options.geminiMessages,
          maxTokens: options.maxTokens,
        })) {
          state.text += part.delta;
          yield { ...part, provider: 'anthropic' };
        }
        return;
      }
      const chain = streamGeminiChain(
        {
          provider: 'gemini',
          model: options.requestedModel,
          systemPrompt: options.systemPrompt,
          messages: options.geminiMessages,
          temperature: options.temperature,
          maxTokens: options.maxTokens,
          isAdmin: options.isAdmin,
          onlyRequestedModel: true,
        },
        state
      );
      let step = await chain.next();
      while (!step.done) {
        yield { ...step.value, provider: 'gemini' };
        step = await chain.next();
      }
      if (step.value) return;
    } catch (err) {
      state.diagnostics.push(`${aiTier().claude ? 'Claude' : 'Gemini'}: ${summarizeTierError(err)}`);
      console.error('[AI] paid answer failed:', errorMessage(err));
    }
    // Half an answer cannot be started again, and a late retry would hit the time limit
    if (state.text || attempt === 2 || ranOutOfRoom(state.lastErr) || Date.now() - startedAt > 25_000) break;
    options.onRetry?.();
  }
  throw new Error(`${PAID_ANSWER_FAILED} (${state.diagnostics.join(' | ')})`);
}

/**
 * Full AI pipeline with seamless mid-stream continuation at every hop:
 * 1. Gemini primary (`gemini-3.5-flash-lite`)  [admins may request the deep model first]
 * 2. Gemini secondary (`gemini-3.1-flash-lite`)
 * 3. Groq `openai/gpt-oss-120b` -> `openai/gpt-oss-20b` with trimmed context (< 6,000 TPM)
 */
export async function* streamWithGeminiAndGroqFallback(
  options: FourLayerStreamOptions
): AsyncGenerator<{ delta: string; model: string; provider: string }> {
  const state: StreamState = { text: '', diagnostics: [], lastErr: null };

  if (aiTier().strict) {
    yield* streamPaidAnswer(options, state);
    return;
  }

  const geminiChain = streamGeminiChain(
    {
      provider: 'gemini',
      model: options.requestedModel,
      systemPrompt: options.systemPrompt,
      messages: options.geminiMessages,
      temperature: options.temperature,
      maxTokens: options.maxTokens,
      isAdmin: options.isAdmin,
    },
    state
  );
  let step = await geminiChain.next();
  while (!step.done) {
    yield { ...step.value, provider: 'gemini' };
    step = await geminiChain.next();
  }
  if (step.value) return;

  // Gemini is only busy (503) or slow: wait a moment and try Gemini again (at most 2 times, about
  // 5 seconds in total) before falling back to the weaker Groq model.
  for (const delayMs of GEMINI_RETRY_DELAYS_MS) {
    if (!isTransientGeminiFailure(state)) break;
    if (options.startedAt !== undefined && Date.now() - options.startedAt > 35_000) break;
    options.onRetry?.();
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    state.diagnostics.length = 0;
    const retryChain = streamGeminiChain(
      {
        provider: 'gemini',
        model: options.requestedModel,
        systemPrompt: options.systemPrompt,
        messages: options.geminiMessages,
        temperature: options.temperature,
        maxTokens: options.maxTokens,
        isAdmin: options.isAdmin,
      },
      state
    );
    let retryStep = await retryChain.next();
    while (!retryStep.done) {
      yield { ...retryStep.value, provider: 'gemini' };
      retryStep = await retryChain.next();
    }
    if (retryStep.value) return;
  }

  const groqKey = getGroqApiKey();
  if (groqKey) {
    const groqChain = streamGroqChain(
      {
        apiKey: groqKey,
        systemPrompt: options.groqSystemPrompt || options.systemPrompt,
        messages: options.groqMessages,
        temperature: options.temperature,
        maxTokens: options.maxTokens,
      },
      state
    );
    let groqStep = await groqChain.next();
    while (!groqStep.done) {
      yield { ...groqStep.value, provider: 'groq' };
      groqStep = await groqChain.next();
    }
    if (groqStep.value) return;
  } else {
    state.diagnostics.push('Groq: no key configured');
  }

  throw buildAllFailedError(state);
}

export interface ModelChainStep {
  id: string;
  vendor: 'Google Gemini' | 'Groq';
  configured: boolean;
}

/** The models a reader's question goes through, in order. The first is the main one, the rest are backups. */
export function getModelChain(): ModelChainStep[] {
  const gemini = isProviderConfigured('gemini');
  const groq = getGroqApiKey().length > 0;
  return [
    ...buildGeminiCandidates(undefined, false).map((id) => ({ id, vendor: 'Google Gemini' as const, configured: gemini })),
    ...getGroqModels().map((id) => ({ id, vendor: 'Groq' as const, configured: groq })),
  ];
}

/** Questions one reader may ask per day (admins are exempt). */
/** How many of a free reader's daily questions the deep model answers. FREE_DAILY_DEEP_LIMIT, 0 = none. */
export function getFreeDailyDeepLimit(): number {
  const n = Number(process.env.FREE_DAILY_DEEP_LIMIT || 1);
  return Number.isInteger(n) && n >= 0 ? n : 1;
}

export function getFreeDailyAiLimit(): number {
  return Math.max(5, Number(process.env.FREE_DAILY_AI_LIMIT || 15) || 15);
}

export const streamWithFourLayerFallback = streamWithGeminiAndGroqFallback;

// ---------------------------------------------------------------------------
// Gister deep research (2-stage)
// ---------------------------------------------------------------------------

export interface DeepResearchSynthesisOptions {
  question: string;
  evidenceContext: string;
  systemPrompt: string;
  history?: ChatTurn[];
  responseLanguageLabel: string;
  isAdmin?: boolean;
}

export interface DeepResearchSynthesisResult {
  text: string;
  stage1Model: string;
  stage2Model: string;
  usedFallback: boolean;
}

/**
 * OpenRouter calls paid models (Claude / GPT). They are OFF unless
 * `OPENROUTER_ENABLED=true` is set explicitly, so a free beta never incurs cost by accident.
 */
export function getOpenRouterApiKey(): string {
  if ((process.env.OPENROUTER_ENABLED || '').trim().toLowerCase() !== 'true') return '';
  const key = cleanEnvKey(process.env.OPENROUTER_API_KEY);
  if (!key || key.includes('your-')) return '';
  return key;
}

async function callOpenRouter(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  messages: ChatTurn[];
  maxTokens?: number;
  temperature?: number;
}): Promise<string> {
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': process.env.NEXT_PUBLIC_SITE_URL || 'https://funun.ai',
      'X-Title': 'Funoon AI Gister Studio',
    },
    body: JSON.stringify({
      model: params.model,
      messages: [
        { role: 'system', content: params.systemPrompt },
        ...params.messages,
      ],
      temperature: params.temperature ?? 0.1,
      max_tokens: params.maxTokens ?? 6000,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`OpenRouter (${params.model}) HTTP ${response.status}: ${errText.slice(0, 240)}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = (data.choices?.[0]?.message?.content || '').trim();
  if (!text) {
    throw new Error(`OpenRouter (${params.model}) returned an empty response.`);
  }
  return text;
}

/**
 * Two-stage Gister Studio synthesis:
 * Stage 1: Wide Context Extraction with the primary Gemini model.
 * Stage 2: Deep Scholarly Synthesis via OpenRouter (only when enabled) or Gemini.
 */
export async function generateDeepResearchSynthesis(
  options: DeepResearchSynthesisOptions
): Promise<DeepResearchSynthesisResult> {
  const stage1Prompt = `You are Stage 1 of a Classical Fiqh Deep Research Pipeline.
Scan ALL passages in <SOURCES> and extract a structured inventory of every relevant ruling, condition (شروط), exception, Hashiyah note (especially حاشية الشرواني, حاشية ابن قاسم العبادي), and exact verbatim Arabic quote («...») with its [Book, Vol, Page] citation.
Do NOT summarize away details or drop Hashiyah distinctions. Output clean, structured notes for Stage 2 synthesis.`;

  const stage1Extraction = await generateCompletion({
    provider: 'gemini',
    model: getPrimaryGeminiModel(),
    systemPrompt: stage1Prompt,
    messages: [
      {
        role: 'user',
        content: `<SOURCES>\n${options.evidenceContext}\n</SOURCES>\n\n<RESEARCH_QUESTION>\n${options.question}\n</RESEARCH_QUESTION>`,
      },
    ],
    temperature: 0.0,
    maxTokens: 6000,
    isAdmin: options.isAdmin,
    allowGroqFallback: false,
  });

  const stage2Messages: ChatTurn[] = [
    ...(options.history || []).slice(-6),
    {
      role: 'user',
      content: `<STAGE_1_EXTRACTED_EVIDENCE>\n${stage1Extraction.text}\n</STAGE_1_EXTRACTED_EVIDENCE>\n\n<RESEARCH_QUESTION>\n${options.question}\n</RESEARCH_QUESTION>\n\nWrite the complete Gister Deep Research Dossier strictly in **${options.responseLanguageLabel}**, preserving all Arabic quotes verbatim («...») and ending with the Markdown Comparison Matrix.`,
    },
  ];

  const openRouterKey = getOpenRouterApiKey();
  if (openRouterKey) {
    const primary = (process.env.GISTER_PRIMARY_MODEL || '').trim() || 'anthropic/claude-sonnet-4.6';
    const candidates = Array.from(
      new Set([primary, 'openai/gpt-5.4', 'google/gemma-4-31b-it:free'])
    );

    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      try {
        const text = await callOpenRouter({
          apiKey: openRouterKey,
          model: candidate,
          systemPrompt: options.systemPrompt,
          messages: stage2Messages,
          temperature: 0.1,
          maxTokens: 6000,
        });
        return {
          text,
          stage1Model: stage1Extraction.model,
          stage2Model: candidate,
          usedFallback: i > 0,
        };
      } catch {
        // Try next OpenRouter candidate, then fall back to Gemini
      }
    }
  }

  const geminiFallback = await generateCompletion({
    provider: 'gemini',
    model: options.isAdmin ? getDeepGeminiModel() : getPrimaryGeminiModel(),
    systemPrompt: options.systemPrompt,
    messages: stage2Messages,
    temperature: 0.1,
    maxTokens: 6000,
    isAdmin: options.isAdmin,
  });

  return {
    text: geminiFallback.text,
    stage1Model: stage1Extraction.model,
    stage2Model: geminiFallback.model,
    usedFallback: openRouterKey.length > 0,
  };
}
