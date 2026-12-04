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

/**
 * User Action: Save a private scholarly note attached to a book/page.
 */
export async function savePersonalNoteAction(params: {
  bookId?: string | null;
  pageId?: string | null;
  textBlockId?: string | null;
  title: string;
  content: string;
  tags?: string[];
}): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.isConfigured || !ctx.user) {
    return { ok: false, error: 'Database not configured.' };
  }

  const title = params.title.trim();
  const content = params.content.trim();
  if (!title || !content) {
    return { ok: false, error: 'Please enter both a title and note content.' };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from('personal_notes').insert({
    user_id: ctx.user.id,
    book_id: params.bookId || null,
    page_id: params.pageId || null,
    text_block_id: params.textBlockId || null,
    title,
    content,
    tags: params.tags || [],
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath('/notes');
  return { ok: true };
}
