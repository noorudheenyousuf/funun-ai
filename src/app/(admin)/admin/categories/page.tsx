import { Layers } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { CategoryRecord } from '@/types/database';

export default async function AdminCategoriesPage() {
  const ctx = await getAuthContext();
  let categories: CategoryRecord[] = [];

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase
      .from('categories')
      .select('*')
      .order('sort_order', { ascending: true });
    categories = (data as CategoryRecord[]) ?? [];
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-5">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <Layers className="w-6 h-6 text-primary" />
          <span>Categories Manager • تصنيفات العلوم والفنون</span>
        </h1>
        <p className="text-xs text-muted-foreground mt-1">
          The 10 foundational Islamic sciences seeded via <code className="font-mono">0003_seed_categories_ai.sql</code>.
        </p>
      </div>

      {categories.length === 0 ? (
        <div className="rounded-2xl border border-border bg-surface p-8 text-center text-xs text-muted-foreground">
          Connect Supabase and run <code className="font-mono">0003_seed_categories_ai.sql</code> to load the 10 classical Islamic categories.
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-surface overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/60 border-b border-border text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">#</th>
                <th className="px-4 py-3 font-semibold">English Name</th>
                <th className="px-4 py-3 font-semibold">Arabic Name</th>
                <th className="px-4 py-3 font-semibold">Slug</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {categories.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-mono">{c.sort_order}</td>
                  <td className="px-4 py-3 font-semibold text-foreground">{c.name_en}</td>
                  <td className="px-4 py-3 font-classical text-base text-primary" dir="rtl">
                    {c.name_ar}
                  </td>
                  <td className="px-4 py-3 font-mono text-muted-foreground">{c.slug}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
