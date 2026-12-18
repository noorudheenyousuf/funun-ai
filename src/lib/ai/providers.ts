// ============================================================================
// FUNUN AI (فنون AI) — Server-Only Google Gemini AI Engine
// Primary Engine: Google Gemini (`gemini-3.8-flash` -> `gemini-4-hydrogen`)
// Single Fast Backup: Mistral AI (`mistral-small-latest`)
// SECURITY: Never import this module in client components. Keys stay server-only.
// ============================================================================

import { GoogleGenAI } from '@google/genai';
import type { AIProviderKey } from '@/types/database';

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
  provider?: AIProviderKey;
  model?: string;
  systemPrompt: string;
  messages: ChatTurn[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  isAdmin?: boolean;
}

export interface GenerateCompletionResult {
  text: string;
  provider: AIProviderKey;
  model: string;
}

export function getDefaultGeminiModel(): string {
  return (process.env.GEMINI_MODEL || '').trim() || 'gemini-2.5-pro';
}

export function getFlashGeminiModel(): string {
  return (process.env.GEMINI_FLASH_MODEL || '').trim() || 'gemini-2.5-flash';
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
  const hydrogen = getDefaultGeminiModel();
  const flash = getFlashGeminiModel();
  const options: ProviderModelOption[] = [
    { id: flash, label: 'Gemini Flash', tier: 'fast' },
  ];
  if (hydrogen !== flash) {
    options.push({ id: hydrogen, label: 'Gemini 4 Hydrogen', tier: 'deep' });
  }
  return options;
}

function cleanEnvKey(raw?: string): string {
  return (raw || '').trim().replace(/^["']|["']$/g, '').trim();
}

function getGeminiApiKey(isAdmin?: boolean): string {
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
  const models = getGeminiModelOptions();
  const trimmed = (requested || '').trim();
  if (trimmed === 'gemini-2.5-flash') return getFlashGeminiModel();
  if (trimmed === 'gemini-2.5-pro') return getDefaultGeminiModel();
  if (trimmed && models.some((m) => m.id === trimmed)) {
    return trimmed;
  }
  return models[0].id;
}

export function getProviderAvailability(): ProviderInfo[] {
  const models = getGeminiModelOptions();
  return [
    {
      key: 'gemini',
      label: 'Gemini Flash',
      vendor: 'Google',
      configured: isProviderConfigured('gemini'),
      requiresPremium: false,
      defaultModel: models[0].id,
      models,
    },
  ];
}

/**
 * Generates a completion using Google Gemini (`gemini-3.8-flash` or `gemini-4-hydrogen`) via @google/genai.
 */
export async function generateCompletion(
  options: GenerateCompletionOptions
): Promise<GenerateCompletionResult> {
  const apiKey = getGeminiApiKey(options.isAdmin);
  if (!apiKey) {
    throw new Error(
      'GEMINI is not configured yet. Add GEMINI_API_KEY in your server environment variables.'
    );
  }

  const requestedModel = resolveModel('gemini', options.model);
  const temperature = options.temperature ?? 0.0;
  const maxOutputTokens = options.maxTokens ?? 4096;

  const ai = new GoogleGenAI({ apiKey });

  const contents = options.messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const candidates = Array.from(
    new Set([
      requestedModel,
      getFlashGeminiModel(),
      getDefaultGeminiModel(),
      ...getFallbackGeminiModels(),
    ])
  );

  const buildConfig = (modelName: string) => {
    const base: Record<string, unknown> = {
      systemInstruction: options.systemPrompt,
      temperature,
      maxOutputTokens,
    };
    if (modelName.toLowerCase().includes('flash')) {
      base.thinkingConfig = { thinkingBudget: 0 };
    }
    return base;
  };

  const perAttemptTimeout = options.timeoutMs && options.timeoutMs > 0 ? options.timeoutMs : 0;

  let lastErr: unknown;
  for (let i = 0; i < candidates.length; i++) {
    const candidateModel = candidates[i];
    try {
      const callPromise = ai.models.generateContent({
        model: candidateModel,
        contents,
        config: buildConfig(candidateModel),
      });
      const response = perAttemptTimeout
        ? await Promise.race([
            callPromise,
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error(`Gemini timeout (${perAttemptTimeout}ms)`)), perAttemptTimeout)
            ),
          ])
        : await callPromise;

      const text = (response.text || '').trim();
      if (!text) {
        throw new Error('Gemini returned an empty response.');
      }

      return { text, provider: 'gemini', model: candidateModel };
    } catch (err) {
      lastErr = err;
      const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
      const isTransientLoad =
        msg.includes('high demand') ||
        msg.includes('503') ||
        msg.includes('unavailable') ||
        msg.includes('429') ||
        msg.includes('timeout');
      const retryable =
        isTransientLoad ||
        msg.includes('404') ||
        msg.includes('not_found') ||
        msg.includes('no longer available');

      if (!retryable) {
        throw err;
      }
    }
  }

  const rawMsg = lastErr instanceof Error ? lastErr.message : String(lastErr || '');
  if (/503|unavailable|high demand|429/i.test(rawMsg)) {
    throw new Error(
      'AI servers are temporarily busy due to high demand. Please try again in a few seconds.'
    );
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error('Gemini failed to generate a response.');
}

/**
 * Tier 1 Streamer: Strictly Gemini Flash -> Gemini 4 Hydrogen.
 */
export async function* generateCompletionStream(
  options: GenerateCompletionOptions
): AsyncGenerator<{ delta: string; model: string }> {
  const apiKey = getGeminiApiKey(options.isAdmin);
  if (!apiKey) {
    throw new Error(
      'GEMINI is not configured yet. Add GEMINI_API_KEY in your server environment variables.'
    );
  }

  const requestedModel = resolveModel('gemini', options.model);
  const temperature = options.temperature ?? 0.0;
  const maxOutputTokens = options.maxTokens ?? 4096;

  const ai = new GoogleGenAI({ apiKey });
  const contents = options.messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  // Exact Order: 1. Gemini Flash (`gemini-2.5-flash`) -> 2. Gemini Pro (`gemini-2.5-pro`)
  const candidates = Array.from(
    new Set([
      requestedModel,
      getFlashGeminiModel(),
      getDefaultGeminiModel(),
    ])
  ).slice(0, 2);

  let lastErr: unknown;
  for (const candidateModel of candidates) {
    try {
      const config: Record<string, unknown> = {
        systemInstruction: options.systemPrompt,
        temperature,
        maxOutputTokens,
      };
      if (candidateModel.toLowerCase().includes('flash')) {
        config.thinkingConfig = { thinkingBudget: 0 };
      }

      const stream = await ai.models.generateContentStream({
        model: candidateModel,
        contents,
        config,
      });

      let emitted = false;
      for await (const chunk of stream) {
        const delta = chunk.text || '';
        if (delta) {
          emitted = true;
          yield { delta, model: candidateModel };
        }
      }
      if (emitted) return;
      throw new Error('Gemini returned an empty stream.');
    } catch (err) {
      lastErr = err;
      const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
      const retryable =
        msg.includes('high demand') ||
        msg.includes('503') ||
        msg.includes('unavailable') ||
        msg.includes('429') ||
        msg.includes('404') ||
        msg.includes('not_found') ||
        msg.includes('thinking') ||
        msg.includes('empty stream') ||
        msg.includes('no longer available');
      if (!retryable) throw err;
    }
  }

  const rawMsg = lastErr instanceof Error ? lastErr.message : String(lastErr || '');
  if (/503|unavailable|high demand|429/i.test(rawMsg)) {
    throw new Error(
      'Gemini servers are temporarily busy due to high demand.'
    );
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error('Gemini failed to stream a response.');
}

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
      'llama-3.1-8b-instant',
      'llama-3.3-70b-versatile',
    ])
  );
}

function summarizeTierError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err || '');
  const httpMatch = msg.match(/HTTP\s+(\d{3})/i);
  if (httpMatch) return `HTTP ${httpMatch[1]}`;
  if (/503|high demand|unavailable/i.test(msg)) return '503 busy';
  if (/429|quota|rate limit|tpm/i.test(msg)) return '429 rate-limit';
  if (/413|too large|context|tokens/i.test(msg)) return '413 too-large';
  if (/401|403|unauthorized|invalid.*key/i.test(msg)) return '401 auth';
  if (/empty stream|premature/i.test(msg)) return 'interrupted';
  return msg.slice(0, 48) || 'error';
}

function buildContinuationMessages(messages: ChatTurn[], accumulatedText: string): ChatTurn[] {
  return [
    ...messages,
    {
      role: 'user',
      content: `Continue seamlessly from the exact point where the previous assistant response stopped, without repeating what was already written. Previous partial response:\n\n${accumulatedText}`,
    },
  ];
}

async function* streamGroq(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  messages: ChatTurn[];
  temperature?: number;
  maxTokens?: number;
}): AsyncGenerator<{ delta: string; model: string }> {
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: params.model,
      messages: [
        { role: 'system', content: params.systemPrompt },
        ...params.messages,
      ],
      temperature: params.temperature ?? 0.0,
      max_tokens: params.maxTokens ?? 4096,
      stream: true,
    }),
  });

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      `Groq (${params.model}) HTTP ${response.status}: ${errText.slice(0, 240)}`
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let emitted = false;
  let receivedDone = false;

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
          };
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

export interface FourLayerStreamOptions {
  systemPrompt: string;
  geminiMessages: ChatTurn[];
  groqMessages: ChatTurn[];
  requestedModel?: string;
  temperature?: number;
  maxTokens?: number;
  isAdmin?: boolean;
}

/**
 * Clean 2-Provider AI Pipeline (Fast & Real Models Only):
 * 1. Gemini 2.5 Flash (`gemini-2.5-flash`)
 * 2. Gemini 2.5 Pro (`gemini-2.5-pro`)
 * 3. Backup: Groq (`llama-3.1-8b-instant` -> `llama-3.3-70b-versatile`) with Top 3 chunks (< 6,000 TPM)
 * Supports both Case A (pre-output fallback) and Case B (seamless mid-stream continuation).
 */
export async function* streamWithGeminiAndGroqFallback(
  options: FourLayerStreamOptions
): AsyncGenerator<{ delta: string; model: string; provider: string }> {
  const temperature = options.temperature ?? 0.0;
  const maxTokens = options.maxTokens ?? 4096;
  let accumulatedText = '';
  let lastErr: unknown = null;
  const diagnostics: string[] = [];

  // Step 1 & 2: Gemini 2.5 Flash -> Gemini 2.5 Pro
  try {
    const geminiStream = generateCompletionStream({
      provider: 'gemini',
      model: options.requestedModel,
      systemPrompt: options.systemPrompt,
      messages: options.geminiMessages,
      temperature,
      maxTokens,
      isAdmin: options.isAdmin,
    });
    for await (const part of geminiStream) {
      accumulatedText += part.delta;
      yield { delta: part.delta, model: part.model, provider: 'gemini' };
    }
    if (accumulatedText.length > 0) return;
  } catch (err) {
    lastErr = err;
    diagnostics.push(`Gemini: ${summarizeTierError(err)}`);
    console.error('[AI Fallback] Gemini (Flash/Pro) failed:', err instanceof Error ? err.message : err);
  }

  // Step 3: Groq Backup (Top 3 chunks trimmed under 6,000 TPM)
  const groqKey = getGroqApiKey();
  if (groqKey) {
    for (const groqModel of getGroqModels()) {
      const messagesForGroq =
        accumulatedText.length > 0
          ? buildContinuationMessages(options.groqMessages, accumulatedText)
          : options.groqMessages;
      try {
        const groqStream = streamGroq({
          apiKey: groqKey,
          model: groqModel,
          systemPrompt: options.systemPrompt,
          messages: messagesForGroq,
          temperature,
          maxTokens,
        });
        for await (const part of groqStream) {
          accumulatedText += part.delta;
          yield { delta: part.delta, model: part.model, provider: 'groq' };
        }
        if (accumulatedText.length > 0) return;
      } catch (err) {
        lastErr = err;
        diagnostics.push(`Groq(${groqModel}): ${summarizeTierError(err)}`);
        console.error(`[AI Fallback] Groq (${groqModel}) failed:`, err instanceof Error ? err.message : err);
      }
    }
  } else {
    diagnostics.push('Groq: no key configured');
  }

  const rawMsg = lastErr instanceof Error ? lastErr.message : String(lastErr || '');
  console.error('[AI Fallback] All steps failed:', diagnostics.join(' | '), rawMsg);
  const summary = diagnostics.length > 0 ? ` (${diagnostics.join(' | ')})` : '';
  throw new Error(
    `AI servers are temporarily busy. Please tap Retry in a few seconds.${summary}`
  );
}

export const streamWithFourLayerFallback = streamWithGeminiAndGroqFallback;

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

function getOpenRouterApiKey(): string {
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
      'X-Title': 'Funun AI Gister Studio',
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
 * Stage 1: Wide Context Extraction with Gemini Flash across 30-35 chunks.
 * Stage 2: Deep Scholarly Synthesis via OpenRouter (or Gemini Hydrogen fallback).
 */
export async function generateDeepResearchSynthesis(
  options: DeepResearchSynthesisOptions
): Promise<DeepResearchSynthesisResult> {
  const stage1Prompt = `You are Stage 1 of a Classical Fiqh Deep Research Pipeline.
Scan ALL passages in <SOURCES> and extract a structured inventory of every relevant ruling, condition (شروط), exception, Hashiyah note (especially حاشية الشرواني, حاشية ابن قاسم العبادي), and exact verbatim Arabic quote («...») with its [Book, Vol, Page] citation.
Do NOT summarize away details or drop Hashiyah distinctions. Output clean, structured notes for Stage 2 synthesis.`;

  const stage1Extraction = await generateCompletion({
    provider: 'gemini',
    model: getFlashGeminiModel(),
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
        // Try next OpenRouter candidate, then fall back to Gemini Hydrogen
      }
    }
  }

  const geminiFallback = await generateCompletion({
    provider: 'gemini',
    model: getDefaultGeminiModel(),
    systemPrompt: options.systemPrompt,
    messages: stage2Messages,
    temperature: 0.1,
    maxTokens: 6000,
  });

  return {
    text: geminiFallback.text,
    stage1Model: stage1Extraction.model,
    stage2Model: geminiFallback.model,
    usedFallback: true,
  };
}