'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { fetchAllRows } from '@/lib/supabase/pagination';
import { writeAdminAudit } from '@/lib/admin/audit';
import { DISCIPLINE_COLOURS_KEY } from '@/lib/admin/displaySettings';
import { isPaletteColour, parseDisciplineColours, type DisciplineColours } from '@/lib/library/disciplineColours';
import { checkStorageQuota } from '@/lib/library/quota';
import { requireAdminUser, requireAuthenticatedUser } from '@/lib/auth/guards';

/** Invalidates the cached library catalog / book bundles immediately (admin edits must show at once). */
function invalidateLibraryCatalog() {
  try {
    updateTag('library-catalog');
  } catch {
    // updateTag is only valid inside Server Actions; ignore if called elsewhere
  }
}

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
  const { data: before } = await supabase
    .from('books')
    .select('title_ar, publication_status')
    .eq('id', bookId)
    .maybeSingle();
  const { error } = await supabase
    .from('books')
    .update({ publication_status: nextStatus })
    .eq('id', bookId);

  if (error) {
    redirect(`/admin/books?error=${encodeURIComponent(error.message)}`);
  }

  await writeAdminAudit(supabase, {
    actorId: ctx.user.id,
    action: `BOOK_STATUS_${nextStatus.toUpperCase()}`,
    table: 'books',
    recordId: bookId,
    metadata: { name: before?.title_ar ?? null, from: before?.publication_status ?? null, to: nextStatus },
  });

  revalidatePath('/admin/books');
  invalidateLibraryCatalog();
  revalidatePath('/library');
  redirect('/admin/books?message=book_status_updated');
}

/**
 * Admin Action: publish, unpublish or archive one or many books without leaving the page.
 */
export async function adminSetBooksStatusAction(params: {
  bookIds: string[];
  status: 'draft' | 'published' | 'archived';
}): Promise<{ ok: boolean; error?: string; count?: number }> {
  const ctx = await requireAdminUser();
  if (!ctx.isConfigured || !ctx.user) return { ok: false, error: 'Admin access required.' };
  if (!['draft', 'published', 'archived'].includes(params.status)) {
    return { ok: false, error: 'Invalid status.' };
  }
  const ids = params.bookIds.filter((id) => UUID_RE.test(id)).slice(0, 500);
  if (ids.length === 0) return { ok: false, error: 'Select at least one book.' };

  const supabase = await createServerSupabaseClient();
  const single =
    ids.length === 1
      ? (await supabase.from('books').select('title_ar, publication_status').eq('id', ids[0]).maybeSingle()).data
      : null;
  const { error } = await supabase.from('books').update({ publication_status: params.status }).in('id', ids);
  if (error) return { ok: false, error: error.message };

  await writeAdminAudit(supabase, {
    actorId: ctx.user.id,
    action: `BOOK_STATUS_${params.status.toUpperCase()}`,
    table: 'books',
    recordId: ids.length === 1 ? ids[0] : null,
    metadata:
      ids.length === 1
        ? { name: single?.title_ar ?? null, from: single?.publication_status ?? null, to: params.status }
        : { count: ids.length, to: params.status },
  });

  revalidatePath('/admin/books');
  invalidateLibraryCatalog();
  revalidatePath('/library');
  return { ok: true, count: ids.length };
}

/**
 * User Action: Bookmark a page or save a verbatim Arabic quotation.
 */
export async function saveBookmarkAction(params: {
  bookId: string;
  editionId: string;
  volumeId: string;
  pageId: string | null;
  textBlockId?: string | null;
  bookmarkType: 'page' | 'quotation';
  quotedOriginalText?: string | null;
  label?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.isConfigured || !ctx.user) {
    return { ok: false, error: 'Database not configured.' };
  }

  {
    const full = await checkStorageQuota(ctx.user.id, ctx.isAdmin);
    if (full) return { ok: false, error: full };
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

  {
    const full = await checkStorageQuota(ctx.user.id, ctx.isAdmin);
    if (full) return { ok: false, error: full };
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
  pageId: string | null;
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

  {
    const full = await checkStorageQuota(ctx.user.id, ctx.isAdmin);
    if (full) return { ok: false, error: full };
  }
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

  {
    const full = await checkStorageQuota(ctx.user.id, ctx.isAdmin);
    if (full) return { ok: false, favorited: false, error: full };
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

function slugifyCategory(input: string): string {
  const ascii = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (ascii.length >= 2) return ascii.slice(0, 60);
  return `cat-${Date.now().toString(36)}`;
}

/**
 * Changes the saved discipline colours (one JSON row in app_settings, keyed by category slug).
 * Only called from the admin actions below. Returns an error message, or null when saved.
 */
async function changeDisciplineColours(
  adminId: string,
  change: (colours: DisciplineColours) => void
): Promise<string | null> {
  const db = createServiceRoleClient() ?? (await createServerSupabaseClient());
  const { data, error: readError } = await db
    .from('app_settings')
    .select('value')
    .eq('key', DISCIPLINE_COLOURS_KEY)
    .maybeSingle();
  if (readError) return readError.message;
  const before = parseDisciplineColours(data?.value);
  const next = { ...before };
  change(next);
  if (JSON.stringify(next) === JSON.stringify(before)) return null;
  const { error } = await db
    .from('app_settings')
    .upsert(
      { key: DISCIPLINE_COLOURS_KEY, value: next, updated_by: adminId, updated_at: new Date().toISOString() },
      { onConflict: 'key' }
    );
  if (error) return error.message;
  revalidatePath('/', 'layout');
  return null;
}

/**
 * Admin Action: Create a new book category.
 */
export async function adminCreateCategoryAction(params: {
  name_ar: string;
  name_en: string;
  slug?: string;
  sort_order?: number;
  colour?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAdminUser();
  if (!ctx.isConfigured || !ctx.user) {
    return { ok: false, error: 'Admin access required.' };
  }

  const nameAr = params.name_ar.trim();
  const nameEn = params.name_en.trim();
  if (!nameAr || !nameEn) {
    return { ok: false, error: 'Both Arabic and English category names are required.' };
  }

  const slug = slugifyCategory(params.slug?.trim() || nameEn);
  const sortOrder = Number.isFinite(params.sort_order) ? Number(params.sort_order) : 50;

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from('categories').insert({
    slug,
    name_ar: nameAr,
    name_en: nameEn,
    sort_order: sortOrder,
  });

  if (error) {
    return {
      ok: false,
      error: /duplicate|unique/i.test(error.message)
        ? 'A discipline with this link name already exists. Change the link name.'
        : error.message,
    };
  }

  await writeAdminAudit(supabase, {
    actorId: ctx.user.id,
    action: 'CATEGORY_CREATED',
    table: 'categories',
    metadata: { name: nameEn, name_ar: nameAr },
  });

  const { colour } = params;
  const colourError = isPaletteColour(colour)
    ? await changeDisciplineColours(ctx.user.id, (c) => {
        c[slug] = colour;
      })
    : null;
  if (colourError) console.error('[disciplines] colour not saved:', colourError);

  revalidatePath('/admin/categories');
  revalidatePath('/admin/books');
  invalidateLibraryCatalog();
  revalidatePath('/library');
  revalidatePath('/categories');
  return { ok: true };
}

/**
 * Admin Action: Update an existing category's name or sort order.
 */
export async function adminUpdateCategoryAction(params: {
  id: string;
  name_ar: string;
  name_en: string;
  sort_order?: number;
  slug?: string;
  colour?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAdminUser();
  if (!ctx.isConfigured || !ctx.user) {
    return { ok: false, error: 'Admin access required.' };
  }

  const supabase = await createServerSupabaseClient();
  if (!params.name_ar.trim() || !params.name_en.trim()) {
    return { ok: false, error: 'Both Arabic and English names are required.' };
  }
  const { data: before } = await supabase
    .from('categories')
    .select('name_en, name_ar, sort_order, slug')
    .eq('id', params.id)
    .maybeSingle();
  const patch: Record<string, unknown> = {
    name_ar: params.name_ar.trim(),
    name_en: params.name_en.trim(),
  };
  if (Number.isFinite(params.sort_order)) patch.sort_order = Number(params.sort_order);
  const newSlug = params.slug?.trim().toLowerCase();
  if (newSlug && newSlug !== before?.slug) {
    if (before?.slug === 'needs-review') {
      return { ok: false, error: 'The needs-review link name is used by the importer and cannot change.' };
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(newSlug)) {
      return { ok: false, error: 'Link name can only use lowercase letters, numbers and dashes.' };
    }
    patch.slug = newSlug;
  }
  const { error } = await supabase.from('categories').update(patch).eq('id', params.id);

  if (error) {
    return {
      ok: false,
      error: /duplicate|unique/i.test(error.message)
        ? 'A discipline with this link name already exists. Change the link name.'
        : error.message,
    };
  }

  // Colours are stored by link name, so a renamed link takes its colour along.
  const { colour } = params;
  const oldSlug = before?.slug as string | undefined;
  const finalSlug = (patch.slug as string | undefined) ?? oldSlug;
  const colourError = finalSlug
    ? await changeDisciplineColours(ctx.user.id, (c) => {
        const kept = isPaletteColour(colour) ? colour : oldSlug ? c[oldSlug] : undefined;
        if (oldSlug && oldSlug !== finalSlug) delete c[oldSlug];
        if (kept) c[finalSlug] = kept;
      })
    : null;

  await writeAdminAudit(supabase, {
    actorId: ctx.user.id,
    action: 'CATEGORY_UPDATED',
    table: 'categories',
    recordId: params.id,
    metadata: { name: params.name_en.trim(), from: before?.name_en ?? null, to: params.name_en.trim() },
  });

  revalidatePath('/admin/categories');
  revalidatePath('/admin/books');
  invalidateLibraryCatalog();
  revalidatePath('/library');
  revalidatePath('/categories');
  if (colourError) return { ok: false, error: 'The names were saved, but the colour was not. Try again.' };
  return { ok: true };
}

/**
 * Admin Action: Delete a category. If books are inside, `moveToId` says where they go;
 * without it the call refuses and reports how many books are inside.
 */
export async function adminDeleteCategoryAction(
  id: string,
  moveToId?: string
): Promise<{ ok: boolean; error?: string; bookCount?: number }> {
  const ctx = await requireAdminUser();
  if (!ctx.isConfigured || !ctx.user) {
    return { ok: false, error: 'Admin access required.' };
  }

  const supabase = await createServerSupabaseClient();
  const { data: before } = await supabase.from('categories').select('name_en, slug').eq('id', id).maybeSingle();
  if (!before) return { ok: false, error: 'Discipline not found.' };
  if (before.slug === 'needs-review') {
    return { ok: false, error: 'The needs-review discipline is used by the importer and cannot be deleted.' };
  }

  const { count } = await supabase.from('books').select('id', { count: 'exact', head: true }).eq('category_id', id);
  const bookCount = count ?? 0;
  if (bookCount > 0) {
    if (!moveToId || !UUID_RE.test(moveToId) || moveToId === id) {
      return { ok: false, bookCount, error: `${bookCount} books are in this discipline. Choose where to move them.` };
    }
    const moved = await supabase
      .from('books')
      .update({ category_id: moveToId, category_locked: true })
      .eq('category_id', id);
    if (moved.error) {
      if (/category_locked/i.test(moved.error.message)) {
        const retry = await supabase.from('books').update({ category_id: moveToId }).eq('category_id', id);
        if (retry.error) return { ok: false, error: retry.error.message };
      } else {
        return { ok: false, error: moved.error.message };
      }
    }
  }

  const { error } = await supabase.from('categories').delete().eq('id', id);
  if (error) return { ok: false, error: error.message };

  await writeAdminAudit(supabase, {
    actorId: ctx.user.id,
    action: 'CATEGORY_DELETED',
    table: 'categories',
    recordId: id,
    metadata: { name: before.name_en, moved: bookCount },
  });

  const colourError = await changeDisciplineColours(ctx.user.id, (c) => {
    delete c[before.slug];
  });
  if (colourError) console.error('[disciplines] colour not removed:', colourError);

  revalidatePath('/admin/categories');
  revalidatePath('/admin/books');
  invalidateLibraryCatalog();
  revalidatePath('/library');
  revalidatePath('/categories');
  return { ok: true, bookCount };
}

/**
 * Admin Action: put a book at a place in its discipline's Top 10 (null removes it).
 */
export async function adminSetBookTopRankAction(params: {
  bookId: string;
  rank: number | null;
}): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAdminUser();
  if (!ctx.isConfigured || !ctx.user) {
    return { ok: false, error: 'Admin access required.' };
  }
  const { bookId, rank } = params;
  if (!UUID_RE.test(bookId) || (rank !== null && !(Number.isInteger(rank) && rank >= 1 && rank <= 10))) {
    return { ok: false, error: 'Choose a place from 1 to 10.' };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('set_book_top_rank', { p_book: bookId, p_rank: rank });
  if (error) return { ok: false, error: error.message };

  const { data: book } = await supabase.from('books').select('title_ar').eq('id', bookId).maybeSingle();
  await writeAdminAudit(supabase, {
    actorId: ctx.user.id,
    action: 'BOOK_TOP_RANK_SET',
    table: 'books',
    recordId: bookId,
    metadata: { name: book?.title_ar ?? null, to: rank },
  });

  revalidatePath('/admin/books');
  invalidateLibraryCatalog();
  revalidatePath('/library');
  return { ok: true };
}

/**
 * Admin Action: Save a new order for the disciplines (first id = first in the library).
 */
export async function adminReorderCategoriesAction(orderedIds: string[]): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAdminUser();
  if (!ctx.isConfigured || !ctx.user) {
    return { ok: false, error: 'Admin access required.' };
  }
  const ids = orderedIds.filter((id) => UUID_RE.test(id));
  if (ids.length === 0) return { ok: false, error: 'Nothing to reorder.' };

  const supabase = await createServerSupabaseClient();
  const results = await Promise.all(
    ids.map((id, i) => supabase.from('categories').update({ sort_order: (i + 1) * 10 }).eq('id', id))
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) return { ok: false, error: failed.error.message };

  await writeAdminAudit(supabase, {
    actorId: ctx.user.id,
    action: 'CATEGORIES_REORDERED',
    table: 'categories',
    metadata: { count: ids.length },
  });

  revalidatePath('/admin/categories');
  invalidateLibraryCatalog();
  revalidatePath('/library');
  revalidatePath('/categories');
  return { ok: true };
}

/**
 * Admin Action: Bulk move selected books to a target category.
 */
export async function adminMoveBooksCategoryAction(params: {
  bookIds: string[];
  categoryId: string;
}): Promise<{ ok: boolean; error?: string; movedCount?: number }> {
  const ctx = await requireAdminUser();
  if (!ctx.isConfigured || !ctx.user) {
    return { ok: false, error: 'Admin access required.' };
  }

  const validIds = params.bookIds.filter((id) => UUID_RE.test(id));
  if (validIds.length === 0 || !UUID_RE.test(params.categoryId)) {
    return { ok: false, error: 'Select valid books and a target category.' };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from('books')
    .update({ category_id: params.categoryId, category_locked: true })
    .in('id', validIds);

  if (error) {
    // Migration 0018 (category_locked) may not be applied yet: retry without the lock flag
    if (/category_locked/i.test(error.message)) {
      const retry = await supabase
        .from('books')
        .update({ category_id: params.categoryId })
        .in('id', validIds);
      if (retry.error) return { ok: false, error: retry.error.message };
    } else {
      return { ok: false, error: error.message };
    }
  }

  const { data: target } = await supabase
    .from('categories')
    .select('name_en')
    .eq('id', params.categoryId)
    .maybeSingle();
  await writeAdminAudit(supabase, {
    actorId: ctx.user.id,
    action: 'BOOKS_MOVED_CATEGORY',
    table: 'books',
    recordId: validIds.length === 1 ? validIds[0] : null,
    metadata: { count: validIds.length, to: target?.name_en ?? null },
  });

  revalidatePath('/admin/books');
  revalidatePath('/admin/categories');
  invalidateLibraryCatalog();
  revalidatePath('/library');
  revalidatePath('/categories');
  return { ok: true, movedCount: validIds.length };
}

/**
 * Admin Action: Automatically organize all books into Madhhab & Discipline categories,
 * and auto-create any missing categories discovered in book metadata.
 */
export async function adminAutoOrganizeCategoriesAction(): Promise<{
  ok: boolean;
  error?: string;
  updatedCount?: number;
  createdCategories?: number;
}> {
  const ctx = await requireAdminUser();
  if (!ctx.isConfigured || !ctx.user) {
    return { ok: false, error: 'Admin access required.' };
  }

  const supabase = await createServerSupabaseClient();

  const coreMadhhabSeeds = [
    { slug: 'shafii-fiqh', name_ar: 'الفقه الشافعي', name_en: "Shafi'i Fiqh", sort_order: 1 },
    { slug: 'hanafi-fiqh', name_ar: 'الفقه الحنفي', name_en: 'Hanafi Fiqh', sort_order: 2 },
    { slug: 'maliki-fiqh', name_ar: 'الفقه المالكي', name_en: 'Maliki Fiqh', sort_order: 3 },
    { slug: 'hanbali-fiqh', name_ar: 'الفقه الحنبلي', name_en: 'Hanbali Fiqh', sort_order: 4 },
  ];
  await supabase.from('categories').upsert(coreMadhhabSeeds, { onConflict: 'slug' });

  const [catsRes, allBooks] = await Promise.all([
    supabase.from('categories').select('id, slug, name_ar, name_en').order('sort_order', { ascending: true }),
    (async () => {
      type AutoBook = {
        id: string;
        title_ar: string;
        madhhab: string | null;
        category_id: string | null;
        category_locked?: boolean | null;
        source_metadata: Record<string, unknown> | null;
      };
      try {
        return await fetchAllRows<AutoBook>((from, to) =>
          supabase
            .from('books')
            .select('id, title_ar, madhhab, category_id, category_locked, source_metadata')
            .order('id', { ascending: true })
            .range(from, to)
        );
      } catch {
        // Migration 0018 (category_locked) not applied yet
        return await fetchAllRows<AutoBook>((from, to) =>
          supabase
            .from('books')
            .select('id, title_ar, madhhab, category_id, source_metadata')
            .order('id', { ascending: true })
            .range(from, to)
        );
      }
    })(),
  ]);

  const categories = (catsRes.data || []) as Array<{
    id: string;
    slug: string;
    name_ar: string;
    name_en: string;
  }>;
  const bySlug = new Map(categories.map((c) => [c.slug, c.id]));
  const byArabicName = new Map(categories.map((c) => [c.name_ar.trim(), c.id]));

  const rules: Array<{ slug: string; re: RegExp }> = [
    {
      slug: 'shafii-fiqh',
      re: /(تحفة المحتاج|نهاية المحتاج|مغني المحتاج|فتح المعين|إعانة الطالبين|المجموع|روضة الطالبين|حاشية الشرواني|حاشية البجيرمي|نهاية الزين|فتح الوهاب|أسنى المطالب|حاشية الجمل|كفاية الأخيار|المهذب|الوسيط|بشرى الكريم|الشافعي)/,
    },
    {
      slug: 'hanafi-fiqh',
      re: /(رد المحتار|ابن عابدين|الهداية|الفتاوى الهندية|بدائع الصنائع|البحر الرائق|فتح القدير|الدر المختار|تبيين الحقائق|المبسوط|الحنفي)/,
    },
    {
      slug: 'maliki-fiqh',
      re: /(المدونة|مواهب الجليل|حاشية الدسوقي|الشرح الكبير للدردير|التاج والإكليل|الذخيرة|بداية المجتهد|المالكي)/,
    },
    {
      slug: 'hanbali-fiqh',
      re: /(المغني|كشاف القناع|الإنصاف|شرح منتهى الإرادات|زاد المستقنع|الروض المربع|الفروع|المبدع|الحنبلي)/,
    },
    { slug: 'usul-al-fiqh', re: /(أصول الفقه|جمع الجوامع|الورقات|المستصفى|الإحكام|الأشباه والنظائر|القواعد الفقهية|الموافقات)/ },
    { slug: 'tafsir', re: /(تفسير|القرآن|أحكام القرآن|الدر المنثور|روح المعاني|الكشاف|التحرير والتنوير|البيضاوي|القرطبي|ابن كثير|الطبري)/ },
    { slug: 'hadith', re: /(صحيح البخاري|صحيح مسلم|سنن |مسند |فتح الباري|شرح النووي|رياض الصالحين|بلوغ المرام|الأربعون|الترمذي|النسائي|ابن ماجه|أبي داود|موطأ)/ },
    { slug: 'aqeedah', re: /(العقيدة|التوحيد|أم البراهين|جوهرة التوحيد|الطحاوية|الواسطية|أصول الدين|المواقف|المقاصد|السنوسية)/ },
    { slug: 'tasawwuf', re: /(إحياء علوم الدين|التصوف|الحكم العطائية|الرسالة القشيرية|الأذكار|مدارج السالكين|منهاج العابدين)/ },
    { slug: 'islamic-history', re: /(السيرة|تاريخ|البداية والنهاية|الرحيق المختوم|الشفا بتعريف|مغازي|وفيات الأعيان|سير أعلام)/ },
    { slug: 'arabic-grammar', re: /(النحو|الصرف|البلاغة|الألفية|ابن عقيل|الآجرومية|قطر الندى|لسان العرب|القاموس|المعجم|شرح شذور)/ },
  ];

  // Safety: only books that still need triage are touched. Books the admin moved by hand
  // (category_locked) or that already sit in a specific, correct category are left alone.
  const triageIds = new Set(
    [bySlug.get('other-sciences'), bySlug.get('needs-review'), bySlug.get('fiqh')].filter(
      (x): x is string => Boolean(x)
    )
  );
  const createdCategories = 0; // categories are NEVER auto-created any more (no more auto-<hex> junk)
  const updatesByTarget = new Map<string, string[]>();

  for (const book of allBooks) {
    if (book.category_locked) continue;
    if (book.category_id && !triageIds.has(book.category_id)) continue;
    let targetCategoryId: string | undefined;

    if (book.madhhab === 'Shafii') targetCategoryId = bySlug.get('shafii-fiqh');
    else if (book.madhhab === 'Hanafi') targetCategoryId = bySlug.get('hanafi-fiqh');
    else if (book.madhhab === 'Maliki') targetCategoryId = bySlug.get('maliki-fiqh');
    else if (book.madhhab === 'Hanbali') targetCategoryId = bySlug.get('hanbali-fiqh');

    if (!targetCategoryId) {
      for (const rule of rules) {
        if (rule.re.test(book.title_ar)) {
          targetCategoryId = bySlug.get(rule.slug);
          if (targetCategoryId) break;
        }
      }
    }

    if (!targetCategoryId && book.source_metadata) {
      const metaCat =
        (typeof book.source_metadata.category === 'string' && book.source_metadata.category.trim()) ||
        (typeof book.source_metadata.cat_name === 'string' && book.source_metadata.cat_name.trim()) ||
        '';
      if (metaCat && metaCat.length >= 2) {
        // Only match an EXISTING category by its exact Arabic name; unknown names stay for manual review
        targetCategoryId = byArabicName.get(metaCat);
      }
    }

    if (targetCategoryId && targetCategoryId !== book.category_id) {
      const list = updatesByTarget.get(targetCategoryId) || [];
      list.push(book.id);
      updatesByTarget.set(targetCategoryId, list);
    }
  }

  let updatedCount = 0;
  for (const [catId, ids] of updatesByTarget.entries()) {
    for (let i = 0; i < ids.length; i += 200) {
      const batch = ids.slice(i, i + 200);
      const { error } = await supabase.from('books').update({ category_id: catId }).in('id', batch);
      if (!error) updatedCount += batch.length;
    }
  }

  await writeAdminAudit(supabase, {
    actorId: ctx.user.id,
    action: 'CATEGORIES_AUTO_ORGANIZED',
    table: 'books',
    metadata: { count: updatedCount, created: createdCategories },
  });

  revalidatePath('/admin/categories');
  revalidatePath('/admin/books');
  invalidateLibraryCatalog();
  revalidatePath('/library');
  revalidatePath('/categories');

  return { ok: true, updatedCount, createdCategories };
}
