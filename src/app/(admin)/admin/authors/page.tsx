import { UsersRound } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { AdminPageHeader } from '@/components/admin/AdminPrimitives';
import { AdminAuthorsClient, type AdminAuthorRow } from '@/components/admin/AdminAuthorsClient';
import type { AuthorRecord } from '@/types/database';

export default async function AdminAuthorsPage() {
  const ctx = await getAuthContext();
  let authorRows: AdminAuthorRow[] = [];

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    const [authorsRes, relRes] = await Promise.all([
      supabase.from('authors').select('*').order('name_ar', { ascending: true }).limit(300),
      supabase.from('book_authors').select('author_id'),
    ]);

    const counts = new Map<string, number>();
    for (const r of relRes.data || []) {
      counts.set(r.author_id, (counts.get(r.author_id) || 0) + 1);
    }

    const authors = (authorsRes.data as AuthorRecord[]) ?? [];
    authorRows = authors.map((a) => ({
      ...a,
      bookCount: counts.get(a.id) || 0,
    }));
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Authors Manager"
        subtitle="Manage classical and contemporary Islamic scholars linked to books via book_authors."
        icon={UsersRound}
      />
      <AdminAuthorsClient authors={authorRows} />
    </div>
  );
}
