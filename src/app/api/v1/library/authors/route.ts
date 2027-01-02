import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { getCachedLibraryCatalog } from '@/lib/library/catalogCache';
import { queryAuthors } from '@/lib/library/libraryQuery';

/** GET /api/v1/library/authors?q=&offset= : one page of authors for the library filter sheet. */
export async function GET(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return NextResponse.json({ error: 'Supabase is not configured yet.' }, { status: 503 });
  }
  if (!ctx.user || ctx.profile?.is_active === false) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const params = new URL(request.url).searchParams;
  const catalog = await getCachedLibraryCatalog();
  return NextResponse.json(
    queryAuthors(catalog, (params.get('q') || '').slice(0, 200), Number(params.get('offset')) || 0)
  );
}
