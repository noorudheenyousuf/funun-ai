// ============================================================================
// FUNUN AI (فنون AI) — Server-Only Multi-Provider AI Router
// Clean 4-Provider Support: Gemini, ChatGPT (OpenAI or Free GitHub Models),
// Claude (Premium), and Groq (Free Llama 3.3 70B).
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
  requiresPremium: boolean;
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
  groq: [
    { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B', tier: 'fast' },
    { id: 'qwen/qwen3-32b', label: 'Qwen 3 32B', tier: 'deep' },
    { id: 'meta-llama/llama-4-scout-17b-16e-instruct', label: 'Llama 4 Scout', tier: 'fast' },
  ],
};

function cleanEnvKey(raw?: string): string {
  return (raw || '').trim().replace(/^["']|["']$/g, '').trim();
}

function getOpenAIConfig(): {
  apiKey: string;
  endpoint: string;
  isGitHubModels: boolean;
} {
  const openaiKey = cleanEnvKey(process.env.OPENAI_API_KEY);
  if (openaiKey) {
    return {
      apiKey: openaiKey,
      endpoint: 'https://api.openai.com/v1/chat/completions',
      isGitHubModels: false,
    };
  }
  // Free GitHub Models fallback for ChatGPT (gpt-4o-mini / gpt-4o)
  const ghToken = cleanEnvKey(process.env.GITHUB_MODELS_TOKEN);
  if (ghToken) {
    return {
      apiKey: ghToken,
      endpoint: 'https://models.github.ai/inference/chat/completions',
      isGitHubModels: true,
    };
  }
  return {
    apiKey: '',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    isGitHubModels: false,
  };
}

function getApiKey(provider: AIProviderKey): string {
  switch (provider) {
    case 'gemini':
      return cleanEnvKey(process.env.GEMINI_API_KEY);
    case 'openai':
      return getOpenAIConfig().apiKey;
    case 'anthropic':
      return cleanEnvKey(process.env.ANTHROPIC_API_KEY);
    case 'groq':
      return cleanEnvKey(process.env.GROQ_API_KEY);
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
      requiresPremium: false,
      defaultModel: PROVIDER_MODELS.gemini[0].id,
      models: PROVIDER_MODELS.gemini,
    },
    {
      key: 'openai',
      label: 'ChatGPT',
      vendor: 'OpenAI',
      configured: isProviderConfigured('openai'),
      requiresPremium: false,
      defaultModel: PROVIDER_MODELS.openai[0].id,
      models: PROVIDER_MODELS.openai,
    },
    {
      key: 'anthropic',
      label: 'Claude',
      vendor: 'Anthropic',
      configured: isProviderConfigured('anthropic'),
      requiresPremium: true,
      defaultModel: PROVIDER_MODELS.anthropic[0].id,
      models: PROVIDER_MODELS.anthropic,
    },
    {
      key: 'groq',
      label: 'Groq',
      vendor: 'Groq',
      configured: isProviderConfigured('groq'),
      requiresPremium: false,
      defaultModel: PROVIDER_MODELS.groq[0].id,
      models: PROVIDER_MODELS.groq,
    },
  ];
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } catch (err) {
      lastErr = err;
      if (attempt === 0 && (err as { name?: string })?.name !== 'AbortError') {
        await new Promise((r) => setTimeout(r, 400));
        continue;
      }
      const cause = (err as { cause?: { code?: string; message?: string } })?.cause;
      const detail = cause?.code || cause?.message;
      const baseMsg = err instanceof Error ? err.message : String(err);
      throw new Error(detail ? `${baseMsg} (${detail})` : baseMsg);
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Network request failed.');
}

async function callGemini(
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
    throw new Error(msg);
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

async function callOpenAICompatible(
  endpoint: string,
  apiKey: string,
  providerLabel: string,
  model: string,
  systemPrompt: string,
  messages: ChatTurn[],
  temperature: number,
  maxTokens: number,
  timeoutMs: number
): Promise<string> {
  const res = await fetchWithTimeout(
    endpoint,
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
    const msg = data.error?.message || `${providerLabel} API returned HTTP ${res.status}`;
    throw new Error(msg);
  }

  const text = (data.choices?.[0]?.message?.content || '').trim();
  if (!text) {
    throw new Error(`${providerLabel} returned an empty response.`);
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
    const msg = data.error?.message || `Claude API returned HTTP ${res.status}`;
    throw new Error(msg);
  }

  const text = (data.content || [])
    .filter((block) => block.type === 'text')
    .map((block) => block.text || '')
    .join('')
    .trim();

  if (!text) {
    throw new Error('Claude returned an empty response.');
  }
  return text;
}

let cachedGroqModel: string | null = null;

async function discoverActiveGroqModel(apiKey: string, timeoutMs: number): Promise<string | null> {
  if (cachedGroqModel) return cachedGroqModel;

  try {
    const res = await fetchWithTimeout(
      'https://api.groq.com/openai/v1/models',
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
      },
      Math.min(timeoutMs, 10_000)
    );
    if (!res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as {
      data?: Array<{ id?: string; active?: boolean }>;
    };

    const ids = (data.data || [])
      .filter((m) => m.id && m.active !== false)
      .map((m) => m.id as string)
      .filter((id) => !/whisper|tts|guard|embed|orpheus|playai|distil/i.test(id));

    if (ids.length === 0) return null;

    // Prefer strongest multilingual/Arabic chat models available on the caller's Groq account
    const priorityPatterns = [
      /qwen.*32b/i,
      /llama-4/i,
      /gpt-oss-120b/i,
      /gpt-oss-20b/i,
      /llama-3\.3/i,
      /llama-3\.1-8b-instant/i,
      /llama/i,
    ];

    for (const pat of priorityPatterns) {
      const found = ids.find((id) => pat.test(id));
      if (found) {
        cachedGroqModel = found;
        return found;
      }
    }

    cachedGroqModel = ids[0];
    return ids[0];
  } catch {
    return null;
  }
}

/**
 * Generates a completion using the selected server-configured AI provider.
 */
export async function generateCompletion(
  options: GenerateCompletionOptions
): Promise<GenerateCompletionResult> {
  const apiKey = getApiKey(options.provider);
  if (!apiKey) {
    const hint =
      options.provider === 'gemini'
        ? 'GEMINI_API_KEY'
        : options.provider === 'openai'
          ? 'GITHUB_MODELS_TOKEN or OPENAI_API_KEY'
          : options.provider === 'groq'
            ? 'GROQ_API_KEY'
            : 'ANTHROPIC_API_KEY';
    throw new Error(
      `${options.provider.toUpperCase()} is not configured yet. Add ${hint} in your server environment variables.`
    );
  }

  let model =
    options.provider === 'groq' && process.env.GROQ_MODEL?.trim()
      ? process.env.GROQ_MODEL.trim()
      : options.provider === 'groq' && cachedGroqModel
        ? cachedGroqModel
        : resolveModel(options.provider, options.model);
  const temperature = options.temperature ?? 0.2;
  const maxTokens = options.maxTokens ?? 2048;
  const timeoutMs = options.timeoutMs ?? 45_000;

  let text: string;
  switch (options.provider) {
    case 'gemini':
      text = await callGemini(
        apiKey,
        model,
        options.systemPrompt,
        options.messages,
        temperature,
        maxTokens,
        timeoutMs
      );
      break;
    case 'openai': {
      const cfg = getOpenAIConfig();
      if (!cfg.isGitHubModels) {
        text = await callOpenAICompatible(
          cfg.endpoint,
          cfg.apiKey,
          'ChatGPT',
          model,
          options.systemPrompt,
          options.messages,
          temperature,
          maxTokens,
          timeoutMs
        );
        break;
      }
      // GitHub Models primary (models.github.ai) with legacy Azure fallback
      const ghModel = model.includes('/') ? model : `openai/${model}`;
      try {
        text = await callOpenAICompatible(
          cfg.endpoint,
          cfg.apiKey,
          'ChatGPT',
          ghModel,
          options.systemPrompt,
          options.messages,
          temperature,
          maxTokens,
          timeoutMs
        );
      } catch {
        text = await callOpenAICompatible(
          'https://models.inference.ai.azure.com/chat/completions',
          cfg.apiKey,
          'ChatGPT',
          model,
          options.systemPrompt,
          options.messages,
          temperature,
          maxTokens,
          timeoutMs
        );
      }
      break;
    }
    case 'groq': {
      try {
        text = await callOpenAICompatible(
          'https://api.groq.com/openai/v1/chat/completions',
          apiKey,
          'Groq',
          model,
          options.systemPrompt,
          options.messages,
          temperature,
          maxTokens,
          timeoutMs
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (/does not exist|not found|decommissioned|access to it/i.test(msg)) {
          cachedGroqModel = null;
          const discovered = await discoverActiveGroqModel(apiKey, timeoutMs);
          if (discovered && discovered !== model) {
            model = discovered;
            text = await callOpenAICompatible(
              'https://api.groq.com/openai/v1/chat/completions',
              apiKey,
              'Groq',
              model,
              options.systemPrompt,
              options.messages,
              temperature,
              maxTokens,
              timeoutMs
            );
            break;
          }
        }
        throw err;
      }
      break;
    }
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

  return { text, provider: options.provider, model };
}
