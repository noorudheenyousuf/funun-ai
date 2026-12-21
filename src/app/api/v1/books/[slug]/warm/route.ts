import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getCachedBookStaticBundle } from '@/lib/library/bookCache';
import { loadCompressedVolume } from '@/lib/library/compressedStorage';

export const maxDuration = 30;

/**
 * GET /api/v1/books/[slug]/warm
 * Pre-warms the book's target compressed HuggingFace volume in server RAM LRU cache
 * when an authenticated user lands on Book Details, making "Start / Continue Reading" open near-instantly.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const ctx = await getAuthContext();
  if (!ctx.user || ctx.profile?.is_active === false) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  // Each warm can pull a multi-MB volume file, so cap it per user (admins are exempt)
  if (!ctx.isAdmin) {
    const supabase = await createServerSupabaseClient();
    const { data: allowed } = await supabase.rpc('consume_rate_limit', {
      p_scope: 'book_warm',
      p_limit: 60,
      p_window_seconds: 60,
    });
    if (allowed === false) {
      return NextResponse.json({ error: 'Too many requests. Please slow down.' }, { status: 429 });
    }
  }

  const { slug } = await context.params;
  const { searchParams } = new URL(request.url);
  const targetPage = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);

  const bundle = await getCachedBookStaticBundle(slug);
  const targetVol =
    bundle?.volumes.find(
      (v) => Boolean(v.storage_path) && targetPage >= v.start_page && targetPage <= v.end_page
    ) ?? bundle?.volumes.find((v) => Boolean(v.storage_path));
  const storagePath = targetVol?.storage_path;

  if (!storagePath) {
    return NextResponse.json({ warmed: false });
  }

  const vol = await loadCompressedVolume(storagePath);
  return NextResponse.json({ warmed: Boolean(vol) });
}
