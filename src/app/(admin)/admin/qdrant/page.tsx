import { Sparkles } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { fetchAllRows } from '@/lib/supabase/pagination';
import {
  getQdrantBookVectorCounts,
  getQdrantBookVectorCountsFast,
  getQdrantCollectionStatus,
} from '@/lib/search/qdrant';
import { AdminPageHeader } from '@/components/admin/AdminPrimitives';
import { AdminQdrantClient, type QdrantBookRow } from '@/components/admin/AdminQdrantClient';

export const dynamic = 'force-dynamic';

type VolumeRow = {
  book_id: string;
  is_indexed_in_qdrant: boolean | null;
  total_pages: number | null;
  storage_path?: string | null;
  expected_chunks?: number | null;
};

// expected_chunks exists after migration 0023; before it, fall back so the page still loads.
async function fetchVolumes(supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>): Promise<VolumeRow[]> {
  const run = (cols: string) =>
    fetchAllRows<VolumeRow>((from, to) =>
      supabase
        .from('volumes')
        .select(cols)
        .order('book_id', { ascending: true })
        .order('volume_number', { ascending: true })
        .range(from, to)
    );
  try {
    return await run('book_id, is_indexed_in_qdrant, total_pages, storage_path, expected_chunks');
  } catch {
    return run('book_id, is_indexed_in_qdrant, total_pages, storage_path');
  }
}

export default async function AdminQdrantPage() {
  const ctx = await getAuthContext();
  const qdrantStatus = await getQdrantCollectionStatus();

  let books: QdrantBookRow[] = [];
  let countsKnown = true;

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    const [rawBooks, volumes] = await Promise.all([
      fetchAllRows<{
        id: string;
        slug: string;
        title_ar: string;
        title_en: string | null;
        publication_status: string;
        category_id: string | null;
        is_indexed_in_qdrant: boolean | null;
      }>((from, to) =>
        supabase
          .from('books')
          .select('id, slug, title_ar, title_en, publication_status, category_id, is_indexed_in_qdrant')
          .order('id', { ascending: true })
          .range(from, to)
      ),
      fetchVolumes(supabase),
    ]);

    // One facet request; fall back to one count per book only if the facet API is unavailable.
    let counts = await getQdrantBookVectorCountsFast();
    if (!counts && qdrantStatus.reachable) {
      counts = await getQdrantBookVectorCounts(rawBooks.map((b) => b.id));
    }
    if (!counts) {
      countsKnown = false;
      counts = {};
    }

    const vol = new Map<string, { n: number; indexed: number; pages: number; expected: number; counted: number; indexable: number }>();
    for (const v of volumes) {
      const e = vol.get(v.book_id) || { n: 0, indexed: 0, pages: 0, expected: 0, counted: 0, indexable: 0 };
      e.n += 1;
      if (v.is_indexed_in_qdrant) e.indexed += 1;
      e.pages += v.total_pages || 0;
      if (v.storage_path) e.indexable += 1;
      if (typeof v.expected_chunks === 'number') {
        e.expected += v.expected_chunks;
        e.counted += 1;
      }
      vol.set(v.book_id, e);
    }

    books = rawBooks.map((b) => {
      const v = vol.get(b.id);
      return {
        id: b.id,
        slug: b.slug,
        title_ar: b.title_ar,
        title_en: b.title_en || '',
        status: b.publication_status,
        categoryId: b.category_id,
        vectors: counts![b.id] || 0,
        volumes: v?.n ?? 0,
        volumesIndexed: v?.indexed ?? 0,
        pages: v?.pages ?? 0,
        expected: v && v.indexable > 0 && v.counted >= v.indexable && v.expected > 0 ? v.expected : null,
        flagIndexed: Boolean(b.is_indexed_in_qdrant),
      };
    });
  }

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Search index"
        subtitle="Which books readers can search, and how many vectors each one holds in Qdrant."
        icon={Sparkles}
      />
      <AdminQdrantClient
        books={books}
        countsKnown={countsKnown}
        collection={qdrantStatus.collection}
        status={{
          reachable: qdrantStatus.reachable,
          state: qdrantStatus.status,
          points: qdrantStatus.pointsCount ?? 0,
          vectorSize: qdrantStatus.vectorSize ?? 768,
        }}
      />
    </div>
  );
}
