import { Layers } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { AdminEmptyState, AdminPageHeader } from '@/components/admin/AdminPrimitives';
import type { CategoryRecord } from '@/types/database';

export default async function AdminCategoriesPage() {
  const ctx = await getAuthContext();
  let categories: CategoryRecord[] = [];
  const bookCounts = new Map<string, number>();

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    const [catsRes, booksRes] = await Promise.all([
      supabase.from('categories').select('*').order('sort_order', { ascending: true }),
      supabase.from('books').select('category_id'),
    ]);
    categories = (catsRes.data as CategoryRecord[]) ?? [];
    for (const b of booksRes.data || []) {
      if (b.category_id) {
        bookCounts.set(b.category_id, (bookCounts.get(b.category_id) || 0) + 1);
      }
    }
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Categories Manager"
        subtitle="Core Islamic knowledge disciplines and classification taxonomy with associated book counts."
        icon={Layers}
      />

      {categories.length === 0 ? (
        <AdminEmptyState
          icon={Layers}
          title="No Categories Loaded"
          description="Connect Supabase and run 0003_seed_categories_ai.sql to load the classical Islamic disciplines."
        />
      ) : (
        <div className="rounded-2xl border border-[#E8E3D6] dark:border-border bg-white dark:bg-surface overflow-x-auto shadow-2xs">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FCFBF7] dark:bg-muted/60 border-b border-[#E8E3D6] dark:border-border text-[#777777] dark:text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">#</th>
                <th className="px-4 py-3 font-semibold">English Name</th>
                <th className="px-4 py-3 font-semibold">Arabic Name</th>
                <th className="px-4 py-3 font-semibold">Slug</th>
                <th className="px-4 py-3 font-semibold text-right">Books</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E3D6] dark:divide-border">
              {categories.map((c) => (
                <tr key={c.id} className="hover:bg-[#FCFBF7] dark:hover:bg-muted/30">
                  <td className="px-4 py-3 font-mono text-[#777777]">{c.sort_order}</td>
                  <td className="px-4 py-3 font-semibold text-[#292929] dark:text-foreground">
                    {c.name_en}
                  </td>
                  <td className="px-4 py-3 font-classical text-base text-[#967323] dark:text-primary" dir="rtl">
                    {c.name_ar}
                  </td>
                  <td className="px-4 py-3 font-mono text-[#777777]">{c.slug}</td>
                  <td className="px-4 py-3 text-right font-mono font-bold text-[#292929] dark:text-foreground">
                    {bookCounts.get(c.id) || 0}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
