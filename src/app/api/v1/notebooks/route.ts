import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { isNotebookTester, notebookClosed } from '@/lib/notebooks/access';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  enforceNotebookBookLimit,
  isUserPremium,
  NOTEBOOK_LIMITS,
  SafetyGuardError,
} from '@/lib/ai/safety';

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return NextResponse.json({ error: 'Supabase is not configured yet.' }, { status: 503 });
  }
  if (!ctx.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  const closed = await notebookClosed(ctx);
  if (closed) return closed;

  const supabase = await createServerSupabaseClient();
  const isPremium = isUserPremium(ctx);

  const [{ data: notebooks, error: nbErr }, { data: sources }, { data: usage }] = await Promise.all([
    supabase
      .from('notebooks')
      .select('*')
      .eq('user_id', ctx.user.id)
      .order('updated_at', { ascending: false })
      .limit(30),
    supabase
      .from('notebook_sources')
      .select('notebook_id, book_id')
      .eq('user_id', ctx.user.id),
    supabase
      .from('notebook_monthly_usage')
      .select('total_count')
      .eq('user_id', ctx.user.id)
      .eq('month_key', new Date().toISOString().slice(0, 7))
      .maybeSingle(),
  ]);

  const questionLimit = isPremium ? NOTEBOOK_LIMITS.PREMIUM_MONTHLY_TOTAL : NOTEBOOK_LIMITS.FREE_MONTHLY_TOTAL;
  const limits = {
    questionLimit,
    questionsLeft: Math.max(0, questionLimit - (usage?.total_count || 0)),
    isPremium,
    isAdmin: ctx.isAdmin,
    maxBooks: isNotebookTester(ctx)
      ? 50
      : isPremium
        ? NOTEBOOK_LIMITS.PREMIUM_MAX_BOOKS
        : NOTEBOOK_LIMITS.FREE_MAX_BOOKS,
  };

  if (nbErr) {
    const msg = nbErr.message || '';
    if (msg.includes('schema cache') || msg.includes('does not exist')) {
      return NextResponse.json({
        notebooks: [],
        limits,
        migrationRequired: true,
      });
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }

  const sourcesByNotebook: Record<string, string[]> = {};
  for (const s of sources || []) {
    if (!sourcesByNotebook[s.notebook_id]) sourcesByNotebook[s.notebook_id] = [];
    sourcesByNotebook[s.notebook_id].push(s.book_id);
  }

  return NextResponse.json({
    notebooks: (notebooks || []).map((nb) => ({
      ...nb,
      bookIds: sourcesByNotebook[nb.id] || [],
    })),
    limits,
  });
}

export async function POST(request: Request) {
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
    bookIds?: string[];
    outputLanguage?: 'ml' | 'ar' | 'en';
    /** Start without library books, to add the user's own sources next */
    allowEmpty?: boolean;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const bookIds = Array.from(new Set((body.bookIds || []).filter(Boolean)));
  if (bookIds.length === 0 && body.allowEmpty !== true) {
    return NextResponse.json({ error: 'Please select at least 1 book.' }, { status: 400 });
  }

  const isPremium = isUserPremium(ctx);
  try {
    enforceNotebookBookLimit(bookIds, isPremium, isNotebookTester(ctx));
  } catch (err) {
    if (err instanceof SafetyGuardError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }

  const supabase = await createServerSupabaseClient();
  const title = (body.title || 'New Research Notebook').trim().slice(0, 120) || 'New Research Notebook';
  const outputLanguage =
    body.outputLanguage === 'ar' || body.outputLanguage === 'en' ? body.outputLanguage : 'ml';
  const sourcesHash = [...bookIds].sort().join(',');

  const { data: notebook, error: createErr } = await supabase
    .from('notebooks')
    .insert({
      user_id: ctx.user.id,
      title,
      output_language: outputLanguage,
      last_sources_hash: sourcesHash,
    })
    .select('*')
    .single();

  if (createErr || !notebook) {
    const msg = createErr?.message || 'Failed to create notebook.';
    if (msg.includes('schema cache') || msg.includes('does not exist')) {
      return NextResponse.json(
        {
          error:
            'Notebooks database tables are not created yet. Please run supabase/migrations/0012_notebook_workspace.sql in Supabase SQL Editor.',
        },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }

  const sourceRows = bookIds.map((bookId) => ({
    notebook_id: notebook.id,
    user_id: ctx.user!.id,
    book_id: bookId,
  }));

  const { error: srcErr } =
    sourceRows.length > 0
      ? await supabase.from('notebook_sources').insert(sourceRows)
      : { error: null };
  if (srcErr) {
    return NextResponse.json({ error: srcErr.message }, { status: 500 });
  }

  return NextResponse.json({
    notebook: {
      ...notebook,
      bookIds,
    },
  });
}
