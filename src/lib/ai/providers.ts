// ============================================================================
// FUNUN AI (فنون AI) — Server-Only Multi-Provider AI Router
// Supports Google Gemini, OpenAI ChatGPT, and Anthropic Claude via native fetch.
// SECURITY: Never import this module in client components. Keys stay server-only.
// ============================================================================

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
  defaultModel: string;
  models: ProviderModelOption[];
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface GenerateCompletionOptions {
  provider: AIProviderKey;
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

const PROVIDER_MODELS: Record<AIProviderKey, ProviderModelOption[]> = {
  gemini: [
    { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', tier: 'fast' },
    { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite', tier: 'fast' },
    { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', tier: 'deep' },
  ],
  openai: [
    { id: 'gpt-4o-mini', label: 'GPT-4o Mini', tier: 'fast' },
    { id: 'gpt-4o', label: 'GPT-4o', tier: 'deep' },
  ],
  anthropic: [
    { id: 'claude-3-5-haiku-latest', label: 'Claude 3.5 Haiku', tier: 'fast' },
    { id: 'claude-3-7-sonnet-latest', label: 'Claude 3.7 Sonnet', tier: 'deep' },
  ],
};

function getApiKey(provider: AIProviderKey): string {
  switch (provider) {
    case 'gemini':
      return (process.env.GEMINI_API_KEY || '').trim();
    case 'openai':
      return (process.env.OPENAI_API_KEY || '').trim();
    case 'anthropic':
      return (process.env.ANTHROPIC_API_KEY || '').trim();
  }
}

export function isProviderConfigured(provider: AIProviderKey): boolean {
  return getApiKey(provider).length > 0;
}

export function resolveModel(provider: AIProviderKey, requested?: string): string {
  const list = PROVIDER_MODELS[provider];
  if (requested && list.some((m) => m.id === requested)) {
    return requested;
  }
  return list[0].id;
}

export function getProviderAvailability(): ProviderInfo[] {
  return [
    {
      key: 'gemini',
      label: 'Gemini',
      vendor: 'Google',
      configured: isProviderConfigured('gemini'),
      defaultModel: PROVIDER_MODELS.gemini[0].id,
      models: PROVIDER_MODELS.gemini,
    },
    {
      key: 'openai',
      label: 'ChatGPT',
      vendor: 'OpenAI',
      configured: isProviderConfigured('openai'),
      defaultModel: PROVIDER_MODELS.openai[0].id,
      models: PROVIDER_MODELS.openai,
    },
    {
      key: 'anthropic',
      label: 'Claude',
      vendor: 'Anthropic',
      configured: isProviderConfigured('anthropic'),
      defaultModel: PROVIDER_MODELS.anthropic[0].id,
      models: PROVIDER_MODELS.anthropic,
    },
  ];
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

const GEMINI_FALLBACK_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
];

function isTransientGeminiError(status: number, message: string): boolean {
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const lower = message.toLowerCase();
  return (
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('unavailable') ||
    lower.includes('temporarily') ||
    lower.includes('rate limit')
  );
}

async function callGeminiOnce(
  apiKey: string,
  model: string,
  systemPrompt: string,
  messages: ChatTurn[],
  temperature: number,
  maxTokens: number,
  timeoutMs: number
): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const contents = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: {
          temperature,
          maxOutputTokens: maxTokens,
        },
      }),
    },
    timeoutMs
  );

  const data = (await res.json().catch(() => ({}))) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    error?: { message?: string; status?: string };
  };

  if (!res.ok) {
    const msg = data.error?.message || `Gemini API returned HTTP ${res.status}`;
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  const text = (data.candidates?.[0]?.content?.parts || [])
    .map((p) => p.text || '')
    .join('')
    .trim();

  if (!text) {
    throw new Error('Gemini returned an empty response.');
  }

  return text;
}

async function callGemini(
  apiKey: string,
  model: string,
  systemPrompt: string,
  messages: ChatTurn[],
  temperature: number,
  maxTokens: number,
  timeoutMs: number
): Promise<{ text: string; model: string }> {
  const candidates = Array.from(new Set([model, ...GEMINI_FALLBACK_MODELS]));
  let lastError: unknown;

  for (let idx = 0; idx < candidates.length; idx++) {
    const candidateModel = candidates[idx];
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const text = await callGeminiOnce(
          apiKey,
          candidateModel,
          systemPrompt,
          messages,
          temperature,
          maxTokens,
          timeoutMs
        );
        return { text, model: candidateModel };
      } catch (err) {
        lastError = err;
        const status = (err as { status?: number })?.status ?? 0;
        const msg = err instanceof Error ? err.message : String(err);
        const transient = isTransientGeminiError(status, msg) || status === 404;

        if (!transient) {
          throw err;
        }
        // Brief backoff before retrying same model once, then move to fallback model
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 500));
        }
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Gemini service is temporarily busy. Please try again.');
}

async function callOpenAI(
  apiKey: string,
  model: string,
  systemPrompt: string,
  messages: ChatTurn[],
  temperature: number,
  maxTokens: number,
  timeoutMs: number
): Promise<string> {
  const res = await fetchWithTimeout(
    'https://api.openai.com/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature,
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: systemPrompt },
          ...messages.map((m) => ({ role: m.role, content: m.content })),
        ],
      }),
    },
    timeoutMs
  );

  const data = (await res.json().catch(() => ({}))) as {
    choices?: Array<{ message?: { content?: string } }>;
    error?: { message?: string };
  };

  if (!res.ok) {
    const msg = data.error?.message || `OpenAI API returned HTTP ${res.status}`;
    throw new Error(msg);
  }

  const text = (data.choices?.[0]?.message?.content || '').trim();
  if (!text) {
    throw new Error('OpenAI returned an empty response.');
  }
  return text;
}

async function callAnthropic(
  apiKey: string,
  model: string,
  systemPrompt: string,
  messages: ChatTurn[],
  temperature: number,
  maxTokens: number,
  timeoutMs: number
): Promise<string> {
  const res = await fetchWithTimeout(
    'https://api.anthropic.com/v1/messages',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        temperature,
        system: systemPrompt,
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
      }),
    },
    timeoutMs
  );

  const data = (await res.json().catch(() => ({}))) as {
    content?: Array<{ type?: string; text?: string }>;
    error?: { message?: string };
  };

  if (!res.ok) {
    const msg = data.error?.message || `Anthropic API returned HTTP ${res.status}`;
    throw new Error(msg);
  }

  const text = (data.content || [])
    .filter((block) => block.type === 'text')
    .map((block) => block.text || '')
    .join('')
    .trim();

  if (!text) {
    throw new Error('Anthropic returned an empty response.');
  }
  return text;
}

/**
 * Generates a completion using the selected server-configured AI provider.
 */
export async function generateCompletion(
  options: GenerateCompletionOptions
): Promise<GenerateCompletionResult> {
  const apiKey = getApiKey(options.provider);
  if (!apiKey) {
    const envVarName =
      options.provider === 'gemini'
        ? 'GEMINI_API_KEY'
        : options.provider === 'openai'
          ? 'OPENAI_API_KEY'
          : 'ANTHROPIC_API_KEY';
    throw new Error(
      `${options.provider.toUpperCase()} is not configured yet. Add ${envVarName} to your server environment variables.`
    );
  }

  const model = resolveModel(options.provider, options.model);
  const temperature = options.temperature ?? 0.2;
  const maxTokens = options.maxTokens ?? 2048;
  const timeoutMs = options.timeoutMs ?? 45_000;

  let text: string;
  let usedModel = model;
  switch (options.provider) {
    case 'gemini': {
      const result = await callGemini(
        apiKey,
        model,
        options.systemPrompt,
        options.messages,
        temperature,
        maxTokens,
        timeoutMs
      );
      text = result.text;
      usedModel = result.model;
      break;
    }
    case 'openai':
      text = await callOpenAI(
        apiKey,
        model,
        options.systemPrompt,
        options.messages,
        temperature,
        maxTokens,
        timeoutMs
      );
      break;
    case 'anthropic':
      text = await callAnthropic(
        apiKey,
        model,
        options.systemPrompt,
        options.messages,
        temperature,
        maxTokens,
        timeoutMs
      );
      break;
  }

  return { text, provider: options.provider, model: usedModel };
}
