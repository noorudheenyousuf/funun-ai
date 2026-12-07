import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';

/**
 * GET /api/v1/catalog?q=...
 * Fast normalized Arabic search across book titles and author names.
 */
export async function GET(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return NextResponse.json({ results: [] }, { status: 200 });
  }
  if (!ctx.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  if (searchParams.get('disciplines') === '1') {
    const supabase = await createServerSupabaseClient();
    const [{ data: cats }, { data: books }] = await Promise.all([
      supabase
        .from('categories')
        .select('id, slug, name_ar, name_en, sort_order')
        .order('sort_order', { ascending: true }),
      supabase
        .from('books')
        .select('category_id')
        .eq('publication_status', 'published'),
    ]);

    const counts = new Map<string, number>();
    for (const b of books || []) {
      if (b.category_id) {
        counts.set(b.category_id, (counts.get(b.category_id) || 0) + 1);
      }
    }

    const disciplines = (cats || [])
      .map((c) => ({
        id: c.id as string,
        slug: c.slug as string,
        name_ar: c.name_ar as string,
        name_en: c.name_en as string,
        book_count: counts.get(c.id) || 0,
      }))
      .filter((d) => d.book_count > 0);

    return NextResponse.json({ disciplines });
  }

  const raw = (searchParams.get('q') || '').trim();
  if (raw.length < 2) {
    return NextResponse.json({ results: [] });
  }

  // Escape LIKE wildcards before calling RPC
  const escaped = raw.replace(/[%_\\]/g, '\\$&');
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('search_catalog', {
    p_query: escaped,
    p_limit: 20,
  });

  if (error) {
    return NextResponse.json({ error: error.message, results: [] }, { status: 500 });
  }

  return NextResponse.json({ results: data ?? [] });
}
