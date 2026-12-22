import { Layers } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { fetchAllRows } from '@/lib/supabase/pagination';
import { AdminPageHeader } from '@/components/admin/AdminPrimitives';
import { AdminCategoriesClient } from '@/components/admin/AdminCategoriesClient';
import type { CategoryRecord } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function AdminCategoriesPage() {
  const ctx = await getAuthContext();
  let categories: CategoryRecord[] = [];
  const bookCounts: Record<string, number> = {};

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    const [catsRes, allBookCats] = await Promise.all([
      supabase.from('categories').select('*').order('sort_order', { ascending: true }).order('id', { ascending: true }),
      fetchAllRows<{ category_id: string | null }>((from, to) =>
        supabase.from('books').select('category_id').order('id', { ascending: true }).range(from, to)
      ),
    ]);
    categories = (catsRes.data as CategoryRecord[]) ?? [];
    for (const b of allBookCats) {
      if (b.category_id) {
        bookCounts[b.category_id] = (bookCounts[b.category_id] || 0) + 1;
      }
    }
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Disciplines"
        subtitle="The 40 Maktaba Shamela disciplines readers browse by. Add, rename, reorder or remove them."
        icon={Layers}
      />

      <AdminCategoriesClient categories={categories} bookCounts={bookCounts} />
    </div>
  );
}
