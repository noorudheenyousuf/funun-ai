import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { getProviderAvailability } from '@/lib/ai/providers';
import { getCachedLibraryCatalog } from '@/lib/library/catalogCache';

/**
 * GET /api/v1/research/providers
 * Returns configured status for Gemini, ChatGPT, and Claude (never exposes keys),
 * plus published books & categories for research scope selection.
 */
export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return NextResponse.json(
      { error: 'Supabase is not configured yet.', providers: [], books: [], categories: [] },
      { status: 503 }
    );
  }
  if (!ctx.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const providers = getProviderAvailability();
  const catalog = await getCachedLibraryCatalog();

  const books = catalog.books.map((b) => ({
    id: b.id,
    slug: b.slug,
    title_ar: b.title_ar,
    title_en: b.title_en,
    category_id: b.category_id,
    madhhab: b.madhhab,
    total_volumes: b.total_volumes,
  }));

  const categories = catalog.categories.map((c) => ({
    id: c.id,
    slug: c.slug,
    name_ar: c.name_ar,
    name_en: c.name_en,
  }));

  return NextResponse.json({
    providers,
    books,
    categories,
    isAdmin: ctx.isAdmin,
  });
}
