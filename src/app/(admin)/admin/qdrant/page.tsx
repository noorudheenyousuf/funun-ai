import { Sparkles, ExternalLink, AlertCircle, BookOpen, Cpu, HardDrive } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { fetchAllRows } from '@/lib/supabase/pagination';
import { getQdrantBookVectorCounts, getQdrantCollectionStatus } from '@/lib/search/qdrant';
import { AdminPageHeader, AdminStatCard } from '@/components/admin/AdminPrimitives';
import { AdminQdrantClient, type QdrantBookRow } from '@/components/admin/AdminQdrantClient';
import type { BookRecord } from '@/types/database';
import { AreaChart, BarList, CHART_COLORS, Donut, Gauge } from '@/components/admin/charts';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const mb = 1024 * 1024;
  if (bytes >= mb) return `${(bytes / mb).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export default async function AdminQdrantPage() {
  const ctx = await getAuthContext();
  const qdrantStatus = await getQdrantCollectionStatus();

  let qdrantBooks: QdrantBookRow[] = [];

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    const books = await fetchAllRows<
      Pick<BookRecord, 'id' | 'slug' | 'title_ar' | 'title_en' | 'publication_status'>
    >((from, to) =>
      supabase
        .from('books')
        .select('id, slug, title_ar, title_en, publication_status')
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to)
    );

    const bookIds = books.map((b) => b.id);
    const [vectorCounts, pagesRes] = await Promise.all([
      getQdrantBookVectorCounts(bookIds),
      supabase.from('pages').select('book_id').in('book_id', bookIds).limit(50000),
    ]);

    const pageCounts = new Map<string, number>();
    for (const p of pagesRes.data || []) {
      const bid = p.book_id as string;
      pageCounts.set(bid, (pageCounts.get(bid) || 0) + 1);
    }

    qdrantBooks = books.map((b) => ({
      ...b,
      dbPages: pageCounts.get(b.id) || 0,
      qdrantVectors: vectorCounts[b.id] || 0,
    }));
  }

  const totalVectors = qdrantStatus.pointsCount ?? 0;
  const vectorSize = qdrantStatus.vectorSize ?? 768;
  // Raw float32 vector memory estimate (4 bytes per dimension)
  const estRawVectorBytes = totalVectors * vectorSize * 4;
  const indexedBookCount = qdrantBooks.filter((b) => b.qdrantVectors > 0).length;

  const notIndexed = qdrantBooks.filter((b) => b.dbPages > 0 && b.qdrantVectors === 0);
  const topIndexed = [...qdrantBooks]
    .filter((b) => b.qdrantVectors > 0)
    .sort((a, b) => b.qdrantVectors - a.qdrantVectors)
    .slice(0, 6);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Qdrant Vector DB"
        subtitle={`Live inspection of books and pages indexed in Qdrant Cloud collection "${qdrantStatus.collection}".`}
        icon={Sparkles}
        actions={
          <a
            href="https://aistudio.google.com/app/apikey"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E8E3D6] bg-white text-xs font-semibold text-[#967323] hover:border-[#C29D3D] transition-colors"
          >
            <span>Google AI Studio Billing</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <AdminStatCard
          label="Total Vectors"
          value={totalVectors.toLocaleString()}
          sublabel={qdrantStatus.reachable ? `Status: ${qdrantStatus.status || 'Online'}` : 'Unreachable'}
          icon={Sparkles}
        />
        <AdminStatCard
          label="Indexed Books"
          value={`${indexedBookCount} / ${qdrantBooks.length}`}
          sublabel="Books active in Qdrant"
          icon={BookOpen}
        />
        <AdminStatCard
          label="Est. Raw Vector Size"
          value={totalVectors > 0 ? formatBytes(estRawVectorBytes) : '0 B'}
          sublabel={`${vectorSize}d float32 estimate`}
          icon={HardDrive}
        />
        <AdminStatCard
          label="Gemini Credits / Tokens"
          value="Not Available"
          sublabel="Check Google AI Studio Billing"
          icon={Cpu}
        />
      </div>

      {qdrantBooks.length > 0 && (
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div className="rounded-2xl border border-[#E8E3D6] bg-white shadow-2xs p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#292929]">Search coverage</h2>
            <Donut
              size={110}
              centerValue={`${Math.round((indexedBookCount / qdrantBooks.length) * 100)}%`}
              centerLabel="indexed"
              segments={[
                { label: 'Searchable', value: indexedBookCount, color: CHART_COLORS.gold },
                { label: 'Not indexed', value: qdrantBooks.length - indexedBookCount, color: '#e1dccb' },
              ]}
            />
          </div>
          <div className="rounded-2xl border border-[#E8E3D6] bg-white shadow-2xs p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#292929]">Largest in the index</h2>
            <BarList
              rows={topIndexed.map((b) => ({ label: b.title_ar, value: b.qdrantVectors }))}
              emptyText="Nothing indexed yet."
            />
          </div>
          <div className="rounded-2xl border border-[#E8E3D6] bg-white shadow-2xs p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#292929]">Waiting to be indexed</h2>
            <BarList
              color={CHART_COLORS.red}
              rows={notIndexed.slice(0, 6).map((b) => ({ label: b.title_ar, value: b.dbPages, hint: 'pages' }))}
              emptyText="Every book with pages is indexed."
            />
          </div>
        </section>
      )}

      <div className="rounded-2xl border border-[#E8E3D6] bg-white px-4 py-3 text-[11px] text-[#777777] flex items-start gap-2 shadow-2xs">
        <AlertCircle className="w-4 h-4 text-[#C29D3D] shrink-0 mt-0.5" />
        <span>
          Google Gemini API does not expose remaining billing credits or past indexing token totals via <code className="font-mono">GEMINI_API_KEY</code>. Use the <strong>Google AI Studio Billing</strong> button above to view your live credit balance.
        </span>
      </div>

      <AdminQdrantClient books={qdrantBooks} totalQdrantPoints={totalVectors} />
    </div>
  );
}
