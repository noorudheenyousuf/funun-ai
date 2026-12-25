import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { notebookClosed } from '@/lib/notebooks/access';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { NotebookNoteType, NotebookOutputLanguage } from '@/types/database';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured || !ctx.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  const closed = await notebookClosed(ctx);
  if (closed) return closed;

  const { id } = await context.params;
  const supabase = await createServerSupabaseClient();

  const { data, error } = await supabase
    .from('notes')
    .select('*')
    .eq('notebook_id', id)
    .eq('user_id', ctx.user.id)
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ notes: data || [] });
}

export async function POST(request: Request, context: RouteContext) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured || !ctx.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  const closed = await notebookClosed(ctx);
  if (closed) return closed;

  let body: {
    title?: string;
    content?: string;
    note_type?: NotebookNoteType;
    output_language?: NotebookOutputLanguage;
    structured_data?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const content = (body.content || '').trim();
  if (!content) {
    return NextResponse.json({ error: 'Note content cannot be empty.' }, { status: 400 });
  }

  const { id } = await context.params;
  const supabase = await createServerSupabaseClient();

  const { data, error } = await supabase
    .from('notes')
    .insert({
      notebook_id: id,
      user_id: ctx.user.id,
      note_type: body.note_type || 'saved_answer',
      title: (body.title || 'Saved Answer').trim().slice(0, 140),
      content,
      structured_data: body.structured_data ?? null,
      output_language: body.output_language || 'ml',
    })
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ note: data });
}

export async function DELETE(request: Request, context: RouteContext) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured || !ctx.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  const closed = await notebookClosed(ctx);
  if (closed) return closed;

  const { id } = await context.params;
  const url = new URL(request.url);
  const noteId = url.searchParams.get('noteId');
  if (!noteId) {
    return NextResponse.json({ error: 'Missing noteId query parameter.' }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from('notes')
    .delete()
    .eq('id', noteId)
    .eq('notebook_id', id)
    .eq('user_id', ctx.user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
