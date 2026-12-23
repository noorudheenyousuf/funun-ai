import { NextResponse, after } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import {
  BETA_DAY_USED_MESSAGE,
  BETA_QUOTA_MESSAGE,
  aiNotOpenResponse,
  getAiAccess,
} from '@/lib/ai/access';
import { consumeBetaQuestion, pacificDay, refundBetaQuestion } from '@/lib/ai/beta';
import { runWithBetaKey } from '@/lib/ai/keys';
import { aiPausedResponse } from '@/lib/ai/pause';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { UsageCollector, collectUsage, saveAiUsage } from '@/lib/ai/usage';
import { extractQuotesByRef, findFirstQuoteRange } from '@/lib/arabic/quoteMatch';
import { getFreeDailyAiLimit, resolveModel, type ChatTurn } from '@/lib/ai/providers';
import { runScholarlyRag, runScholarlyRagStream } from '@/lib/ai/rag';
import { findUnsupportedNames, unsupportedNamesNote } from '@/lib/ai/nameGuard';
import type { AIProviderKey } from '@/types/database';

export const maxDuration = 60;

interface ResearchChatBody {
  question?: string;
  conversationId?: string | null;
  provider?: AIProviderKey;
  model?: string;
  responseLength?: 'short' | 'medium' | 'long';
  scope?: 'all' | 'category' | 'book' | 'selected_books';
  categoryIds?: string[];
  bookIds?: string[];
  stream?: boolean;
  /** Re-asking an already saved question: reuse its saved row instead of adding a duplicate. */
  retry?: boolean;
  /** Old answer being replaced by this retry (deleted so the chat keeps one answer). */
  replaceMessageId?: string;
}

function normalizeProvider(_raw?: string): AIProviderKey {
  return 'gemini';
}

function normalizeScope(raw?: string): 'all' | 'category' | 'book' | 'selected_books' {
  if (raw === 'category' || raw === 'book' || raw === 'selected_books') return raw;
  return 'all';
}

const MAX_SAVED_CONVERSATIONS_PER_USER = 30;

const STORED_WINDOW_CHARS = 1400;

/**
 * Strips heavy fields before saving. With the final answer, each cited passage is cut to a window
 * around the quote the answer used (so the red highlight still works after reload) and uncited
 * passages are kept short: reopening a chat stays fast. Without the answer (the live `meta` event)
 * the full passage is kept so the preview works while streaming.
 */
function compactCitationsForStorage<
  T extends { raw_original_text?: string; original_arabic_passage?: string }
>(citations: T[], answer?: string): Array<Omit<T, 'raw_original_text'>> {
  const quotes = answer ? extractQuotesByRef(answer) : null;
  return (citations || []).map((c, i) => {
    const { raw_original_text: _omitted, ...rest } = c;
    const full = rest.original_arabic_passage || '';
    if (!quotes) return { ...rest, original_arabic_passage: full.slice(0, 3500) };
    const cited = quotes.has(i + 1) || answer!.includes(`[${i + 1}]`);
    if (!cited) return { ...rest, original_arabic_passage: full.slice(0, 300) };
    if (full.length <= STORED_WINDOW_CHARS) return { ...rest, original_arabic_passage: full };
    const range = findFirstQuoteRange(full, quotes.get(i + 1) || []);
    const start = range ? Math.max(0, range[0] - 400) : 0;
    const end = Math.min(full.length, start + STORED_WINDOW_CHARS);
    const text = `${start > 0 ? '…' : ''}${full.slice(start, Math.max(end, range ? range[1] + 100 : end))}${end < full.length ? '…' : ''}`;
    return { ...rest, original_arabic_passage: text };
  });
}

/**
 * Removes reference numbers like [7] that point to a passage that was never retrieved,
 * so the reader never gets a dead or wrong reference badge.
 */
function stripInvalidRefNumbers(text: string, max: number): string {
  return text
    .replace(/\[(\d+(?:\s*[,،]\s*\d+)*)\]/g, (full, list: string) => {
      const kept = list
        .split(/[,،]/)
        .map((x) => Number.parseInt(x.trim(), 10))
        .filter((n) => !Number.isNaN(n) && n >= 1 && n <= max);
      return kept.length > 0 ? kept.map((n) => `[${n}]`).join('') : '';
    })
    .replace(/[ \t]{2,}/g, ' ');
}

/**
 * POST /api/v1/research/chat
 * Runs the shared Zero-Hallucination Scholarly RAG pipeline across Gemini, ChatGPT, or Claude.
 * Admins bypass rate limits and context restrictions; standard users have quota protection.
 */
export async function POST(request: Request) {
  const startedAt = Date.now();
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return NextResponse.json({ error: 'Supabase is not configured yet.' }, { status: 503 });
  }
  if (!ctx.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  let body: ResearchChatBody;
  try {
    body = (await request.json()) as ResearchChatBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const question = (body.question || '').trim();
  if (question.length < 2 || question.length > 2000) {
    return NextResponse.json(
      { error: 'Please enter a scholarly question between 2 and 2,000 characters.' },
      { status: 400 }
    );
  }

  const provider = normalizeProvider(body.provider);
  const model = resolveModel(provider, body.model);
  const scope = normalizeScope(body.scope);
  const categoryIds = Array.isArray(body.categoryIds) ? body.categoryIds.filter(Boolean) : [];
  const bookIds = Array.isArray(body.bookIds) ? body.bookIds.filter(Boolean) : [];
  const scopeFilterIds =
    scope === 'category' ? categoryIds : scope === 'selected_books' || scope === 'book' ? bookIds : [];

  const supabase = await createServerSupabaseClient();

  const stopped = await aiPausedResponse(ctx);
  if (stopped) return stopped;
  const access = await getAiAccess(ctx);
  if (!access) return aiNotOpenResponse();
  const betaDay = pacificDay();

  // Rate limit & daily quota apply ONLY to standard users; Admins have zero restrictions
  if (!ctx.isAdmin) {
    const { data: allowed } = await supabase.rpc('consume_rate_limit', {
      p_scope: 'ai_chat',
      p_limit: 15,
      p_window_seconds: 60,
    });

    if (allowed === false) {
      return NextResponse.json(
        { error: 'Rate limit exceeded. Please wait a minute before asking another AI question.' },
        { status: 429 }
      );
    }

    if (access === 'beta' && !(await consumeBetaQuestion(ctx.user.id, betaDay))) {
      return NextResponse.json({ error: BETA_DAY_USED_MESSAGE }, { status: 429 });
    }
  }

  if (access === 'paid') {
    const dailyLimit = getFreeDailyAiLimit();
    const { data: dailyAllowed } = await supabase.rpc('consume_rate_limit', {
      p_scope: 'ai_chat_daily',
      p_limit: dailyLimit,
      p_window_seconds: 86400,
    });

    if (dailyAllowed === false) {
      return NextResponse.json(
        {
          error: `Daily free AI research limit (${dailyLimit} queries/day) reached. Please try again tomorrow.`,
        },
        { status: 429 }
      );
    }
  }

  // Create or verify existing conversation
  let conversationId = (body.conversationId || '').trim() || null;
  let conversationTitle = question.slice(0, 90);
  let history: ChatTurn[] = [];
  const previouslyCitedKeys = new Set<string>();

  if (conversationId) {
    const [{ data: existingConv, error: convErr }, { data: pastMessages }] = await Promise.all([
      supabase
        .from('conversations')
        .select('id, title')
        .eq('id', conversationId)
        .eq('user_id', ctx.user.id)
        .maybeSingle(),
      supabase
        .from('messages')
        .select('role, content, citations')
        .eq('conversation_id', conversationId)
        .in('role', ['user', 'assistant'])
        .order('created_at', { ascending: false })
        .limit(12),
    ]);

    if (convErr || !existingConv) {
      return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 });
    }
    conversationTitle = existingConv.title;

    if (Array.isArray(pastMessages)) {
      const ordered = [...pastMessages].reverse();
      history = ordered.map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      }));
      for (const m of ordered) {
        if (m.role !== 'assistant' || !Array.isArray(m.citations)) continue;
        for (const c of m.citations as Array<{
          text_block_id?: string;
          book_id?: string;
          volume_number?: number;
          page_number?: number;
        }>) {
          if (c?.text_block_id) previouslyCitedKeys.add(c.text_block_id);
          if (c?.book_id && typeof c.page_number === 'number') {
            previouslyCitedKeys.add(
              `${c.book_id}:${Number(c.volume_number) || 1}:${c.page_number}`
            );
          }
        }
      }
    }
  } else {
    const { data: createdConv, error: createErr } = await supabase
      .from('conversations')
      .insert({
        user_id: ctx.user.id,
        title: conversationTitle,
        selected_provider: provider,
        selected_model: model,
        search_scope: scope,
        scope_filter_ids: scopeFilterIds,
      })
      .select('id, title')
      .single();

    if (createErr || !createdConv) {
      return NextResponse.json(
        { error: createErr?.message || 'Failed to create research conversation.' },
        { status: 500 }
      );
    }
    conversationId = createdConv.id;
    conversationTitle = createdConv.title;

    // Auto-prune conversations older than 30 days AND beyond the latest 30 per user
    const thirtyDaysAgoIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    void supabase
      .from('conversations')
      .delete()
      .eq('user_id', ctx.user.id)
      .lt('updated_at', thirtyDaysAgoIso);

    void supabase
      .from('conversations')
      .select('id')
      .eq('user_id', ctx.user.id)
      .order('updated_at', { ascending: false })
      .range(MAX_SAVED_CONVERSATIONS_PER_USER, MAX_SAVED_CONVERSATIONS_PER_USER + 50)
      .then(({ data: staleConvs }) => {
        if (Array.isArray(staleConvs) && staleConvs.length > 0) {
          const staleIds = staleConvs.map((c) => c.id).filter(Boolean);
          if (staleIds.length > 0) {
            void supabase.from('conversations').delete().in('id', staleIds);
          }
        }
      });
  }

  // Persist user's question (a retry reuses the saved question instead of duplicating it)
  let userMsgRow: Record<string, unknown> | null = null;
  let userMsgErr: { message?: string } | null = null;
  if (body.retry) {
    if (typeof body.replaceMessageId === 'string' && body.replaceMessageId) {
      await supabase
        .from('messages')
        .delete()
        .eq('id', body.replaceMessageId)
        .eq('conversation_id', conversationId)
        .eq('role', 'assistant');
    }
    const { data: lastSame } = await supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .eq('role', 'user')
      .eq('content', question)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    userMsgRow = (lastSame as Record<string, unknown> | null) ?? null;
  }
  if (!userMsgRow) {
    const inserted = await supabase
      .from('messages')
      .insert({
        conversation_id: conversationId,
        role: 'user',
        content: question,
        provider,
        model,
        citations: [],
      })
      .select('*')
      .single();
    userMsgRow = inserted.data as Record<string, unknown> | null;
    userMsgErr = inserted.error;
  }

  if (userMsgErr) {
    return NextResponse.json(
      { error: userMsgErr.message || 'Failed to save question.' },
      { status: 500 }
    );
  }

  // Tokens of every AI call below, for the admin AI cost page
  const usage = new UsageCollector();
  const saveUsage = () =>
    saveAiUsage(createServiceRoleClient(), { userId: ctx.user!.id, isAdmin: ctx.isAdmin }, usage);
  // Beta questions see only the free beta key, in every step of the answer
  const runAi = <T,>(work: () => T): T =>
    collectUsage(usage, () => (access === 'beta' ? runWithBetaKey(work) : work()));
  /** What to tell the reader; model-by-model details stay in the server log and the admin's view. */
  const failureMessage = async (raw: string): Promise<string> => {
    if (ctx.isAdmin) return raw;
    if (access === 'beta') {
      await refundBetaQuestion(ctx.user!.id, betaDay);
      if (/429/.test(raw)) return BETA_QUOTA_MESSAGE;
    }
    return raw.replace(/\s*\(.*\)\s*$/s, '');
  };

  // Execute shared Scholarly RAG pipeline
  const responseLength =
    body.responseLength === 'short' || body.responseLength === 'long'
      ? body.responseLength
      : 'medium';

  const wantsStream =
    body.stream !== false &&
    (body.stream === true || request.headers.get('accept')?.includes('text/event-stream'));

  if (wantsStream) {
    const userId = ctx.user.id;
    const encoder = new TextEncoder();
    const sse = (event: string, data: unknown) =>
      encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

    // The answer must be finished and saved even when the phone switches app or the page is left,
    // so writes to a closed stream are ignored instead of aborting the work.
    let resolveDone: () => void = () => {};
    const donePromise = new Promise<void>((resolve) => {
      resolveDone = resolve;
    });
    after(() => donePromise);

    const streamBody = new ReadableStream({
      start: (controller) => runAi(async () => {
        const safeEnqueue = (chunk: Uint8Array) => {
          try {
            controller.enqueue(chunk);
          } catch {
            // client left; keep generating and saving
          }
        };
        const safeClose = () => {
          try {
            controller.close();
          } catch {
            // already closed
          }
        };
        try {
          // Immediate 0ms first-byte heartbeat so Vercel never aborts pre-stream
          safeEnqueue(sse('status', { stage: 'searching' }));

          const ragStream = await runScholarlyRagStream({
            startedAt,
            onStatus: (stage, info) => {
              try {
                safeEnqueue(sse('status', { stage, ...(info || {}) }));
              } catch {
                // stream already closed
              }
            },
            supabase,
            question,
            provider,
            model,
            responseLength,
            scope,
            categoryIds,
            bookIds,
            history,
            previouslyCitedKeys: Array.from(previouslyCitedKeys),
            isAdmin: ctx.isAdmin,
          });

          const compactCitations = compactCitationsForStorage(ragStream.citations);

          safeEnqueue(
            sse('meta', {
              conversationId,
              title: conversationTitle,
              userMessage: userMsgRow,
              citations: compactCitations,
              searchTermsUsed: ragStream.searchTermsUsed,
              provider: 'gemini',
              model: ragStream.targetModel,
            })
          );

          let fullText = '';
          let finalModel = ragStream.targetModel;
          let finalProvider: 'gemini' | 'groq' = 'gemini';
          let cutForTime = false;
          for await (const part of ragStream.stream) {
            fullText += part.delta;
            finalModel = part.model;
            finalProvider = part.provider === 'groq' ? 'groq' : 'gemini';
            safeEnqueue(sse('chunk', { delta: part.delta }));
            // The function is killed at 60 s: stop at 54 s so what was written is still saved
            if (Date.now() - startedAt > 54_000) {
              cutForTime = true;
              break;
            }
          }
          if (cutForTime) {
            const note =
              '\n\n⚠ تم اختصار الجواب لضيق الوقت، أعد السؤال للحصول على جواب كامل. / സമയപരിധി കാരണം ഉത്തരം ചുരുക്കി, പൂർണ്ണ ഉത്തരത്തിന് വീണ്ടും ചോദിക്കുക.';
            fullText += note;
            safeEnqueue(sse('chunk', { delta: note }));
          }

          const strippedAnswer = stripInvalidRefNumbers(fullText, ragStream.citations.length).trim();
          // Warn when the answer names a commentator that none of the retrieved sources contain
          const unsupported = findUnsupportedNames(
            strippedAnswer,
            ragStream.citations.flatMap((c) => [
              c.raw_original_text || c.original_arabic_passage,
              c.book_title_ar || '',
              c.author_name_ar || '',
              c.layer_label || '',
            ])
          );
          const trimmedAnswer = `${strippedAnswer}${unsupportedNamesNote(unsupported)}`;
          const { data: assistantMsgRow, error: assistantErr } = await supabase
            .from('messages')
            .insert({
              conversation_id: conversationId,
              role: 'assistant',
              content: trimmedAnswer,
              provider: finalProvider,
              model: finalModel,
              citations: compactCitationsForStorage(ragStream.citations, trimmedAnswer),
            })
            .select('*')
            .single();

          if (assistantErr) {
            safeEnqueue(
              sse('error', { error: assistantErr.message || 'Failed to save AI response.' })
            );
            safeClose();
            return;
          }

          await supabase
            .from('conversations')
            .update({
              selected_provider: 'gemini',
              // Keep the model the user picked (a one-off Groq backup must not become the chat's model)
              selected_model: ragStream.targetModel,
              search_scope: scope,
              scope_filter_ids: scopeFilterIds,
              updated_at: new Date().toISOString(),
            })
            .eq('id', conversationId)
            .eq('user_id', userId);

          safeEnqueue(
            sse('done', {
              assistantMessage: assistantMsgRow,
              provider: finalProvider,
              model: finalModel,
            })
          );
          safeClose();
        } catch (err) {
          const rawMessage = err instanceof Error ? err.message : 'AI streaming failed.';
          const message = await failureMessage(rawMessage);
          safeEnqueue(sse('error', { error: message, conversationId, userMessage: userMsgRow }));
          safeClose();
        } finally {
          await saveUsage();
          resolveDone();
        }
      }),
    });

    return new Response(streamBody, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    });
  }

  try {
    const rag = await runAi(() => runScholarlyRag({
      supabase,
      question,
      provider,
      model,
      responseLength,
      scope,
      categoryIds,
      bookIds,
      history,
      previouslyCitedKeys: Array.from(previouslyCitedKeys),
      isAdmin: ctx.isAdmin,
    }));

    const cleanAnswer = stripInvalidRefNumbers(rag.answer, rag.citations.length);
    const compactCitations = compactCitationsForStorage(rag.citations, cleanAnswer);

    // Persist grounded assistant response + compact citations (0 DB bloat)
    const { data: assistantMsgRow, error: assistantErr } = await supabase
      .from('messages')
      .insert({
        conversation_id: conversationId,
        role: 'assistant',
        content: cleanAnswer,
        provider: rag.provider,
        model: rag.model,
        citations: compactCitations,
      })
      .select('*')
      .single();

    if (assistantErr) {
      return NextResponse.json(
        { error: assistantErr.message || 'Failed to save AI response.' },
        { status: 500 }
      );
    }

    // Touch conversation metadata
    await supabase
      .from('conversations')
      .update({
        selected_provider: rag.provider,
        selected_model: rag.model,
        search_scope: scope,
        scope_filter_ids: scopeFilterIds,
        updated_at: new Date().toISOString(),
      })
      .eq('id', conversationId)
      .eq('user_id', ctx.user.id);

    return NextResponse.json({
      conversationId,
      title: conversationTitle,
      userMessage: userMsgRow,
      assistantMessage: assistantMsgRow,
      citations: compactCitations,
      searchTermsUsed: rag.searchTermsUsed,
      provider: rag.provider,
      model: rag.model,
    });
  } catch (err) {
    const rawMessage = err instanceof Error ? err.message : 'AI generation failed.';
    const message = await failureMessage(rawMessage);
    return NextResponse.json(
      {
        error: message,
        conversationId,
        userMessage: userMsgRow,
      },
      { status: 502 }
    );
  } finally {
    after(saveUsage);
  }
}
