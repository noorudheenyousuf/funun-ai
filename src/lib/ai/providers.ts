// ============================================================================
// FUNUN AI (فنون AI) — Server-Only Google Gemini AI Engine
// Sole AI Engine: Google Gemini (`gemini-4-hydrogen` + `gemini-2.5-flash`) via @google/genai.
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
}

export interface GenerateCompletionResult {
  text: string;
  provider: AIProviderKey;
  model: string;
}

export function getDefaultGeminiModel(): string {
  return (process.env.GEMINI_MODEL || '').trim() || 'gemini-4-hydrogen';
}

export function getFlashGeminiModel(): string {
  return (process.env.GEMINI_FLASH_MODEL || '').trim() || 'gemini-3.8-flash';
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

function getGeminiApiKey(): string {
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
 * Generates a completion using Google Gemini (`gemini-4-hydrogen` or `gemini-2.5-flash`) via @google/genai.
 */
export async function generateCompletion(
  options: GenerateCompletionOptions
): Promise<GenerateCompletionResult> {
  const apiKey = getGeminiApiKey();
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
      ...getFallbackGeminiModels(),
      getDefaultGeminiModel(),
      'gemini-3.8-flash',
      'gemini-4-hydrogen',
    ])
  );

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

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

  let lastErr: unknown;
  for (let i = 0; i < candidates.length; i++) {
    const candidateModel = candidates[i];
    const maxAttempts = i === 0 ? 2 : 1;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model: candidateModel,
          contents,
          config: buildConfig(candidateModel),
        });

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
          msg.includes('429');
        const retryable =
          isTransientLoad ||
          msg.includes('404') ||
          msg.includes('not_found') ||
          msg.includes('no longer available');

        if (!retryable) {
          throw err;
        }
        if (isTransientLoad && attempt < maxAttempts) {
          await sleep(1200);
          continue;
        }
        break;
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
 * Streams a completion in real time using Google Gemini (`generateContentStream`).
 */
export async function* generateCompletionStream(
  options: GenerateCompletionOptions
): AsyncGenerator<{ delta: string; model: string }> {
  const apiKey = getGeminiApiKey();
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
      ...getFallbackGeminiModels(),
      getDefaultGeminiModel(),
      'gemini-3.8-flash',
      'gemini-4-hydrogen',
    ])
  );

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
        msg.includes('no longer available');
      if (!retryable) throw err;
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error('Gemini failed to stream a response.');
}
