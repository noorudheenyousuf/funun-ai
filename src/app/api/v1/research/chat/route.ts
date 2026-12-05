import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { isProviderConfigured, resolveModel, type ChatTurn } from '@/lib/ai/providers';
import { runScholarlyRag } from '@/lib/ai/rag';
import type { AIProviderKey } from '@/types/database';

interface ResearchChatBody {
  question?: string;
  conversationId?: string | null;
  provider?: AIProviderKey;
  model?: string;
  scope?: 'all' | 'category' | 'book' | 'selected_books';
  categoryIds?: string[];
  bookIds?: string[];
}

function normalizeProvider(raw?: string): AIProviderKey {
  if (raw === 'openai' || raw === 'anthropic' || raw === 'groq' || raw === 'gemini') return raw;
  return 'gemini';
}

function normalizeScope(raw?: string): 'all' | 'category' | 'book' | 'selected_books' {
  if (raw === 'category' || raw === 'book' || raw === 'selected_books') return raw;
  return 'all';
}

/**
 * POST /api/v1/research/chat
 * Runs the shared Zero-Hallucination Scholarly RAG pipeline across Gemini, ChatGPT, or Claude.
 * Admins bypass rate limits and context restrictions; standard users have quota protection.
 */
export async function POST(request: Request) {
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
  if (question.length < 2) {
    return NextResponse.json(
      { error: 'Please enter a scholarly question (at least 2 characters).' },
      { status: 400 }
    );
  }

  const provider = normalizeProvider(body.provider);

  // Enforce Claude Premium entitlement server-side
  if (provider === 'anthropic') {
    const tier = ctx.profile?.subscription_tier || 'free';
    const expiresAt = ctx.profile?.subscription_expires_at || null;
    const hasActivePremium =
      tier === 'premium' && (!expiresAt || new Date(expiresAt).getTime() > Date.now());
    const claudeConfigured = isProviderConfigured('anthropic');

    if (!claudeConfigured || (!ctx.isAdmin && !hasActivePremium)) {
      return NextResponse.json(
        {
          error: 'Claude is available in Funun AI Premium. Please upgrade to activate Claude.',
          code: 'PREMIUM_REQUIRED',
        },
        { status: 402 }
      );
    }
  }

  const model = resolveModel(provider, body.model);
  const scope = normalizeScope(body.scope);
  const categoryIds = Array.isArray(body.categoryIds) ? body.categoryIds.filter(Boolean) : [];
  const bookIds = Array.isArray(body.bookIds) ? body.bookIds.filter(Boolean) : [];
  const scopeFilterIds =
    scope === 'category' ? categoryIds : scope === 'selected_books' || scope === 'book' ? bookIds : [];

  const supabase = await createServerSupabaseClient();

  // Rate limit applies ONLY to standard users; Admins have zero restrictions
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
  }

  // Create or verify existing conversation
  let conversationId = (body.conversationId || '').trim() || null;
  let conversationTitle = question.slice(0, 90);
  let history: ChatTurn[] = [];

  if (conversationId) {
    const { data: existingConv, error: convErr } = await supabase
      .from('conversations')
      .select('id, title')
      .eq('id', conversationId)
      .eq('user_id', ctx.user.id)
      .maybeSingle();

    if (convErr || !existingConv) {
      return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 });
    }
    conversationTitle = existingConv.title;

    const { data: pastMessages } = await supabase
      .from('messages')
      .select('role, content')
      .eq('conversation_id', conversationId)
      .in('role', ['user', 'assistant'])
      .order('created_at', { ascending: true })
      .limit(12);

    if (Array.isArray(pastMessages)) {
      history = pastMessages.map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      }));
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
  }

  // Persist user's question
  const { data: userMsgRow, error: userMsgErr } = await supabase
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

  if (userMsgErr) {
    return NextResponse.json(
      { error: userMsgErr.message || 'Failed to save question.' },
      { status: 500 }
    );
  }

  // Execute shared Scholarly RAG pipeline
  try {
    const rag = await runScholarlyRag({
      supabase,
      question,
      provider,
      model,
      scope,
      categoryIds,
      bookIds,
      history,
      isAdmin: ctx.isAdmin,
    });

    // Persist grounded assistant response + verbatim citations
    const { data: assistantMsgRow, error: assistantErr } = await supabase
      .from('messages')
      .insert({
        conversation_id: conversationId,
        role: 'assistant',
        content: rag.answer,
        provider: rag.provider,
        model: rag.model,
        citations: rag.citations,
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
      citations: rag.citations,
      searchTermsUsed: rag.searchTermsUsed,
      provider: rag.provider,
      model: rag.model,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI generation failed.';
    return NextResponse.json(
      {
        error: message,
        conversationId,
        userMessage: userMsgRow,
      },
      { status: 502 }
    );
  }
}
