import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { loadRawPageText } from '@/lib/library/pageText';
import { extractContext, locateSelection } from '@/lib/arabic/textMatch';

export const maxDuration = 30;

interface TextReportBody {
  bookId?: string;
  volumeNumber?: number;
  pageNumber?: number;
  /** Pages the rendered block may come from (the reader merges heading-only pages into the next one). */
  candidatePages?: number[];
  selectedText?: string;
  suggestedText?: string;
  note?: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toInt(v: unknown): number | null {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 1_000_000 ? n : null;
}

/**
 * POST /api/v1/reports/text
 * Saves a reader "Report error". The selection is matched back onto the stored page text on the
 * server (harakat / markup / whitespace tolerant) so the saved context words come from the real
 * page text, not from the browser. If the selection cannot be matched (e.g. it spans a title and
 * a paragraph) the report is still saved, with empty context, and `matched: false` is returned.
 */
export async function POST(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return NextResponse.json({ error: 'Supabase is not configured yet.' }, { status: 503 });
  }
  if (!ctx.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  let body: TextReportBody;
  try {
    body = (await request.json()) as TextReportBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const bookId = (body.bookId || '').trim();
  const volumeNumber = toInt(body.volumeNumber) ?? 1;
  const pageNumber = toInt(body.pageNumber);
  const selectedText = (body.selectedText || '').trim();
  const suggestedRaw = (body.suggestedText || '').trim();
  const note = (body.note || '').trim();

  if (!UUID_RE.test(bookId) || !pageNumber) {
    return NextResponse.json({ error: 'Book and page are required.' }, { status: 400 });
  }
  if (selectedText.length < 1 || selectedText.length > 4000) {
    return NextResponse.json({ error: 'Selected text must be 1–4,000 characters.' }, { status: 400 });
  }
  if (suggestedRaw.length > 4000 || note.length > 2000) {
    return NextResponse.json({ error: 'Correction or note is too long.' }, { status: 400 });
  }
  // Treat an unchanged "correct text" box as no suggestion
  const suggestedText = suggestedRaw && suggestedRaw !== selectedText ? suggestedRaw : null;

  const supabase = await createServerSupabaseClient();

  if (!ctx.isAdmin) {
    const { data: allowed } = await supabase.rpc('consume_rate_limit', {
      p_scope: 'text_report',
      p_limit: 20,
      p_window_seconds: 600,
    });
    if (allowed === false) {
      return NextResponse.json({ error: 'Too many reports. Please try again shortly.' }, { status: 429 });
    }
  }

  // Match the selection onto the stored page text (primary page first, then merged-in pages)
  const candidates = Array.from(
    new Set(
      [pageNumber, ...(Array.isArray(body.candidatePages) ? body.candidatePages : [])]
        .map(toInt)
        .filter((n): n is number => n !== null)
    )
  ).slice(0, 6);

  let resolvedPage = pageNumber;
  let contextBefore = '';
  let contextAfter = '';
  let matched = false;

  for (const candidate of candidates) {
    const raw = await loadRawPageText(supabase, bookId, volumeNumber, candidate);
    if (!raw) continue;
    const hit = locateSelection(raw, selectedText);
    if (!hit) continue;
    const around = extractContext(raw, hit.start, hit.end, 6);
    resolvedPage = candidate;
    contextBefore = around.before;
    contextAfter = around.after;
    matched = true;
    break;
  }

  const { data: inserted, error } = await supabase
    .from('text_reports')
    .insert({
      user_id: ctx.user.id,
      book_id: bookId,
      volume_number: volumeNumber,
      page_number: resolvedPage,
      selected_text: selectedText,
      context_before: contextBefore,
      context_after: contextAfter,
      suggested_text: suggestedText,
      note: note || null,
    })
    .select('id')
    .single();

  if (error || !inserted) {
    return NextResponse.json({ error: 'Could not save the report.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true, id: inserted.id, matched, pageNumber: resolvedPage });
}
