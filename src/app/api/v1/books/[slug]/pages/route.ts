import { NextResponse, type NextRequest } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { loadPageBlocksFromStorage } from '@/lib/library/compressedStorage';

export const maxDuration = 30;

/**
 * GET /api/v1/books/[slug]/pages?start=2&limit=5
 * Read-only paginated endpoint for Scrollable Mode lazy loading in TurathiReader.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ pages: [], hasMore: false }, { status: 503 });
  }

  const ctx = await getAuthContext();
  if (!ctx.user || ctx.profile?.is_active === false) {
    return NextResponse.json({ error: 'Authentication required.', pages: [] }, { status: 401 });
  }

  const { slug } = await context.params;
  const { searchParams } = new URL(request.url);
  const start = Math.max(1, Number.parseInt(searchParams.get('start') || '1', 10) || 1);
  const limit = Math.min(10, Math.max(1, Number.parseInt(searchParams.get('limit') || '8', 10) || 8));
  const editionIdParam = searchParams.get('editionId')?.trim() || '';

  const supabase = await createServerSupabaseClient();

  let editionId = editionIdParam;
  if (!editionId) {
    const { data: book } = await supabase
      .from('books')
      .select('id')
      .eq('slug', slug)
      .maybeSingle();

    if (!book) {
      return NextResponse.json({ error: 'Book not found', pages: [] }, { status: 404 });
    }

    const { data: edition } = await supabase
      .from('book_editions')
      .select('id')
      .eq('book_id', book.id)
      .order('is_default', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!edition) {
      return NextResponse.json({ pages: [], hasMore: false });
    }
    editionId = edition.id;
  }

  const { data: pageRows } = await supabase
    .from('pages')
    .select('id, volume_id, volume_number, volume_label, page_number, printed_page_number')
    .eq('edition_id', editionId)
    .gte('page_number', start)
    .order('page_number', { ascending: true })
    .limit(limit + 1);

  const allRows = pageRows || [];
  const hasMore = allRows.length > limit;
  const slice = allRows.slice(0, limit);

  if (slice.length === 0) {
    // Zero-DB-bloat fallback: synthesize pages directly from volumes.storage_path (HuggingFace / R2 / Storage)
    const { data: volRows } = await supabase
      .from('volumes')
      .select('id, volume_number, volume_label, start_page, end_page, storage_path')
      .eq('edition_id', editionId)
      .order('volume_number', { ascending: true });

    const typedVols = (volRows || []) as Array<{
      id: string;
      volume_number: number;
      volume_label?: string | null;
      start_page: number;
      end_page: number;
      storage_path?: string | null;
    }>;

    const maxEndPage = typedVols.reduce((acc, v) => Math.max(acc, v.end_page || 0), 0);
    if (maxEndPage === 0 || start > maxEndPage) {
      return NextResponse.json({ pages: [], hasMore: false });
    }

    const synthPages: Array<{
      page: {
        id: string;
        volume_id: string;
        volume_number: number;
        volume_label: string | null;
        page_number: number;
        printed_page_number: number | null;
      };
      blocks: Array<{ id: string; block_position: number; original_text: string; block_type: string }>;
    }> = [];

    for (let pNum = start; pNum < start + limit && pNum <= maxEndPage; pNum++) {
      const vol = typedVols.find(
        (v) => v.storage_path && pNum >= v.start_page && pNum <= v.end_page
      );
      if (!vol?.storage_path) continue;
      const gzBlocks = await loadPageBlocksFromStorage(vol.storage_path, pNum);
      if (gzBlocks.length > 0) {
        synthPages.push({
          page: {
            id: `gz-page-${vol.id}-${pNum}`,
            volume_id: vol.id,
            volume_number: vol.volume_number,
            volume_label: vol.volume_label ?? null,
            page_number: pNum,
            printed_page_number: pNum,
          },
          blocks: gzBlocks,
        });
      }
    }

    return NextResponse.json(
      {
        pages: synthPages,
        hasMore: start + limit <= maxEndPage,
      },
      {
        headers: {
          'Cache-Control': 'private, max-age=300, stale-while-revalidate=3600',
        },
      }
    );
  }

  const pageIds = slice.map((p) => p.id);
  const { data: blockRows } = await supabase
    .from('text_blocks')
    .select('id, page_id, block_position, original_text, block_type')
    .in('page_id', pageIds)
    .order('block_position', { ascending: true });

  const blocksByPage = new Map<
    string,
    Array<{ id: string; block_position: number; original_text: string; block_type: string }>
  >();

  for (const b of blockRows || []) {
    const list = blocksByPage.get(b.page_id) || [];
    list.push({
      id: b.id,
      block_position: b.block_position,
      original_text: b.original_text,
      block_type: b.block_type,
    });
    blocksByPage.set(b.page_id, list);
  }

  // Fallback to compressed volume storage for any page whose text_blocks were offloaded
  const missingPages = slice.filter((p) => (blocksByPage.get(p.id) || []).length === 0);
  if (missingPages.length > 0) {
    const volIds = Array.from(new Set(missingPages.map((p) => p.volume_id)));
    const { data: volRows } = await supabase
      .from('volumes')
      .select('id, storage_path')
      .in('id', volIds);

    const pathByVol = new Map<string, string>();
    for (const v of volRows || []) {
      if (v.storage_path) pathByVol.set(v.id, v.storage_path);
    }

    await Promise.all(
      missingPages.map(async (p) => {
        const sp = pathByVol.get(p.volume_id);
        if (!sp) return;
        const gzBlocks = await loadPageBlocksFromStorage(sp, p.page_number);
        if (gzBlocks.length > 0) {
          blocksByPage.set(p.id, gzBlocks);
        }
      })
    );
  }

  const pages = slice.map((p) => ({
    page: p,
    blocks: blocksByPage.get(p.id) || [],
  }));

  return NextResponse.json(
    { pages, hasMore },
    {
      headers: {
        // Signed-in readers only, so never a shared (CDN) cache
        'Cache-Control': 'private, max-age=300, stale-while-revalidate=3600',
      },
    }
  );
}
