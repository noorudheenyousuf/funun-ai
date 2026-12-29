import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { getPriceBook } from '@/lib/ai/planStore';
import { answerCost, type AnswerCost, type UsageByModel } from '@/lib/ai/pricing';
import { createServerSupabaseClient } from '@/lib/supabase/server';

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/v1/research/conversations/[id]
 * Loads a user's saved research conversation with all messages and citations.
 */
export async function GET(_request: Request, context: RouteContext) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return NextResponse.json({ error: 'Supabase is not configured yet.' }, { status: 503 });
  }
  if (!ctx.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const { id } = await context.params;
  const supabase = await createServerSupabaseClient();

  // Both queries run at the same time (RLS also limits messages to the caller's own chats).
  const [convRes, msgRes] = await Promise.all([
    supabase
      .from('conversations')
      .select('*')
      .eq('id', id)
      .eq('user_id', ctx.user.id)
      .maybeSingle(),
    supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', id)
      .order('created_at', { ascending: true }),
  ]);
  const conversation = convRes.data;
  const messages = msgRes.data;
  const msgErr = msgRes.error;

  if (convRes.error || !conversation) {
    return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 });
  }

  if (msgErr) {
    return NextResponse.json({ error: msgErr.message }, { status: 500 });
  }

  // The admin sees what each answer cost: a usage row has the same id as its answer
  const costs = new Map<string, AnswerCost>();
  const answerIds = (messages || []).filter((m) => m.role === 'assistant').map((m) => m.id);
  if (ctx.isAdmin && answerIds.length > 0) {
    const [used, book] = await Promise.all([
      supabase.from('ai_usage').select('*').in('id', answerIds),
      getPriceBook(),
    ]);
    for (const r of used.data || []) {
      const cost = answerCost((r.usage || {}) as UsageByModel, Boolean(r.paid), new Date(r.created_at), book);
      if (cost) costs.set(r.id, cost);
    }
  }

  return NextResponse.json({
    conversation,
    messages: (messages || []).map((m) => (costs.has(m.id) ? { ...m, cost: costs.get(m.id) } : m)),
  });
}

/**
 * DELETE /api/v1/research/conversations/[id]
 * Deletes a user's own research conversation (messages cascade).
 */
export async function DELETE(_request: Request, context: RouteContext) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return NextResponse.json({ error: 'Supabase is not configured yet.' }, { status: 503 });
  }
  if (!ctx.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const { id } = await context.params;
  const supabase = await createServerSupabaseClient();

  const { error } = await supabase
    .from('conversations')
    .delete()
    .eq('id', id)
    .eq('user_id', ctx.user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}

/**
 * PATCH /api/v1/research/conversations/[id]
 * Renames a user's research conversation title.
 */
export async function PATCH(request: Request, context: RouteContext) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return NextResponse.json({ error: 'Supabase is not configured yet.' }, { status: 503 });
  }
  if (!ctx.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  let body: { title?: string };
  try {
    body = (await request.json()) as { title?: string };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const title = (body.title || '').trim().slice(0, 120);
  if (!title) {
    return NextResponse.json({ error: 'Title cannot be empty.' }, { status: 400 });
  }

  const { id } = await context.params;
  const supabase = await createServerSupabaseClient();

  const { data, error } = await supabase
    .from('conversations')
    .update({ title, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', ctx.user.id)
    .select('id, title, updated_at')
    .maybeSingle();

  if (error || !data) {
    return NextResponse.json({ error: error?.message || 'Conversation not found.' }, { status: 404 });
  }

  return NextResponse.json({ conversation: data });
}
