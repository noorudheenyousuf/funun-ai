import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const REASONS = ['wrong_answer', 'wrong_source', 'incomplete', 'other'] as const;
type Reason = (typeof REASONS)[number];

interface FeedbackBody {
  messageId?: string;
  rating?: string;
  reason?: string;
  comment?: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * POST /api/v1/feedback/ai   { messageId, rating: 'up'|'down', reason?, comment? }
 * DELETE /api/v1/feedback/ai { messageId }   (retract)
 *
 * The question, answer, model and retrieved source ids are read SERVER-SIDE from the saved
 * messages (RLS limits that read to the caller's own conversations), so the client can never
 * submit forged answer text. One rating per user per answer; re-posting changes it.
 */
export async function POST(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return NextResponse.json({ error: 'Supabase is not configured yet.' }, { status: 503 });
  }
  if (!ctx.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  let body: FeedbackBody;
  try {
    body = (await request.json()) as FeedbackBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const messageId = (body.messageId || '').trim();
  const rating = body.rating;
  if (!UUID_RE.test(messageId)) {
    return NextResponse.json({ error: 'A saved answer is required.' }, { status: 400 });
  }
  if (rating !== 'up' && rating !== 'down') {
    return NextResponse.json({ error: 'Invalid rating.' }, { status: 400 });
  }

  let reason: Reason | null = null;
  if (rating === 'down' && body.reason) {
    if (!REASONS.includes(body.reason as Reason)) {
      return NextResponse.json({ error: 'Invalid reason.' }, { status: 400 });
    }
    reason = body.reason as Reason;
  }
  const comment = (body.comment || '').trim().slice(0, 2000) || null;

  const supabase = await createServerSupabaseClient();

  if (!ctx.isAdmin) {
    const { data: allowed } = await supabase.rpc('consume_rate_limit', {
      p_scope: 'ai_feedback',
      p_limit: 30,
      p_window_seconds: 60,
    });
    if (allowed === false) {
      return NextResponse.json({ error: 'Too many requests. Please wait a moment.' }, { status: 429 });
    }
  }

  const { data: msg } = await supabase
    .from('messages')
    .select('id, conversation_id, role, content, model, citations, created_at')
    .eq('id', messageId)
    .maybeSingle();

  if (!msg || msg.role !== 'assistant') {
    return NextResponse.json({ error: 'Answer not found.' }, { status: 404 });
  }

  const { data: questionMsg } = await supabase
    .from('messages')
    .select('content')
    .eq('conversation_id', msg.conversation_id)
    .eq('role', 'user')
    .lt('created_at', msg.created_at)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const sourceIds = (Array.isArray(msg.citations) ? msg.citations : [])
    .slice(0, 40)
    .map((c: Record<string, unknown>) => ({
      text_block_id: c?.text_block_id ?? null,
      book_id: c?.book_id ?? null,
      volume_number: c?.volume_number ?? null,
      page_number: c?.page_number ?? null,
    }));

  const { data: existing } = await supabase
    .from('ai_feedback')
    .select('id')
    .eq('user_id', ctx.user.id)
    .eq('message_id', messageId)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from('ai_feedback')
      .update({ rating, reason, comment })
      .eq('id', existing.id)
      .eq('user_id', ctx.user.id);
    if (error) {
      return NextResponse.json({ error: 'Could not save feedback.' }, { status: 500 });
    }
    return NextResponse.json({ ok: true, id: existing.id });
  }

  const { data: inserted, error } = await supabase
    .from('ai_feedback')
    .insert({
      user_id: ctx.user.id,
      conversation_id: msg.conversation_id,
      message_id: msg.id,
      question: (questionMsg?.content || '').slice(0, 4000),
      answer: (msg.content || '').slice(0, 40000),
      source_ids: sourceIds,
      rating,
      reason,
      comment,
      model: msg.model,
    })
    .select('id')
    .single();

  if (error || !inserted) {
    return NextResponse.json({ error: 'Could not save feedback.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true, id: inserted.id });
}

export async function DELETE(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return NextResponse.json({ error: 'Supabase is not configured yet.' }, { status: 503 });
  }
  if (!ctx.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  let messageId = '';
  try {
    messageId = ((await request.json()) as FeedbackBody).messageId?.trim() || '';
  } catch {
    // fall through to validation
  }
  if (!UUID_RE.test(messageId)) {
    return NextResponse.json({ error: 'A saved answer is required.' }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from('ai_feedback')
    .delete()
    .eq('user_id', ctx.user.id)
    .eq('message_id', messageId);
  if (error) {
    return NextResponse.json({ error: 'Could not remove feedback.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
