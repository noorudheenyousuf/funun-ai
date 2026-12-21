import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { loadRawPageText } from '@/lib/library/pageText';
import { locateSelection, stripMarkupTags } from '@/lib/arabic/textMatch';
import { isUuid, requireAdminApi } from '@/lib/admin/adminApi';

export const maxDuration = 30;

const tidy = (s: string) => stripMarkupTags(s).replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();

/**
 * GET /api/v1/admin/text-reports/:id  (admin only)
 * The report + the page it points at, split into before / selected / after so the admin UI can
 * highlight the reported text, plus the current text of the selection for the side-by-side view.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireAdminApi();
  if ('response' in guard) return guard.response;

  const { id } = await context.params;
  if (!isUuid(id)) return NextResponse.json({ error: 'Invalid report id.' }, { status: 400 });

  const db = createServiceRoleClient();
  if (!db) return NextResponse.json({ error: 'Server database key is not configured.' }, { status: 503 });

  const { data: report } = await db.from('text_reports').select('*').eq('id', id).maybeSingle();
  if (!report) return NextResponse.json({ error: 'Report not found.' }, { status: 404 });

  const { data: book } = await db
    .from('books')
    .select('id, slug, title_ar')
    .eq('id', report.book_id)
    .maybeSingle();

  const supabase = await createServerSupabaseClient();
  const rawPage = await loadRawPageText(supabase, report.book_id, report.volume_number, report.page_number);

  let page: { before: string; selected: string; after: string } | null = null;
  if (rawPage) {
    const loc = locateSelection(rawPage, report.selected_text, {
      before: report.context_before,
      after: report.context_after,
    });
    if (loc) {
      page = {
        before: tidy(rawPage.slice(0, loc.start)),
        selected: tidy(rawPage.slice(loc.start, loc.end)),
        after: tidy(rawPage.slice(loc.end)),
      };
    }
  }

  const { data: override } = await db
    .from('page_text_overrides')
    .select('updated_at')
    .eq('book_id', report.book_id)
    .eq('volume_number', report.volume_number)
    .eq('page_number', report.page_number)
    .maybeSingle();

  return NextResponse.json({
    report,
    book: book ? { slug: book.slug, title_ar: book.title_ar } : null,
    page, // null = the reported text is no longer found on the page
    pageLoaded: Boolean(rawPage),
    hasOverride: Boolean(override),
  });
}
