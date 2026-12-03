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
