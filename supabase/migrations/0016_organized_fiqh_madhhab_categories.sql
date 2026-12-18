-- ============================================================================
-- FUNUN AI (فنون AI) — Migration 0016: Organized Fiqh Madhhab Categories
-- Creates dedicated Shafi'i, Hanafi, Maliki, and Hanbali Fiqh categories
-- and auto-organizes existing books by madhhab and classical title matching.
-- ============================================================================

INSERT INTO public.categories (slug, name_ar, name_en, description_ar, description_en, sort_order)
VALUES
  (
    'shafii-fiqh',
    'الفقه الشافعي',
    'Shafi''i Fiqh',
    'متون وشروح وحواشي وفتاوى الفقه الشافعي المعتمدة.',
    'Classical manuals, commentaries, hashiyahs, and fatwas of the Shafi''i school.',
    1
  ),
  (
    'hanafi-fiqh',
    'الفقه الحنفي',
    'Hanafi Fiqh',
    'متون وشروح وحواشي وفتاوى الفقه الحنفي المعتمدة.',
    'Classical manuals, commentaries, and fatwa collections of the Hanafi school.',
    2
  ),
  (
    'maliki-fiqh',
    'الفقه المالكي',
    'Maliki Fiqh',
    'متون وشروح وحواشي الفقه المالكي المعتمدة.',
    'Classical manuals, commentaries, and rulings of the Maliki school.',
    3
  ),
  (
    'hanbali-fiqh',
    'الفقه الحنبلي',
    'Hanbali Fiqh',
    'متون وشروح وحواشي الفقه الحنبلي المعتمدة.',
    'Classical manuals, commentaries, and rulings of the Hanbali school.',
    4
  )
ON CONFLICT (slug) DO UPDATE SET
  name_ar = EXCLUDED.name_ar,
  name_en = EXCLUDED.name_en,
  description_ar = EXCLUDED.description_ar,
  description_en = EXCLUDED.description_en,
  sort_order = EXCLUDED.sort_order;

-- Clean sort order for existing core disciplines
UPDATE public.categories SET sort_order = 5 WHERE slug = 'fiqh';
UPDATE public.categories SET sort_order = 6 WHERE slug = 'usul-al-fiqh';
UPDATE public.categories SET sort_order = 7 WHERE slug = 'tafsir';
UPDATE public.categories SET sort_order = 8 WHERE slug = 'hadith';
UPDATE public.categories SET sort_order = 9 WHERE slug = 'aqeedah';
UPDATE public.categories SET sort_order = 10 WHERE slug = 'tasawwuf';
UPDATE public.categories SET sort_order = 11 WHERE slug = 'sirah';
UPDATE public.categories SET sort_order = 12 WHERE slug = 'lughah';

-- Auto-assign existing books to their proper Madhhab Fiqh category
WITH cat_ids AS (
  SELECT
    (SELECT id FROM public.categories WHERE slug = 'shafii-fiqh' LIMIT 1) AS shafii_id,
    (SELECT id FROM public.categories WHERE slug = 'hanafi-fiqh' LIMIT 1) AS hanafi_id,
    (SELECT id FROM public.categories WHERE slug = 'maliki-fiqh' LIMIT 1) AS maliki_id,
    (SELECT id FROM public.categories WHERE slug = 'hanbali-fiqh' LIMIT 1) AS hanbali_id
)
UPDATE public.books b
SET category_id = CASE
  WHEN b.madhhab = 'Shafii'
    OR b.title_ar ~* '(تحفة المحتاج|نهاية المحتاج|مغني المحتاج|فتح المعين|إعانة الطالبين|المجموع|روضة الطالبين|حاشية الشرواني|حاشية البجيرمي|نهاية الزين|فتح الوهاب|أسنى المطالب|حاشية الجمل|كفاية الأخيار|المهذب|الوسيط|بشرى الكريم|الشافعي)'
    THEN (SELECT shafii_id FROM cat_ids)
  WHEN b.madhhab = 'Hanafi'
    OR b.title_ar ~* '(رد المحتار|ابن عابدين|الهداية|الفتاوى الهندية|بدائع الصنائع|البحر الرائق|فتح القدير|الدر المختار|تبيين الحقائق|المبسوط|الحنفي)'
    THEN (SELECT hanafi_id FROM cat_ids)
  WHEN b.madhhab = 'Maliki'
    OR b.title_ar ~* '(المدونة|مواهب الجليل|حاشية الدسوقي|الشرح الكبير للدردير|التاج والإكليل|الذخيرة|بداية المجتهد|المالكي)'
    THEN (SELECT maliki_id FROM cat_ids)
  WHEN b.madhhab = 'Hanbali'
    OR b.title_ar ~* '(المغني|كشاف القناع|الإنصاف|شرح منتهى الإرادات|زاد المستقنع|الروض المربع|الفروع|المبدع|الحنبلي)'
    THEN (SELECT hanbali_id FROM cat_ids)
  ELSE b.category_id
END
WHERE b.madhhab IN ('Shafii', 'Hanafi', 'Maliki', 'Hanbali')
   OR b.title_ar ~* '(تحفة المحتاج|نهاية المحتاج|مغني المحتاج|فتح المعين|إعانة الطالبين|المجموع|روضة الطالبين|حاشية الشرواني|حاشية البجيرمي|نهاية الزين|فتح الوهاب|أسنى المطالب|حاشية الجمل|كفاية الأخيار|المهذب|الوسيط|بشرى الكريم|الشافعي|رد المحتار|ابن عابدين|الهداية|الفتاوى الهندية|بدائع الصنائع|البحر الرائق|فتح القدير|الدر المختار|تبيين الحقائق|المبسوط|الحنفي|المدونة|مواهب الجليل|حاشية الدسوقي|الشرح الكبير للدردير|التاج والإكليل|الذخيرة|بداية المجتهد|المالكي|المغني|كشاف القناع|الإنصاف|شرح منتهى الإرادات|زاد المستقنع|الروض المربع|الفروع|المبدع|الحنبلي)';
