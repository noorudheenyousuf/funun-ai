'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAdminUser, requireAuthenticatedUser } from '@/lib/auth/guards';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toNullableUuid(val: string | null | undefined): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  return UUID_RE.test(trimmed) ? trimmed : null;
}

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
    page_id: toNullableUuid(params.pageId),
    text_block_id: toNullableUuid(params.textBlockId),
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
 * Delete a user bookmark from Workspace.
 */
export async function deleteBookmarkAction(
  id: string
): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.isConfigured || !ctx.user) {
    return { ok: false, error: 'Database not configured.' };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from('bookmarks')
    .delete()
    .eq('id', id)
    .eq('user_id', ctx.user.id);
  if (error) return { ok: false, error: error.message };

  revalidatePath('/bookmarks');
  revalidatePath('/workspace');
  return { ok: true };
}

/**
 * Update a user bookmark's label or quoted text from Workspace.
 */
export async function updateBookmarkAction(params: {
  id: string;
  label?: string;
  quotedOriginalText?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.isConfigured || !ctx.user) {
    return { ok: false, error: 'Database not configured.' };
  }

  const supabase = await createServerSupabaseClient();
  const updates: Record<string, string> = {};
  if (params.label !== undefined) {
    updates.label = params.label.trim();
  }
  if (params.quotedOriginalText !== undefined) {
    updates.quoted_original_text = params.quotedOriginalText.trim();
  }

  const { error } = await supabase
    .from('bookmarks')
    .update(updates)
    .eq('id', params.id)
    .eq('user_id', ctx.user.id);

  if (error) return { ok: false, error: error.message };

  revalidatePath('/bookmarks');
  revalidatePath('/workspace');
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
    page_id: toNullableUuid(params.pageId),
    text_block_id: toNullableUuid(params.textBlockId),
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

export interface AnnotationItem {
  id: string;
  text: string;
  hex: string;
  pageNumber: number;
}

/**
 * Save a colored highlight from the reader so it appears in Workspace → Annotations.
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
      page_id: toNullableUuid(params.pageId),
      title: params.title,
      content: text,
      tags: ['annotation', 'highlight', `color:${params.hex}`, `slug:${params.slug}`, `page:${params.pageNumber}`],
    })
    .select('id')
    .single();

  if (error) return { ok: false, error: error.message };

  revalidatePath('/workspace');
  return { ok: true, id: data?.id as string | undefined };
}

/**
 * Update an annotation's color and/or text from Workspace.
 */
export async function updateAnnotationAction(params: {
  id: string;
  hex?: string;
  text?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.isConfigured || !ctx.user) {
    return { ok: false, error: 'Database not configured.' };
  }

  const supabase = await createServerSupabaseClient();
  const { data: existing, error: readErr } = await supabase
    .from('personal_notes')
    .select('tags, content')
    .eq('id', params.id)
    .eq('user_id', ctx.user.id)
    .maybeSingle();
  if (readErr || !existing) return { ok: false, error: readErr?.message || 'Not found.' };

  const patch: Record<string, unknown> = {};
  if (params.hex) {
    patch.tags = ((existing.tags as string[] | null) || [])
      .filter((t) => !t.startsWith('color:'))
      .concat(`color:${params.hex}`);
  }
  if (typeof params.text === 'string' && params.text.trim()) {
    patch.content = params.text.trim();
  }

  const { error } = await supabase
    .from('personal_notes')
    .update(patch)
    .eq('id', params.id)
    .eq('user_id', ctx.user.id);
  if (error) return { ok: false, error: error.message };

  revalidatePath('/workspace');
  return { ok: true };
}

/**
 * Delete an annotation from Workspace (also removes the highlight from the reader).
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
 * Load this user's annotations for a book so Workspace edits/deletes reflect in the Library.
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

// ---------------------------------------------------------------------------
// Favorite Books — stored as `personal_notes` tagged `favorite_book`
// ---------------------------------------------------------------------------

export interface FavoriteBookItem {
  id: string;
  bookId: string;
  slug: string;
  titleAr: string;
  authorAr: string;
  createdAt: string;
}

export async function getFavoriteBooksAction(): Promise<FavoriteBookItem[]> {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.isConfigured || !ctx.user) return [];

  const supabase = await createServerSupabaseClient();
  const { data } = await supabase
    .from('personal_notes')
    .select('id, book_id, title, content, tags, created_at')
    .eq('user_id', ctx.user.id)
    .contains('tags', ['favorite_book'])
    .order('created_at', { ascending: false })
    .limit(200);

  return (data || []).map((row) => {
    const tags = (row.tags as string[] | null) || [];
    const slug = tags.find((t) => t.startsWith('slug:'))?.slice(5) || '';
    const authorAr = tags.find((t) => t.startsWith('author:'))?.slice(7) || '';
    return {
      id: row.id as string,
      bookId: (row.book_id as string) || '',
      slug,
      titleAr: (row.title as string) || '',
      authorAr,
      createdAt: row.created_at as string,
    };
  });
}

export async function toggleFavoriteBookAction(params: {
  bookId: string;
  slug: string;
  titleAr: string;
  authorAr?: string | null;
}): Promise<{ ok: boolean; favorited: boolean; error?: string }> {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.isConfigured || !ctx.user) {
    return { ok: false, favorited: false, error: 'Sign in required.' };
  }

  const supabase = await createServerSupabaseClient();
  const { data: existing } = await supabase
    .from('personal_notes')
    .select('id')
    .eq('user_id', ctx.user.id)
    .eq('book_id', params.bookId)
    .contains('tags', ['favorite_book'])
    .maybeSingle();

  if (existing?.id) {
    const { error } = await supabase
      .from('personal_notes')
      .delete()
      .eq('id', existing.id)
      .eq('user_id', ctx.user.id);
    if (error) return { ok: false, favorited: true, error: error.message };
    revalidatePath('/workspace');
    revalidatePath('/library');
    return { ok: true, favorited: false };
  }

  const tags = [
    'favorite_book',
    `slug:${params.slug}`,
    `book:${params.bookId}`,
    ...(params.authorAr ? [`author:${params.authorAr}`] : []),
  ];
  const { error } = await supabase.from('personal_notes').insert({
    user_id: ctx.user.id,
    book_id: params.bookId,
    title: params.titleAr,
    content: params.authorAr || params.titleAr,
    tags,
  });
  if (error) return { ok: false, favorited: false, error: error.message };

  revalidatePath('/workspace');
  revalidatePath('/library');
  return { ok: true, favorited: true };
}

export async function removeFavoriteBookAction(
  id: string
): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.isConfigured || !ctx.user) {
    return { ok: false, error: 'Sign in required.' };
  }
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from('personal_notes')
    .delete()
    .eq('id', id)
    .eq('user_id', ctx.user.id);
  if (error) return { ok: false, error: error.message };
  revalidatePath('/workspace');
  revalidatePath('/library');
  return { ok: true };
}

/**
 * Save an AI Research answer into Supabase personal_notes so it appears in Saved → AI Notes.
 */
export async function saveAiNoteAction(params: {
  question: string;
  answer: string;
  model?: string;
  msgId?: string;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.isConfigured || !ctx.user) {
    return { ok: false, error: 'Sign in required.' };
  }

  const answer = params.answer.trim();
  if (!answer) return { ok: false, error: 'Empty note.' };

  const title = params.question.trim() || 'AI Research Note';
  const tags = [
    'ai_note',
    ...(params.model ? [`model:${params.model}`] : []),
    ...(params.msgId ? [`msg:${params.msgId}`] : []),
  ];

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from('personal_notes')
    .insert({
      user_id: ctx.user.id,
      title,
      content: answer,
      tags,
    })
    .select('id')
    .single();

  if (error) return { ok: false, error: error.message };

  revalidatePath('/workspace');
  return { ok: true, id: data?.id as string | undefined };
}

/**
 * Delete a saved AI Note from Supabase personal_notes.
 */
export async function deleteAiNoteAction(
  id: string
): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.isConfigured || !ctx.user) {
    return { ok: false, error: 'Sign in required.' };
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
