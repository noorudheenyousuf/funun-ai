// Server-only: the standard answer of a paid plan, written by Claude Haiku.
// SECURITY: never import this module in client components.

import Anthropic from '@anthropic-ai/sdk';
import { anthropicKey } from './tier';
import { startUsageCall } from './usage';

export function getClaudeModel(): string {
  return (process.env.ANTHROPIC_ANSWER_MODEL || '').trim() || 'claude-haiku-5-5';
}

/** Silence after which the answer is handed to the backup model. */
const IDLE_TIMEOUT_MS = 30_000;
/** Thinking counts against max_tokens, so it gets room of its own. */
const THINKING_ROOM = 4_000;

export async function* streamClaude(params: {
  systemPrompt: string;
  messages: { role: 'user' | 'assistant'; content: string }[];
  maxTokens?: number;
}): AsyncGenerator<{ delta: string; model: string }> {
  const model = getClaudeModel();
  const client = new Anthropic({ apiKey: anthropicKey(), maxRetries: 1 });
  // The API wants the first turn to be the user's
  const first = params.messages.findIndex((m) => m.role === 'user');
  const messages = params.messages.slice(Math.max(first, 0)).filter((m) => m.content.trim());

  const controller = new AbortController();
  let timer = setTimeout(() => controller.abort(), IDLE_TIMEOUT_MS);
  const reportUsage = startUsageCall(model);
  const tokens = { input: 0, cached: 0, output: 0 };
  let emitted = false;

  try {
    const stream = client.messages.stream(
      {
        model,
        max_tokens: (params.maxTokens ?? 4096) + THINKING_ROOM,
        thinking: { type: 'adaptive' },
        output_config: { effort: 'medium' },
        system: params.systemPrompt,
        messages,
      },
      { signal: controller.signal }
    );
    for await (const event of stream) {
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(), IDLE_TIMEOUT_MS);
      if (event.type === 'message_start') {
        const u = event.message.usage;
        tokens.cached = u.cache_read_input_tokens || 0;
        tokens.input = u.input_tokens + tokens.cached + (u.cache_creation_input_tokens || 0);
        reportUsage({ ...tokens });
      } else if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        emitted = true;
        yield { delta: event.delta.text, model };
      } else if (event.type === 'message_delta') {
        tokens.output = event.usage.output_tokens;
        reportUsage({ ...tokens });
        if (event.delta.stop_reason === 'refusal') throw new Error('Claude declined to answer.');
      }
    }
    if (!emitted) throw new Error('Claude returned an empty stream.');
  } finally {
    clearTimeout(timer);
  }
}
