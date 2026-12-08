'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAdminUser, requireAuthenticatedUser } from '@/lib/auth/guards';

/**
 * Admin Action: Publish or Unpublish a book (with automatic audit log).
 */
export async function adminSetBookStatusAction(formData: FormData) {
  const ctx = await requireAdminUser();
  if (!ctx.isConfigured || !ctx.user) {
    redirect('/admin/books?error=supabase_not_configured');
  }

  const bookId = String(formData.get('book_id') || '');
  const nextStatus = String(formData.get('next_status') || 'draft');

  if (!bookId || !['draft', 'published', 'archived'].includes(nextStatus)) {
    redirect('/admin/books?error=invalid_status');
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from('books')
    .update({ publication_status: nextStatus })
    .eq('id', bookId);

  if (error) {
    redirect(`/admin/books?error=${encodeURIComponent(error.message)}`);
  }

  await supabase.from('audit_logs').insert({
    actor_user_id: ctx.user.id,
    action: `BOOK_STATUS_${nextStatus.toUpperCase()}`,
    target_table: 'books',
    target_record_id: bookId,
    metadata: { publication_status: nextStatus },
  });

  revalidatePath('/admin/books');
  revalidatePath('/library');
  redirect('/admin/books?message=book_status_updated');
}

/**
 * User Action: Bookmark a page or save a verbatim Arabic quotation.
 */
export async function saveBookmarkAction(params: {
  bookId: string;
  editionId: string;
  volumeId: string;
  pageId: string;
  textBlockId?: string | null;
  bookmarkType: 'page' | 'quotation';
  quotedOriginalText?: string | null;
  label?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.isConfigured || !ctx.user) {
    return { ok: false, error: 'Database not configured.' };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from('bookmarks').insert({
    user_id: ctx.user.id,
    book_id: params.bookId,
    edition_id: params.editionId,
    volume_id: params.volumeId,
    page_id: params.pageId,
    text_block_id: params.textBlockId || null,
    bookmark_type: params.bookmarkType,
    quoted_original_text: params.quotedOriginalText || null,
    label: params.label || '',
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath('/bookmarks');
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Annotations (colored text highlights) — stored as lightweight `personal_notes`
// rows tagged: annotation, highlight, color:<hex>, slug:<book-slug>, page:<n>
// ---------------------------------------------------------------------------

export interface AnnotationItem {
  id: string;
  text: string;
  hex: string;
  pageNumber: number;
}

function buildAnnotationTags(slug: string, pageNumber: number, hex: string): string[] {
  return ['annotation', 'highlight', `color:${hex}`, `slug:${slug}`, `page:${pageNumber}`];
}

/**
 * User Action: Save a colored highlight from the reader (shown in Workspace → Annotations).
 */
export async function saveAnnotationAction(params: {
  bookId: string;
  pageId: string;
  slug: string;
  pageNumber: number;
  title: string;
  text: string;
  hex: string;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.isConfigured || !ctx.user) {
    return { ok: false, error: 'Database not configured.' };
  }

  const text = params.text.trim();
  if (!text) return { ok: false, error: 'Empty selection.' };

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from('personal_notes')
    .insert({
      user_id: ctx.user.id,
      book_id: params.bookId,
      page_id: params.pageId,
      title: params.title,
      content: text,
      tags: buildAnnotationTags(params.slug, params.pageNumber, params.hex),
    })
    .select('id')
    .single();

  if (error) return { ok: false, error: error.message };

  revalidatePath('/workspace');
  return { ok: true, id: data?.id as string | undefined };
}

/**
 * User Action: Change the color of an existing annotation.
 */
export async function updateAnnotationColorAction(
  id: string,
  hex: string
): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.isConfigured || !ctx.user) {
    return { ok: false, error: 'Database not configured.' };
  }

  const supabase = await createServerSupabaseClient();
  const { data: existing, error: readErr } = await supabase
    .from('personal_notes')
    .select('tags')
    .eq('id', id)
    .eq('user_id', ctx.user.id)
    .maybeSingle();
  if (readErr || !existing) return { ok: false, error: readErr?.message || 'Not found.' };

  const nextTags = ((existing.tags as string[] | null) || [])
    .filter((t) => !t.startsWith('color:'))
    .concat(`color:${hex}`);

  const { error } = await supabase
    .from('personal_notes')
    .update({ tags: nextTags })
    .eq('id', id)
    .eq('user_id', ctx.user.id);
  if (error) return { ok: false, error: error.message };

  revalidatePath('/workspace');
  return { ok: true };
}

/**
 * User Action: Delete an annotation (removes the highlight from the reader too).
 */
export async function deleteAnnotationAction(
  id: string
): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.isConfigured || !ctx.user) {
    return { ok: false, error: 'Database not configured.' };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from('personal_notes')
    .delete()
    .eq('id', id)
    .eq('user_id', ctx.user.id);
  if (error) return { ok: false, error: error.message };

  revalidatePath('/workspace');
  return { ok: true };
}

/**
 * User Action: Load this user's annotations for one book (used by the reader so
 * edits/deletions made in Workspace are always reflected in the Library).
 */
export async function getBookAnnotationsAction(
  bookId: string
): Promise<AnnotationItem[]> {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.isConfigured || !ctx.user) return [];

  const supabase = await createServerSupabaseClient();
  const { data } = await supabase
    .from('personal_notes')
    .select('id, content, tags')
    .eq('user_id', ctx.user.id)
    .eq('book_id', bookId)
    .contains('tags', ['annotation'])
    .limit(500);

  return (data || []).map((row) => {
    const tags = (row.tags as string[] | null) || [];
    const hex = tags.find((t) => t.startsWith('color:'))?.slice(6) || '#FDE047';
    const page = Number(tags.find((t) => t.startsWith('page:'))?.slice(5) || 0);
    return { id: row.id as string, text: row.content as string, hex, pageNumber: page };
  });
}
