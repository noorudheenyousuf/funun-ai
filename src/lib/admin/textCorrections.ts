// ============================================================================
// FUNUN AI — Admin-only: accept / reject / retry a reader "text error" report.
// SERVER ONLY. Callers must already have verified `ctx.isAdmin` (see the routes under
// /api/v1/admin/text-reports). Uses the service-role client for the writes.
//
// Accept = 1. keep the old page text in page_text_versions
//          2. store the corrected page in page_text_overrides (source of truth)
//          3. mark the report `pending_reindex`
//          4. rebuild the page's Qdrant points; on success mark `resolved`,
//             on failure leave `pending_reindex` + the error, so a retry button can finish it.
// ============================================================================

import type { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { loadRawPageText } from '@/lib/library/pageText';
import { locateSelection } from '@/lib/arabic/textMatch';
import { reindexPage } from '@/lib/admin/reindex/reindexPage';

type ServerSupabase = Awaited<ReturnType<typeof createServerSupabaseClient>>;

export class CorrectionError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface CorrectionOutcome {
  status: 'resolved' | 'pending_reindex' | 'rejected';
  message?: string;
}

interface ReportRow {
  id: string;
  book_id: string;
  volume_number: number;
  page_number: number;
  selected_text: string;
  context_before: string;
  context_after: string;
  status: string;
}

interface BookRow {
  id: string;
  slug: string;
  title_ar: string;
  category_id: string | null;
}

function requireDb() {
  const db = createServiceRoleClient();
  if (!db) throw new CorrectionError(503, 'Server database key is not configured.');
  return db;
}

async function loadReportAndBook(reportId: string) {
  const db = requireDb();
  const { data: report, error } = await db
    .from('text_reports')
    .select('id, book_id, volume_number, page_number, selected_text, context_before, context_after, status')
    .eq('id', reportId)
    .maybeSingle();
  if (error) throw new CorrectionError(500, error.message);
  if (!report) throw new CorrectionError(404, 'Report not found.');

  const { data: book } = await db
    .from('books')
    .select('id, slug, title_ar, category_id')
    .eq('id', (report as ReportRow).book_id)
    .maybeSingle();
  if (!book) throw new CorrectionError(404, 'The book of this report no longer exists.');
  return { db, report: report as ReportRow, book: book as BookRow };
}

async function writeAudit(
  adminId: string,
  action: string,
  reportId: string,
  metadata: Record<string, unknown>
) {
  try {
    const db = requireDb();
    await db.from('audit_logs').insert({
      actor_user_id: adminId,
      action,
      target_table: 'text_reports',
      target_record_id: reportId,
      metadata,
    });
  } catch {
    /* audit failures must never block the correction */
  }
}

function shortError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.slice(0, 400);
}

/** Rebuilds Qdrant for the page and moves the report to resolved / pending_reindex. */
async function reindexAndFinish(params: {
  report: ReportRow;
  book: BookRow;
  rawText: string;
  adminId: string;
}): Promise<CorrectionOutcome> {
  const { report, book, rawText, adminId } = params;
  const db = requireDb();
  try {
    await reindexPage({
      bookId: book.id,
      slug: book.slug,
      titleAr: book.title_ar,
      categoryId: book.category_id,
      volumeNumber: report.volume_number,
      pageNumber: report.page_number,
      rawText,
    });
  } catch (err) {
    const message = shortError(err);
    await db
      .from('text_reports')
      .update({ status: 'pending_reindex', admin_note: `Qdrant re-index failed: ${message}` })
      .eq('id', report.id);
    return { status: 'pending_reindex', message };
  }

  await db
    .from('text_reports')
    .update({
      status: 'resolved',
      admin_note: null,
      resolved_at: new Date().toISOString(),
      resolved_by: adminId,
    })
    .eq('id', report.id);
  return { status: 'resolved' };
}

export async function acceptTextReport(params: {
  supabase: ServerSupabase;
  reportId: string;
  /** Text that replaces the reported selection. */
  finalText: string;
  adminId: string;
}): Promise<CorrectionOutcome> {
  const { supabase, reportId, adminId } = params;
  const finalText = params.finalText.replace(/\r\n/g, '\n');
  const { db, report, book } = await loadReportAndBook(reportId);

  if (report.status !== 'new') {
    throw new CorrectionError(409, `This report is already "${report.status}".`);
  }

  const rawPage = await loadRawPageText(supabase, book.id, report.volume_number, report.page_number);
  if (!rawPage) throw new CorrectionError(404, 'The page text could not be loaded.');

  const loc = locateSelection(rawPage, report.selected_text, {
    before: report.context_before,
    after: report.context_after,
  });
  if (!loc) {
    throw new CorrectionError(
      409,
      'The reported text was not found on the page any more (it may already have been corrected).'
    );
  }

  const newRaw = rawPage.slice(0, loc.start) + finalText + rawPage.slice(loc.end);
  if (newRaw === rawPage) throw new CorrectionError(400, 'The final text is identical to the current text.');

  // 1. keep the previous text
  const version = await db.from('page_text_versions').insert({
    book_id: book.id,
    volume_number: report.volume_number,
    page_number: report.page_number,
    old_text: rawPage,
    new_text: newRaw,
    report_id: report.id,
    changed_by: adminId,
  });
  if (version.error) throw new CorrectionError(500, `Could not save the old version: ${version.error.message}`);

  // 2. store the corrected page (what the reader / AI loaders now serve)
  const override = await db.from('page_text_overrides').upsert(
    {
      book_id: book.id,
      volume_number: report.volume_number,
      page_number: report.page_number,
      text: newRaw,
      updated_by: adminId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'book_id,volume_number,page_number' }
  );
  if (override.error) throw new CorrectionError(500, `Could not save the correction: ${override.error.message}`);

  // 3 + 4. mark pending, then re-index
  await db
    .from('text_reports')
    .update({ status: 'pending_reindex', admin_note: null, resolved_by: adminId })
    .eq('id', report.id);

  const outcome = await reindexAndFinish({ report, book, rawText: newRaw, adminId });
  await writeAudit(adminId, 'ACCEPT_TEXT_REPORT', report.id, {
    book_id: book.id,
    volume_number: report.volume_number,
    page_number: report.page_number,
    result: outcome.status,
  });
  return outcome;
}

export async function retryTextReportReindex(params: {
  reportId: string;
  adminId: string;
}): Promise<CorrectionOutcome> {
  const { reportId, adminId } = params;
  const { db, report, book } = await loadReportAndBook(reportId);
  if (report.status !== 'pending_reindex') {
    throw new CorrectionError(409, `Only reports waiting for re-index can be retried (this one is "${report.status}").`);
  }

  const { data: override } = await db
    .from('page_text_overrides')
    .select('text')
    .eq('book_id', book.id)
    .eq('volume_number', report.volume_number)
    .eq('page_number', report.page_number)
    .maybeSingle();
  if (!override?.text) throw new CorrectionError(404, 'The saved correction for this page was not found.');

  const outcome = await reindexAndFinish({ report, book, rawText: override.text as string, adminId });
  await writeAudit(adminId, 'RETRY_TEXT_REPORT_REINDEX', report.id, { result: outcome.status });
  return outcome;
}

export async function rejectTextReport(params: {
  reportId: string;
  reason: string;
  adminId: string;
}): Promise<CorrectionOutcome> {
  const { reportId, adminId } = params;
  const reason = params.reason.trim().slice(0, 1000);
  const { db, report } = await loadReportAndBook(reportId);
  if (report.status !== 'new') {
    throw new CorrectionError(409, `This report is already "${report.status}".`);
  }
  const { error } = await db
    .from('text_reports')
    .update({
      status: 'rejected',
      admin_note: reason || null,
      resolved_at: new Date().toISOString(),
      resolved_by: adminId,
    })
    .eq('id', report.id);
  if (error) throw new CorrectionError(500, error.message);
  await writeAudit(adminId, 'REJECT_TEXT_REPORT', report.id, { reason: reason || null });
  return { status: 'rejected' };
}
