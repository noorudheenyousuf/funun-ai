import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { prepareScholarlyRagPrompt } from '@/lib/ai/rag';
import {
  getOpenRouterApiKey,
  streamWithGeminiAndGroqFallback,
  type ChatTurn,
} from '@/lib/ai/providers';
import {
  assertPremiumModelAllowed,
  clampNotebookMaxTokens,
  consumeNotebookQuotaOrThrow,
  isUserPremium,
  SafetyGuardError,
  type NotebookModelChoice,
} from '@/lib/ai/safety';

export const maxDuration = 60;

interface RouteContext {
  params: Promise<{ id: string }>;
}

const OPENROUTER_MODEL_BY_CHOICE: Record<'claude' | 'chatgpt', string> = {
  claude: 'anthropic/claude-sonnet-4.6',
  chatgpt: 'openai/gpt-5.4',
};

async function* streamOpenRouter(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  messages: ChatTurn[];
  maxTokens: number;
}): AsyncGenerator<string> {
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': process.env.NEXT_PUBLIC_SITE_URL || 'https://funun.ai',
      'X-Title': 'Funun AI LLM Notebook',
    },
    body: JSON.stringify({
      model: params.model,
      messages: [
        { role: 'system', content: params.systemPrompt },
        ...params.messages,
      ],
      temperature: 0.1,
      max_tokens: params.maxTokens,
      stream: true,
    }),
  });

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => '');
    throw new Error(`OpenRouter (${params.model}) HTTP ${response.status}: ${errText.slice(0, 200)}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      try {
        const parsed = JSON.parse(payload) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const delta = parsed.choices?.[0]?.delta?.content || '';
        if (delta) yield delta;
      } catch {
        // Ignore partial SSE chunk
      }
    }
  }
}

export async function POST(request: Request, context: RouteContext) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return Response.json({ error: 'Supabase is not configured yet.' }, { status: 503 });
  }
  if (!ctx.user) {
    return Response.json({ error: 'Authentication required.' }, { status: 401 });
  }

  let body: {
    question?: string;
    modelChoice?: NotebookModelChoice;
    outputLanguage?: 'ml' | 'ar' | 'en';
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const question = (body.question || '').trim();
  if (question.length < 2 || question.length > 2000) {
    return Response.json(
      { error: 'Please enter a question between 2 and 2,000 characters.' },
      { status: 400 }
    );
  }

  const modelChoice: NotebookModelChoice =
    body.modelChoice === 'claude' || body.modelChoice === 'chatgpt' ? body.modelChoice : 'gemini';

  // Server-side Premium Model Gate
  try {
    assertPremiumModelAllowed(ctx, modelChoice);
  } catch (err) {
    if (err instanceof SafetyGuardError) {
      return Response.json({ error: err.message, code: err.code }, { status: err.status });
    }
    throw err;
  }

  const { id: notebookId } = await context.params;
  const supabase = await createServerSupabaseClient();

  const [{ data: notebook, error: nbErr }, { data: sources }, { data: pastMessages }] =
    await Promise.all([
      supabase
        .from('notebooks')
        .select('*')
        .eq('id', notebookId)
        .eq('user_id', ctx.user.id)
        .maybeSingle(),
      supabase
        .from('notebook_sources')
        .select('book_id')
        .eq('notebook_id', notebookId)
        .eq('user_id', ctx.user.id),
      supabase
        .from('notebook_messages')
        .select('role, content')
        .eq('notebook_id', notebookId)
        .eq('user_id', ctx.user.id)
        .order('created_at', { ascending: false })
        .limit(8),
    ]);

  if (nbErr || !notebook) {
    return Response.json({ error: 'Notebook not found.' }, { status: 404 });
  }

  const bookIds = Array.from(new Set((sources || []).map((s) => s.book_id).filter(Boolean)));
  if (bookIds.length === 0) {
    return Response.json(
      { error: 'Please select at least 1 book and press Start before chatting.' },
      { status: 400 }
    );
  }

  // Rate limit + Monthly Zero-Loss Quota check
  if (!ctx.isAdmin) {
    const { data: rlOk } = await supabase.rpc('consume_rate_limit', {
      p_scope: 'notebook_chat',
      p_limit: 8,
      p_window_seconds: 60,
    });
    if (rlOk === false) {
      return Response.json(
        { error: 'Rate limit exceeded. Please wait a minute before sending another message.' },
        { status: 429 }
      );
    }
  }

  let quotaResult;
  try {
    quotaResult = await consumeNotebookQuotaOrThrow(supabase, ctx, modelChoice !== 'gemini');
  } catch (err) {
    if (err instanceof SafetyGuardError) {
      return Response.json({ error: err.message, code: err.code }, { status: err.status });
    }
    throw err;
  }

  const history: ChatTurn[] = Array.isArray(pastMessages)
    ? [...pastMessages].reverse().map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      }))
    : [];

  // Persist user message
  await supabase.from('notebook_messages').insert({
    notebook_id: notebookId,
    user_id: ctx.user.id,
    role: 'user',
    content: question,
    model_used: modelChoice,
  });

  const outputLang = body.outputLanguage || notebook.output_language || 'ml';
  const langInstruction =
    outputLang === 'ar'
      ? 'Respond in Arabic.'
      : outputLang === 'en'
        ? 'Respond in English.'
        : 'Respond in Malayalam (retaining verbatim Arabic quotes with harakat).';

  const maxTokens = clampNotebookMaxTokens(3000);
  // Paid OpenRouter models are only used when OPENROUTER_ENABLED=true
  const openRouterKey = getOpenRouterApiKey();

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const sendEvent = (payload: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };

      let fullText = '';
      let usedModel: string = modelChoice;

      try {
        // Retrieve strictly from selected books only (inside stream so SSE starts immediately)
        const prepared = await prepareScholarlyRagPrompt({
          supabase,
          question,
          provider: 'gemini',
          scope: 'selected_books',
          bookIds,
          history,
          isAdmin: ctx.isAdmin,
        });

        sendEvent({
          type: 'meta',
          citations: prepared.citations,
          quota: quotaResult,
          isPremium: isUserPremium(ctx),
        });

        const systemPrompt = `${prepared.systemPrompt}\n\nOUTPUT LANGUAGE OVERRIDE: ${langInstruction}\nStrict Rule: Answer ONLY using the selected notebook books in <SOURCES>. Include exact [Book Title, ج: X، ص: Y] citations.`;

        if ((modelChoice === 'claude' || modelChoice === 'chatgpt') && openRouterKey) {
          const targetOpenRouterModel = OPENROUTER_MODEL_BY_CHOICE[modelChoice];
          usedModel = targetOpenRouterModel;
          for await (const delta of streamOpenRouter({
            apiKey: openRouterKey,
            model: targetOpenRouterModel,
            systemPrompt,
            messages: prepared.messages,
            maxTokens,
          })) {
            fullText += delta;
            sendEvent({ type: 'delta', delta, model: usedModel });
          }
        } else {
          for await (const chunk of streamWithGeminiAndGroqFallback({
            requestedModel: prepared.targetModel,
            systemPrompt,
            geminiMessages: prepared.messages,
            groqMessages: prepared.groqMessages,
            temperature: 0.0,
            maxTokens,
            isAdmin: ctx.isAdmin,
          })) {
            usedModel = chunk.model;
            fullText += chunk.delta;
            sendEvent({ type: 'delta', delta: chunk.delta, model: usedModel });
          }
        }

        const { data: savedMsg } = await supabase
          .from('notebook_messages')
          .insert({
            notebook_id: notebookId,
            user_id: ctx.user!.id,
            role: 'assistant',
            content: fullText,
            model_used: usedModel,
            citations: prepared.citations.slice(0, 15),
          })
          .select('id')
          .single();

        await supabase
          .from('notebooks')
          .update({ updated_at: new Date().toISOString() })
          .eq('id', notebookId)
          .eq('user_id', ctx.user!.id);

        sendEvent({
          type: 'done',
          messageId: savedMsg?.id || null,
          model: usedModel,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Streaming failed.';
        sendEvent({ type: 'error', error: msg });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
