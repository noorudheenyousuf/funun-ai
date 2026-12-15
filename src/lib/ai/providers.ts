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
  isAdmin?: boolean;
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
 * Generates a completion using Google Gemini (`gemini-4-hydrogen` or `gemini-2.5-flash`) via @google/genai.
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
      ...getFallbackGeminiModels(),
      getDefaultGeminiModel(),
      'gemini-3.8-flash',
      'gemini-4-hydrogen',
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
 * Streams a completion in real time using Google Gemini (`generateContentStream`).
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

  // Emergency OpenRouter fallback if all Gemini candidates are busy/unavailable
  const openRouterKey = getOpenRouterApiKey();
  if (openRouterKey) {
    try {
      const text = await callOpenRouter({
        apiKey: openRouterKey,
        model: 'google/gemma-4-31b-it:free',
        systemPrompt: options.systemPrompt,
        messages: options.messages,
        temperature,
        maxTokens: maxOutputTokens,
      });
      if (text) {
        yield { delta: text, model: 'google/gemma-4-31b-it:free' };
        return;
      }
    } catch {
      // Fall through to clean friendly error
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
    : new Error('Gemini failed to stream a response.');
}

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
