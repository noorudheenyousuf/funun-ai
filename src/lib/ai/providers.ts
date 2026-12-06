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
  return (process.env.GEMINI_FLASH_MODEL || '').trim() || 'gemini-3.5-flash-lite';
}

export function getGeminiModelOptions(): ProviderModelOption[] {
  const hydrogen = getDefaultGeminiModel();
  const flash = getFlashGeminiModel();
  const options: ProviderModelOption[] = [
    { id: hydrogen, label: 'Gemini 4 Hydrogen', tier: 'deep' },
  ];
  if (flash !== hydrogen) {
    options.push({ id: flash, label: 'Gemini Flash', tier: 'fast' });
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
      label: 'Gemini 4 Hydrogen',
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
  const temperature = options.temperature ?? 0.2;
  const maxOutputTokens = options.maxTokens ?? 4096;

  const ai = new GoogleGenAI({ apiKey });

  const contents = options.messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const candidates = Array.from(
    new Set([
      requestedModel,
      'gemini-3.5-flash-lite',
      'gemini-3.8-flash',
      getDefaultGeminiModel(),
    ])
  );

  let lastErr: unknown;
  for (const candidateModel of candidates) {
    try {
      const response = await ai.models.generateContent({
        model: candidateModel,
        contents,
        config: {
          systemInstruction: options.systemPrompt,
          temperature,
          maxOutputTokens,
        },
      });

      const text = (response.text || '').trim();
      if (!text) {
        throw new Error('Gemini returned an empty response.');
      }

      return { text, provider: 'gemini', model: candidateModel };
    } catch (err) {
      lastErr = err;
      const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
      const retryable =
        msg.includes('404') ||
        msg.includes('not_found') ||
        msg.includes('no longer available') ||
        msg.includes('high demand') ||
        msg.includes('503') ||
        msg.includes('unavailable') ||
        msg.includes('429');
      if (!retryable) {
        throw err;
      }
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error('Gemini failed to generate a response.');
}
