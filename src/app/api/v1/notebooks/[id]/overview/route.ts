import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { generateCompletion, getFlashGeminiModel } from '@/lib/ai/providers';
import { cleanShamelaPlainText } from '@/lib/arabic/shamelaMarkup';

interface RouteContext {
  params: Promise<{ id: string }>;
}

function safeParseJson<T>(raw: string, fallback: T): T {
  try {
    const cleaned = raw
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}

export async function POST(request: Request, context: RouteContext) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return NextResponse.json({ error: 'Supabase is not configured yet.' }, { status: 503 });
  }
  if (!ctx.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  let body: { outputLanguage?: 'ml' | 'ar' | 'en' } = {};
  try {
    body = (await request.json()) as { outputLanguage?: 'ml' | 'ar' | 'en' };
  } catch {
    // Optional JSON body
  }

  const { id } = await context.params;
  const supabase = await createServerSupabaseClient();
  const serviceClient = createServiceRoleClient();

  const [{ data: notebook, error: nbErr }, { data: sources }] = await Promise.all([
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
  ]);

  if (nbErr || !notebook) {
    return NextResponse.json({ error: 'Notebook not found.' }, { status: 404 });
  }

  const bookIds = Array.from(new Set((sources || []).map((s) => s.book_id).filter(Boolean)));
  if (bookIds.length === 0) {
    return NextResponse.json({ error: 'No books selected in this notebook.' }, { status: 400 });
  }

  const [{ data: bookRows }, { data: cachedSummaries }] = await Promise.all([
    supabase
      .from('books')
      .select('id, title_ar, title_en, subject, description_ar')
      .in('id', bookIds),
    supabase
      .from('book_summaries')
      .select('*')
      .in('book_id', bookIds),
  ]);

  const summaryByBookId = new Map<string, { summary_ar: string; key_topics: string[] }>();
  for (const s of cachedSummaries || []) {
    summaryByBookId.set(s.book_id, {
      summary_ar: s.summary_ar || '',
      key_topics: Array.isArray(s.key_topics) ? (s.key_topics as string[]) : [],
    });
  }

  // Generate and cache missing per-book summaries ONCE (never sending whole books)
  const missingBooks = (bookRows || []).filter((b) => !summaryByBookId.has(b.id));
  for (const book of missingBooks) {
    const { data: samplePages } = await supabase
      .from('pages')
      .select('page_number, content_text')
      .eq('book_id', book.id)
      .order('page_number', { ascending: true })
      .limit(3);

    const sampleText = (samplePages || [])
      .map((p) => cleanShamelaPlainText(p.content_text || '').slice(0, 1800))
      .filter(Boolean)
      .join('\n---\n');

    const promptInput = `Book Title: ${book.title_ar} (${book.title_en || ''})
Subject: ${book.subject || ''}
Description: ${book.description_ar || ''}
Opening Sample Excerpts:
${sampleText || '(Metadata only)'}`;

    try {
      const res = await generateCompletion({
        provider: 'gemini',
        model: getFlashGeminiModel(),
        isAdmin: ctx.isAdmin,
        temperature: 0.1,
        maxTokens: 700,
        systemPrompt: `You are an Islamic bibliography expert. Summarize this classical book concisely in Arabic based on its title, metadata, and opening excerpts.
Return ONLY valid JSON:
{
  "summary_ar": "2-3 sentence concise Arabic summary of the book's scope and methodology",
  "key_topics": ["topic 1", "topic 2", "topic 3", "topic 4"]
}`,
        messages: [{ role: 'user', content: promptInput }],
      });

      const parsed = safeParseJson<{ summary_ar?: string; key_topics?: string[] }>(res.text, {});
      const summaryAr = (parsed.summary_ar || book.description_ar || book.title_ar).trim();
      const keyTopics = Array.isArray(parsed.key_topics)
        ? parsed.key_topics.slice(0, 6).map(String)
        : [];

      summaryByBookId.set(book.id, { summary_ar: summaryAr, key_topics: keyTopics });

      if (serviceClient) {
        await serviceClient.from('book_summaries').upsert(
          {
            book_id: book.id,
            summary_ar: summaryAr,
            key_topics: keyTopics,
            model_used: res.model,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'book_id' }
        );
      }
    } catch {
      summaryByBookId.set(book.id, {
        summary_ar: book.description_ar || book.title_ar,
        key_topics: [],
      });
    }
  }

  const outputLang = body.outputLanguage || notebook.output_language || 'ml';
  const langName =
    outputLang === 'ar' ? 'Arabic' : outputLang === 'en' ? 'English' : 'Malayalam';

  const combinedBookNotes = (bookRows || [])
    .map((b) => {
      const s = summaryByBookId.get(b.id);
      return `• ${b.title_ar}: ${s?.summary_ar || ''} | Topics: ${(s?.key_topics || []).join(', ')}`;
    })
    .join('\n');

  const overviewCompletion = await generateCompletion({
    provider: 'gemini',
    model: getFlashGeminiModel(),
    isAdmin: ctx.isAdmin,
    temperature: 0.2,
    maxTokens: 1200,
    systemPrompt: `You are Funun AI LLM preparing a Notebook Overview card in ${langName}.
Return ONLY valid JSON (no markdown fences) with this exact structure:
{
  "title": "Short scholarly notebook title in ${langName} (max 60 chars)",
  "overview_summary": "3-4 sentence overview of what these selected books cover together in ${langName}",
  "overview_topics": ["Topic 1", "Topic 2", "Topic 3", "Topic 4", "Topic 5"],
  "suggested_questions": ["Question 1 in ${langName}", "Question 2 in ${langName}", "Question 3 in ${langName}"]
}`,
    messages: [{ role: 'user', content: `Selected Books:\n${combinedBookNotes}` }],
  });

  const parsedOverview = safeParseJson<{
    title?: string;
    overview_summary?: string;
    overview_topics?: string[];
    suggested_questions?: string[];
  }>(overviewCompletion.text, {});

  const sourcesHash = [...bookIds].sort().join(',');

  // CRITICAL RULE: Never overwrite title or overview_summary if user_edited is true
  const nextTitle = notebook.user_edited
    ? notebook.title
    : (parsedOverview.title || notebook.title).trim().slice(0, 120);
  const nextSummary = notebook.user_edited
    ? notebook.overview_summary
    : (parsedOverview.overview_summary || combinedBookNotes).trim();

  const nextTopics = Array.isArray(parsedOverview.overview_topics)
    ? parsedOverview.overview_topics.slice(0, 6).map(String)
    : notebook.overview_topics || [];
  const nextQuestions = Array.isArray(parsedOverview.suggested_questions)
    ? parsedOverview.suggested_questions.slice(0, 4).map(String)
    : notebook.suggested_questions || [];

  const { data: updated, error: updErr } = await supabase
    .from('notebooks')
    .update({
      title: nextTitle,
      overview_summary: nextSummary,
      overview_topics: nextTopics,
      suggested_questions: nextQuestions,
      last_sources_hash: sourcesHash,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('user_id', ctx.user.id)
    .select('*')
    .single();

  if (updErr || !updated) {
    return NextResponse.json(
      { error: updErr?.message || 'Failed to save notebook overview.' },
      { status: 500 }
    );
  }

  return NextResponse.json({
    notebook: {
      ...updated,
      bookIds,
    },
  });
}
