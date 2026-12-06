import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { getProviderAvailability } from '@/lib/ai/providers';
import { getCachedLibraryCatalog } from '@/lib/library/catalogCache';

/**
 * GET /api/v1/research/providers
 * Returns configured status for Google Gemini (`gemini-4-hydrogen`) (never exposes keys),
 * plus published books & categories for scope selection.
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

  const tier = ctx.profile?.subscription_tier || 'free';
  const expiresAt = ctx.profile?.subscription_expires_at || null;
  const hasActivePremium =
    tier === 'premium' && (!expiresAt || new Date(expiresAt).getTime() > Date.now());

  const books = catalog.books.map((b) => ({
    id: b.id,
    slug: b.slug,
    title_ar: b.title_ar,
    title_en: b.title_en,
    category_id: b.category_id,
    madhhab: b.madhhab,
  }));

  const categories = catalog.categories.map((c) => ({
    id: c.id,
    slug: c.slug,
    name_ar: c.name_ar,
    name_en: c.name_en,
  }));

  const authors = catalog.authors
    .filter((a) => a.books.length > 0)
    .map((a) => ({
      id: a.id,
      name_ar: a.name_ar,
      name_en: a.name_en,
      bookIds: a.books.map((b) => b.id),
    }));

  return NextResponse.json({
    providers,
    books,
    authors,
    categories,
    isAdmin: ctx.isAdmin,
    isPremium: hasActivePremium,
  });
}
