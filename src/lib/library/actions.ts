'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { fetchAllRows } from '@/lib/supabase/pagination';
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

function slugifyCategory(input: string): string {
  const ascii = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (ascii.length >= 2) return ascii.slice(0, 60);
  return `cat-${Date.now().toString(36)}`;
}

/**
 * Admin Action: Create a new book category.
 */
export async function adminCreateCategoryAction(params: {
  name_ar: string;
  name_en: string;
  slug?: string;
  sort_order?: number;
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

  if (error) return { ok: false, error: error.message };

  revalidatePath('/admin/categories');
  revalidatePath('/admin/books');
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
  sort_order: number;
}): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAdminUser();
  if (!ctx.isConfigured || !ctx.user) {
    return { ok: false, error: 'Admin access required.' };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from('categories')
    .update({
      name_ar: params.name_ar.trim(),
      name_en: params.name_en.trim(),
      sort_order: Number.isFinite(params.sort_order) ? Number(params.sort_order) : 50,
    })
    .eq('id', params.id);

  if (error) return { ok: false, error: error.message };

  revalidatePath('/admin/categories');
  revalidatePath('/admin/books');
  revalidatePath('/library');
  revalidatePath('/categories');
  return { ok: true };
}

/**
 * Admin Action: Delete a category (books in it become uncategorized).
 */
export async function adminDeleteCategoryAction(id: string): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAdminUser();
  if (!ctx.isConfigured || !ctx.user) {
    return { ok: false, error: 'Admin access required.' };
  }

  const supabase = await createServerSupabaseClient();
  await supabase.from('books').update({ category_id: null }).eq('category_id', id);
  const { error } = await supabase.from('categories').delete().eq('id', id);

  if (error) return { ok: false, error: error.message };

  revalidatePath('/admin/categories');
  revalidatePath('/admin/books');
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
    .update({ category_id: params.categoryId })
    .in('id', validIds);

  if (error) return { ok: false, error: error.message };

  revalidatePath('/admin/books');
  revalidatePath('/admin/categories');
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
    fetchAllRows<{
      id: string;
      title_ar: string;
      madhhab: string | null;
      category_id: string | null;
      source_metadata: Record<string, unknown> | null;
    }>((from, to) =>
      supabase
        .from('books')
        .select('id, title_ar, madhhab, category_id, source_metadata')
        .range(from, to)
    ),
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
    { slug: 'sirah', re: /(السيرة|تاريخ|البداية والنهاية|الرحيق المختوم|الشفا بتعريف|مغازي|وفيات الأعيان|سير أعلام)/ },
    { slug: 'lughah', re: /(النحو|الصرف|البلاغة|الألفية|ابن عقيل|الآجرومية|قطر الندى|لسان العرب|القاموس|المعجم|شرح شذور)/ },
  ];

  let createdCategories = 0;
  const updatesByTarget = new Map<string, string[]>();

  for (const book of allBooks) {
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
        targetCategoryId = byArabicName.get(metaCat);
        if (!targetCategoryId) {
          const newSlug = `auto-${Buffer.from(metaCat).toString('hex').slice(0, 12)}`;
          const { data: created } = await supabase
            .from('categories')
            .upsert(
              {
                slug: newSlug,
                name_ar: metaCat,
                name_en: metaCat,
                sort_order: 40 + createdCategories,
              },
              { onConflict: 'slug' }
            )
            .select('id')
            .single();
          if (created?.id) {
            targetCategoryId = created.id as string;
            byArabicName.set(metaCat, targetCategoryId);
            createdCategories += 1;
          }
        }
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

  revalidatePath('/admin/categories');
  revalidatePath('/admin/books');
  revalidatePath('/library');
  revalidatePath('/categories');

  return { ok: true, updatedCount, createdCategories };
}
