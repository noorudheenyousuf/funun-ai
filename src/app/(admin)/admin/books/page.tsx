import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { fetchAllRows } from '@/lib/supabase/pagination';
import { AdminBooksClient, type AdminBookRow } from '@/components/admin/AdminBooksClient';
import { compactRanks } from '@/lib/library/topRank';

export const dynamic = 'force-dynamic';

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || '';

export default async function AdminBooksPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await getAuthContext();
  const sp = await searchParams;

  const initial = {
    q: one(sp.q),
    status: ['published', 'draft', 'archived'].includes(one(sp.status)) ? one(sp.status) : 'all',
    index: ['indexed', 'pending'].includes(one(sp.index)) ? one(sp.index) : 'all',
    cat: one(sp.cat) || 'all',
    author: one(sp.author) || 'all',
    sort: ['discipline', 'newest', 'oldest', 'title', 'volumes'].includes(one(sp.sort)) ? one(sp.sort) : 'discipline',
  };

  let books: AdminBookRow[] = [];
  let categories: { id: string; name_en: string; name_ar: string }[] = [];
  let authors: { id: string; name_ar: string }[] = [];
  let topReady = false;

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    // Only the columns the list needs: sending every column of every book made the page heavy.
    const [rawBooks, catsRes, authorRows, bookAuthors] = await Promise.all([
      fetchAllRows<{
        id: string;
        slug: string;
        title_ar: string;
        title_en: string | null;
        publication_status: string;
        category_id: string | null;
        madhhab: string | null;
        total_volumes: number;
        is_indexed_in_qdrant: boolean | null;
        created_at: string;
      }>((from, to) =>
        supabase
          .from('books')
          .select('id, slug, title_ar, title_en, publication_status, category_id, madhhab, total_volumes, is_indexed_in_qdrant, created_at')
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to)
      ),
      supabase.from('categories').select('id, name_en, name_ar').order('sort_order', { ascending: true }),
      fetchAllRows<{ id: string; name_ar: string }>((from, to) =>
        supabase.from('authors').select('id, name_ar').order('name_ar', { ascending: true }).order('id', { ascending: true }).range(from, to)
      ),
      fetchAllRows<{ book_id: string; author_id: string }>((from, to) =>
        supabase.from('book_authors').select('book_id, author_id').order('book_id', { ascending: true }).order('author_id', { ascending: true }).range(from, to)
      ),
    ]);

    categories = (catsRes.data as typeof categories) ?? [];
    // Asked for on its own so the list still works before migration 0031 is run
    const ranks = await supabase.from('books').select('id, top_rank').not('top_rank', 'is', null).limit(1000);
    topReady = !ranks.error;
    const topRankById = new Map((ranks.data ?? []).map((r) => [r.id as string, r.top_rank as number]));
    const authorName = new Map(authorRows.map((a) => [a.id, a.name_ar]));
    const byBook = new Map<string, string[]>();
    for (const rel of bookAuthors) {
      const list = byBook.get(rel.book_id) || [];
      list.push(rel.author_id);
      byBook.set(rel.book_id, list);
    }
    const usedAuthors = new Set<string>();
    books = compactRanks(rawBooks.map((b) => {
      const ids = byBook.get(b.id) || [];
      ids.forEach((i) => usedAuthors.add(i));
      return {
        id: b.id,
        slug: b.slug,
        title_ar: b.title_ar,
        title_en: b.title_en || '',
        status: b.publication_status,
        categoryId: b.category_id,
        madhhab: b.madhhab || '',
        volumes: b.total_volumes || 1,
        indexed: Boolean(b.is_indexed_in_qdrant),
        createdAt: b.created_at,
        topRank: topRankById.get(b.id) ?? null,
        authorIds: ids,
        authorNames: ids.map((i) => authorName.get(i)).filter(Boolean) as string[],
      };
    }));
    authors = authorRows.filter((a) => usedAuthors.has(a.id));
  }

  return <AdminBooksClient books={books} categories={categories} authors={authors} initial={initial} topReady={topReady} />;
}
