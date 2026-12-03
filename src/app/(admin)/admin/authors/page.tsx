import { Users } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { AuthorRecord } from '@/types/database';

export default async function AdminAuthorsPage() {
  const ctx = await getAuthContext();
  let authors: AuthorRecord[] = [];

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase
      .from('authors')
      .select('*')
      .order('name_ar', { ascending: true })
      .limit(100);
    authors = (data as AuthorRecord[]) ?? [];
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-5">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <Users className="w-6 h-6 text-primary" />
          <span>Authors Manager • العلماء والمؤلفون</span>
        </h1>
        <p className="text-xs text-muted-foreground mt-1">
          Manage classical and contemporary Islamic scholars linked to books via <code className="font-mono">book_authors</code>.
        </p>
      </div>

      {authors.length === 0 ? (
        <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-2">
          <Users className="w-8 h-8 text-primary mx-auto" />
          <h2 className="text-base font-bold text-foreground">No Authors Imported Yet</h2>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Authors from Shamela <code className="font-mono">master.db</code> will be automatically deduplicated and populated here during Phase 2 import.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {authors.map((a) => (
            <div key={a.id} className="rounded-2xl border border-border bg-surface p-4 space-y-1">
              <h3 dir="rtl" lang="ar" className="font-classical text-lg font-bold text-foreground">
                {a.name_ar}
              </h3>
              <p className="text-xs text-muted-foreground">
                {a.madhhab} {a.death_year_hijri ? `• ت ${a.death_year_hijri} هـ` : ''}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
