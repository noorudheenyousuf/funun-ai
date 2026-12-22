'use server';

import { revalidatePath } from 'next/cache';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAdminUser } from '@/lib/auth/guards';
import { writeAdminAudit } from '@/lib/admin/audit';
import { deleteQdrantBookPoints } from '@/lib/search/qdrant';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Admin Action: take one book out of the search index.
 * Deletes its Qdrant vectors and clears the index flags so search stops routing to it.
 * Putting it back means re-indexing with index_qdrant_vectors.py (uses Gemini quota).
 */
export async function adminRemoveBookFromIndexAction(
  bookId: string
): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAdminUser();
  if (!ctx.isConfigured || !ctx.user) return { ok: false, error: 'Admin access required.' };
  if (!UUID_RE.test(bookId)) return { ok: false, error: 'Invalid book.' };

  const supabase = await createServerSupabaseClient();
  const { data: book } = await supabase.from('books').select('title_ar').eq('id', bookId).maybeSingle();
  if (!book) return { ok: false, error: 'Book not found.' };

  const del = await deleteQdrantBookPoints(bookId);
  if (!del.ok) return { ok: false, error: del.error };

  // Flags are only hints, but search routing reads the volume one: clear both.
  await supabase.from('volumes').update({ is_indexed_in_qdrant: false }).eq('book_id', bookId);
  await supabase.from('books').update({ is_indexed_in_qdrant: false }).eq('id', bookId);

  await writeAdminAudit(supabase, {
    actorId: ctx.user.id,
    action: 'BOOK_REMOVED_FROM_INDEX',
    table: 'books',
    recordId: bookId,
    metadata: { name: book.title_ar },
  });

  revalidatePath('/admin/qdrant');
  revalidatePath('/admin/books');
  return { ok: true };
}
