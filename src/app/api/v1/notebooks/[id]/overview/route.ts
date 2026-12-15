import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { generateCompletion, getFlashGeminiModel } from '@/lib/ai/providers';
import { cleanShamelaPlainText } from '@/lib/arabic/shamelaMarkup';

export const maxDuration = 60;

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
    supabase.from('book_summaries').select('*').in('book_id', bookIds),
  ]);

  const summaryByBookId = new Map<string, { summary_ar: string; key_topics: string[] }>();
  for (const s of cachedSummaries || []) {
    summaryByBookId.set(s.book_id, {
      summary_ar: s.summary_ar || '',
      key_topics: Array.isArray(s.key_topics) ? (s.key_topics as string[]) : [],
    });
  }

  const missingBooks = (bookRows || []).filter((b) => !summaryByBookId.has(b.id));

  // Fetch opening sample pages in parallel ONLY for books missing from book_summaries
  const missingSamplesMap = new Map<string, string>();
  if (missingBooks.length > 0) {
    const sampleResults = await Promise.all(
      missingBooks.map(async (book) => {
        const { data: samplePages } = await supabase
          .from('pages')
          .select('page_number, content_text')
          .eq('book_id', book.id)
          .order('page_number', { ascending: true })
          .limit(2);
        const excerpt = (samplePages || [])
          .map((p) => cleanShamelaPlainText(p.content_text || '').slice(0, 900))
          .filter(Boolean)
          .join(' | ');
        return { id: book.id, excerpt };
      })
    );
    for (const r of sampleResults) {
      missingSamplesMap.set(r.id, r.excerpt);
    }
  }

  const outputLang = body.outputLanguage || notebook.output_language || 'ml';
  const langName =
    outputLang === 'ar' ? 'Arabic' : outputLang === 'en' ? 'English' : 'Malayalam';

  const booksContext = (bookRows || [])
    .map((b) => {
      const cached = summaryByBookId.get(b.id);
      if (cached) {
        return `- [CACHED] book_id="${b.id}" | Title: ${b.title_ar} | Summary: ${cached.summary_ar} | Topics: ${cached.key_topics.join(', ')}`;
      }
      const excerpt = missingSamplesMap.get(b.id) || '';
      return `- [NEEDS_SUMMARY] book_id="${b.id}" | Title: ${b.title_ar} (${b.title_en || ''}) | Subject: ${b.subject || ''} | Desc: ${b.description_ar || ''} | Excerpt: ${excerpt || 'Metadata only'}`;
    })
    .join('\n');

  // Single fast batched Gemini Flash call: generates missing per-book summaries + Notebook Overview together
  let parsed: {
    missing_book_summaries?: Array<{
      book_id?: string;
      summary_ar?: string;
      key_topics?: string[];
    }>;
    title?: string;
    overview_summary?: string;
    overview_topics?: string[];
    suggested_questions?: string[];
  } = {};
  let usedModel = getFlashGeminiModel();

  try {
    const completion = await generateCompletion({
      provider: 'gemini',
      model: getFlashGeminiModel(),
      isAdmin: ctx.isAdmin,
      temperature: 0.15,
      maxTokens: 1800,
      systemPrompt: `You are Funun AI LLM. Given the selected classical books below:
1. For every book marked [NEEDS_SUMMARY], write a concise 2-sentence Arabic summary and up to 4 key topics.
2. Synthesize a combined Notebook Overview in ${langName}.
Return ONLY valid JSON (no markdown fences) with this exact shape:
{
  "missing_book_summaries": [
    { "book_id": "uuid", "summary_ar": "...", "key_topics": ["...", "..."] }
  ],
  "title": "Short scholarly notebook title in ${langName} (max 60 chars)",
  "overview_summary": "3-4 sentence overview in ${langName}",
  "overview_topics": ["Topic 1", "Topic 2", "Topic 3", "Topic 4", "Topic 5"],
  "suggested_questions": ["Question 1 in ${langName}", "Question 2 in ${langName}", "Question 3 in ${langName}"]
}`,
      messages: [{ role: 'user', content: booksContext }],
    });
    usedModel = completion.model;
    parsed = safeParseJson(completion.text, {});
  } catch {
    // Graceful fallback so Start Notebook always succeeds even if Gemini is temporarily busy
    const firstTitle = (bookRows || [])[0]?.title_ar || notebook.title;
    parsed = {
      title: firstTitle.slice(0, 60),
      overview_summary: (bookRows || [])
        .map((b) => `${b.title_ar}${b.subject ? ` (${b.subject})` : ''}`)
        .join(' • '),
      overview_topics: (bookRows || []).map((b) => b.subject || b.title_ar).slice(0, 5),
      suggested_questions: [],
    };
  }

  // Persist newly generated book summaries once into shared book_summaries cache
  if (serviceClient && missingBooks.length > 0) {
    const generatedList = Array.isArray(parsed.missing_book_summaries)
      ? parsed.missing_book_summaries
      : [];
    const upsertRows = missingBooks.map((b) => {
      const match = generatedList.find((g) => g.book_id === b.id);
      return {
        book_id: b.id,
        summary_ar: (match?.summary_ar || b.description_ar || b.title_ar).trim(),
        key_topics: Array.isArray(match?.key_topics)
          ? match!.key_topics.slice(0, 6).map(String)
          : [],
        model_used: usedModel,
        updated_at: new Date().toISOString(),
      };
    });
    if (upsertRows.length > 0) {
      await serviceClient
        .from('book_summaries')
        .upsert(upsertRows, { onConflict: 'book_id' });
    }
  }

  const sourcesHash = [...bookIds].sort().join(',');

  // CRITICAL RULE: Never overwrite title or overview_summary if user_edited is true
  const nextTitle = notebook.user_edited
    ? notebook.title
    : (parsed.title || notebook.title).trim().slice(0, 120);
  const nextSummary = notebook.user_edited
    ? notebook.overview_summary
    : (parsed.overview_summary || booksContext).trim();

  const nextTopics = Array.isArray(parsed.overview_topics)
    ? parsed.overview_topics.slice(0, 6).map(String)
    : notebook.overview_topics || [];
  const nextQuestions = Array.isArray(parsed.suggested_questions)
    ? parsed.suggested_questions.slice(0, 4).map(String)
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
