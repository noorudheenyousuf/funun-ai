-- ============================================================================
-- FUNUN AI (فنون AI) — Migration 0022: Shamela categories, one-to-one
--
-- The library now uses the exact 40 Maktaba Shamela categories (master.db
-- `category` table). sort_order = Shamela category_id (= category_order).
-- Slugs that already existed (aqeedah, tafsir, hadith, fiqh, usul-al-fiqh, the four
-- madhhab fiqh categories, tasawwuf, sirah, lughah, islamic-history, arabic-grammar,
-- arabic-literature, other-sciences) are kept and only renamed.
--
-- RUN ONCE in Supabase SQL editor (safe to re-run), THEN run:
--   python workers/importer/recategorize_books.py --dry-run
--   python workers/importer/recategorize_books.py --apply
-- ============================================================================

INSERT INTO public.categories (slug, name_ar, name_en, description_ar, description_en, sort_order)
VALUES
  ('aqeedah', 'العقيدة', 'Aqeedah (Creed)', '', '', 1),
  ('firaq-rudud', 'الفرق والردود', 'Sects & Refutations', '', '', 2),
  ('tafsir', 'التفسير', 'Tafsir', '', '', 3),
  ('quran-sciences', 'علوم القرآن وأصول التفسير', 'Quranic Sciences & Usul al-Tafsir', '', '', 4),
  ('tajweed-qiraat', 'التجويد والقراءات', 'Tajweed & Qira''at', '', '', 5),
  ('sunnah-books', 'كتب السنة', 'Sunnah Books', '', '', 6),
  ('hadith-sharh', 'شروح الحديث', 'Hadith Commentaries', '', '', 7),
  ('takhrij-atraf', 'التخريج والأطراف', 'Takhrij & Atraf', '', '', 8),
  ('ilal-hadith', 'العلل والسؤلات الحديثية', 'Ilal & Hadith Questions', '', '', 9),
  ('hadith', 'علوم الحديث', 'Hadith Sciences', '', '', 10),
  ('usul-al-fiqh', 'أصول الفقه', 'Usul al-Fiqh', '', '', 11),
  ('fiqh-qawaid', 'علوم الفقه والقواعد الفقهية', 'Fiqh Sciences & Legal Maxims', '', '', 12),
  ('mantiq', 'المنطق', 'Logic', '', '', 13),
  ('hanafi-fiqh', 'الفقه الحنفي', 'Hanafi Fiqh', '', '', 14),
  ('maliki-fiqh', 'الفقه المالكي', 'Maliki Fiqh', '', '', 15),
  ('shafii-fiqh', 'الفقه الشافعي', 'Shafi''i Fiqh', '', '', 16),
  ('hanbali-fiqh', 'الفقه الحنبلي', 'Hanbali Fiqh', '', '', 17),
  ('fiqh', 'الفقه العام', 'General Fiqh', '', '', 18),
  ('fiqh-masail', 'مسائل فقهية', 'Fiqh Issues', '', '', 19),
  ('siyasa-qada', 'السياسة الشرعية والقضاء', 'Shar''i Politics & Judiciary', '', '', 20),
  ('faraid-wasaya', 'الفرائض والوصايا', 'Inheritance & Wills', '', '', 21),
  ('fatawa', 'الفتاوى', 'Fatwas', '', '', 22),
  ('tasawwuf', 'الرقائق والآداب والأذكار', 'Spiritual Refinement, Manners & Adhkar', '', '', 23),
  ('sirah', 'السيرة النبوية', 'Prophetic Seerah', '', '', 24),
  ('islamic-history', 'التاريخ', 'History', '', '', 25),
  ('tarajim-tabaqat', 'التراجم والطبقات', 'Biographies & Generations', '', '', 26),
  ('ansab', 'الأنساب', 'Genealogies', '', '', 27),
  ('buldan-rihlat', 'البلدان والرحلات', 'Lands & Travel Accounts', '', '', 28),
  ('lughah', 'كتب اللغة', 'Language Books', '', '', 29),
  ('gharib-maajim', 'الغريب والمعاجم', 'Gharib & Dictionaries', '', '', 30),
  ('arabic-grammar', 'النحو والصرف', 'Grammar & Morphology', '', '', 31),
  ('arabic-literature', 'الأدب', 'Literature', '', '', 32),
  ('arud-qawafi', 'العروض والقوافي', 'Prosody & Rhyme', '', '', 33),
  ('shir-dawawin', 'الشعر ودواوينه', 'Poetry & Diwans', '', '', 34),
  ('balagha', 'البلاغة', 'Rhetoric', '', '', 35),
  ('jawami', 'الجوامع', 'Encyclopedic Collections', '', '', 36),
  ('fahares-adilla', 'فهارس الكتب والأدلة', 'Book Indexes & Guides', '', '', 37),
  ('tibb', 'الطب', 'Medicine', '', '', 38),
  ('kutub-amma', 'كتب عامة', 'General Books', '', '', 39),
  ('other-sciences', 'علوم أخرى', 'Other Sciences', '', '', 40)
ON CONFLICT (slug) DO UPDATE SET
  name_ar = EXCLUDED.name_ar,
  name_en = EXCLUDED.name_en,
  description_ar = EXCLUDED.description_ar,
  description_en = EXCLUDED.description_en,
  sort_order = EXCLUDED.sort_order;

-- Landing category for a future/renamed Shamela category that is not in the list above.
UPDATE public.categories SET sort_order = 99 WHERE slug = 'needs-review';

-- Remove old grouped categories that are not Shamela categories and hold no books.
DELETE FROM public.categories c
WHERE c.slug NOT IN ('aqeedah', 'firaq-rudud', 'tafsir', 'quran-sciences', 'tajweed-qiraat', 'sunnah-books', 'hadith-sharh', 'takhrij-atraf', 'ilal-hadith', 'hadith', 'usul-al-fiqh', 'fiqh-qawaid', 'mantiq', 'hanafi-fiqh', 'maliki-fiqh', 'shafii-fiqh', 'hanbali-fiqh', 'fiqh', 'fiqh-masail', 'siyasa-qada', 'faraid-wasaya', 'fatawa', 'tasawwuf', 'sirah', 'islamic-history', 'tarajim-tabaqat', 'ansab', 'buldan-rihlat', 'lughah', 'gharib-maajim', 'arabic-grammar', 'arabic-literature', 'arud-qawafi', 'shir-dawawin', 'balagha', 'jawami', 'fahares-adilla', 'tibb', 'kutub-amma', 'other-sciences', 'needs-review')
  AND NOT EXISTS (SELECT 1 FROM public.books b WHERE b.category_id = c.id)
  AND NOT EXISTS (SELECT 1 FROM public.categories k WHERE k.parent_id = c.id);
