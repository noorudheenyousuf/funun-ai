import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { getCachedLibraryCatalog } from '@/lib/library/catalogCache';
import { pickBooks, queryBooks } from '@/lib/library/libraryQuery';

/**
 * GET /api/v1/library/books?q=&category=&author=&madhhab=&sort=&offset=
 * One page of published books. `?slugs=a,b` returns just those books.
 */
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

  const slugs = params.get('slugs');
  if (slugs !== null) {
    return NextResponse.json({ books: pickBooks(catalog, [], slugs.split(',').slice(0, 50)) });
  }

  return NextResponse.json(
    queryBooks(catalog, {
      q: (params.get('q') || '').slice(0, 200),
      category: params.get('category') || '',
      author: params.get('author') || '',
      madhhab: params.get('madhhab') || '',
      sort: params.get('sort') || '',
      offset: Number(params.get('offset')) || 0,
    })
  );
}
