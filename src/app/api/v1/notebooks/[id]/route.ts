import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { isNotebookTester, notebookClosed } from '@/lib/notebooks/access';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { removeSourceFiles } from '@/lib/notebooks/process';
import { enforceNotebookBookLimit, isUserPremium, SafetyGuardError } from '@/lib/ai/safety';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return NextResponse.json({ error: 'Supabase is not configured yet.' }, { status: 503 });
  }
  if (!ctx.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  const closed = await notebookClosed(ctx);
  if (closed) return closed;

  const { id } = await context.params;
  const supabase = await createServerSupabaseClient();

  const [{ data: notebook, error: nbErr }, { data: sources }, { data: messages }, { data: notes }] =
    await Promise.all([
      supabase
        .from('notebooks')
        .select('*')
        .eq('id', id)
        .eq('user_id', ctx.user.id)
        .maybeSingle(),
      supabase
        .from('notebook_sources')
        .select('book_id')
        .eq('notebook_id', id)
        .eq('user_id', ctx.user.id),
      supabase
        .from('notebook_messages')
        .select('*')
        .eq('notebook_id', id)
        .eq('user_id', ctx.user.id)
        .order('created_at', { ascending: true }),
      supabase
        .from('notes')
        .select('*')
        .eq('notebook_id', id)
        .eq('user_id', ctx.user.id)
        .order('created_at', { ascending: false }),
    ]);

  if (nbErr || !notebook) {
    return NextResponse.json({ error: 'Notebook not found.' }, { status: 404 });
  }

  return NextResponse.json({
    notebook: {
      ...notebook,
      bookIds: (sources || []).map((s) => s.book_id),
    },
    messages: messages || [],
    notes: notes || [],
  });
}

export async function PATCH(request: Request, context: RouteContext) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return NextResponse.json({ error: 'Supabase is not configured yet.' }, { status: 503 });
  }
  if (!ctx.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  const closed = await notebookClosed(ctx);
  if (closed) return closed;

  let body: {
    title?: string;
    overview_summary?: string;
    user_edited?: boolean;
    output_language?: 'ml' | 'ar' | 'en';
    bookIds?: string[];
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const { id } = await context.params;
  const supabase = await createServerSupabaseClient();

  if (Array.isArray(body.bookIds)) {
    const uniqueBookIds = Array.from(new Set(body.bookIds.filter(Boolean)));
    const isPremium = isUserPremium(ctx);
    try {
      enforceNotebookBookLimit(uniqueBookIds, isPremium, isNotebookTester(ctx));
    } catch (err) {
      if (err instanceof SafetyGuardError) {
        return NextResponse.json({ error: err.message }, { status: err.status });
      }
      throw err;
    }

    await supabase
      .from('notebook_sources')
      .delete()
      .eq('notebook_id', id)
      .eq('user_id', ctx.user.id);

    if (uniqueBookIds.length > 0) {
      await supabase.from('notebook_sources').insert(
        uniqueBookIds.map((bookId) => ({
          notebook_id: id,
          user_id: ctx.user!.id,
          book_id: bookId,
        }))
      );
    }
  }

  const updatePayload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (typeof body.title === 'string') updatePayload.title = body.title.trim().slice(0, 140);
  if (typeof body.overview_summary === 'string') {
    updatePayload.overview_summary = body.overview_summary.trim();
  }
  if (typeof body.user_edited === 'boolean') updatePayload.user_edited = body.user_edited;
  if (body.output_language === 'ml' || body.output_language === 'ar' || body.output_language === 'en') {
    updatePayload.output_language = body.output_language;
  }

  const { data: updated, error } = await supabase
    .from('notebooks')
    .update(updatePayload)
    .eq('id', id)
    .eq('user_id', ctx.user.id)
    .select('*')
    .maybeSingle();

  if (error || !updated) {
    return NextResponse.json({ error: error?.message || 'Notebook not found.' }, { status: 404 });
  }

  return NextResponse.json({ notebook: updated });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return NextResponse.json({ error: 'Supabase is not configured yet.' }, { status: 503 });
  }
  if (!ctx.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  const closed = await notebookClosed(ctx);
  if (closed) return closed;

  const { id } = await context.params;
  const supabase = await createServerSupabaseClient();

  // Files still waiting to be read are not removed by the database cascade
  const { data: unread } = await supabase
    .from('notebook_uploads')
    .select('id')
    .eq('notebook_id', id)
    .eq('user_id', ctx.user.id)
    .neq('status', 'ready');

  const { error } = await supabase
    .from('notebooks')
    .delete()
    .eq('id', id)
    .eq('user_id', ctx.user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const db = unread && unread.length > 0 ? createServiceRoleClient() : null;
  if (db) await Promise.all(unread!.map((u) => removeSourceFiles(db, `${ctx.user!.id}/${u.id}`)));

  return NextResponse.json({ deleted: true });
}
