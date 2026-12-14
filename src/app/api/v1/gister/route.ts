import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getCachedLibraryCatalog } from '@/lib/library/catalogCache';
import { runGisterDeepResearch } from '@/lib/ai/rag';
import type { ChatTurn } from '@/lib/ai/providers';

interface GisterPostBody {
  question?: string;
  bookIds?: string[];
  history?: ChatTurn[];
}

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return NextResponse.json({ error: 'Supabase is not configured yet.' }, { status: 503 });
  }
  if (!ctx.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const supabase = await createServerSupabaseClient();
  const [{ data: creditRow }, catalog] = await Promise.all([
    supabase
      .from('gister_credits')
      .select('plan_tier, monthly_gister_credits, used_gister_credits, reset_at')
      .eq('user_id', ctx.user.id)
      .maybeSingle(),
    getCachedLibraryCatalog(),
  ]);

  const credits = creditRow
    ? {
        plan_tier: creditRow.plan_tier,
        monthly_gister_credits: creditRow.monthly_gister_credits,
        used_gister_credits: creditRow.used_gister_credits,
        remaining: Math.max(0, creditRow.monthly_gister_credits - creditRow.used_gister_credits),
        reset_at: creditRow.reset_at,
      }
    : {
        plan_tier: 'free',
        monthly_gister_credits: 10,
        used_gister_credits: 0,
        remaining: 10,
        reset_at: null,
      };

  const books = catalog.books.map((b) => ({
    id: b.id,
    slug: b.slug,
    title_ar: b.title_ar,
    title_en: b.title_en,
    category_name_en: b.categoryNameEn,
    author_name_ar: b.authorNameAr,
  }));

  return NextResponse.json({
    credits,
    books,
    isAdmin: ctx.isAdmin,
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

  let body: GisterPostBody;
  try {
    body = (await request.json()) as GisterPostBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const question = (body.question || '').trim();
  if (question.length < 2) {
    return NextResponse.json(
      { error: 'Please enter a research question (at least 2 characters).' },
      { status: 400 }
    );
  }

  const bookIds = Array.isArray(body.bookIds) ? body.bookIds.filter(Boolean) : [];
  const history = Array.isArray(body.history)
    ? body.history
        .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
        .slice(-8)
    : [];

  const supabase = await createServerSupabaseClient();

  if (!ctx.isAdmin) {
    const { data: allowed } = await supabase.rpc('consume_rate_limit', {
      p_scope: 'gister_chat',
      p_limit: 8,
      p_window_seconds: 60,
    });
    if (allowed === false) {
      return NextResponse.json(
        { error: 'Rate limit exceeded. Please wait a minute before running another deep research.' },
        { status: 429 }
      );
    }
  }

  const enforceCredits = !ctx.isAdmin && process.env.GISTER_ENFORCE_CREDITS === 'true';
  const { data: creditResult } = await supabase.rpc('consume_gister_credit', {
    p_enforce_limit: enforceCredits,
  });

  if (creditResult && creditResult.allowed === false) {
    return NextResponse.json(
      {
        error: 'Monthly Gister Studio credit limit reached. Upgrade to Pro for 35 monthly deep research dossiers.',
        credits: creditResult,
      },
      { status: 402 }
    );
  }

  try {
    const result = await runGisterDeepResearch({
      supabase,
      question,
      provider: 'gemini',
      scope: bookIds.length > 0 ? 'selected_books' : 'all',
      bookIds,
      history,
      isAdmin: ctx.isAdmin,
    });

    return NextResponse.json({
      answer: result.answer,
      citations: result.citations,
      searchTermsUsed: result.searchTermsUsed,
      stage1Model: result.stage1Model,
      stage2Model: result.stage2Model,
      usedFallback: result.usedFallback,
      credits: creditResult || null,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gister Deep Research failed.';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
