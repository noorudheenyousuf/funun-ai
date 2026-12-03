-- ============================================================================
-- FUNUN AI (فنون AI) — Migration 0003: Seed Classical Categories & AI Providers
-- ============================================================================

-- 1. Seed the 10 Required Islamic Book Categories (العلوم والفنون)
INSERT INTO public.categories (slug, name_ar, name_en, description_ar, description_en, sort_order)
VALUES
  (
    'fiqh',
    'الفقه',
    'Fiqh (Islamic Jurisprudence)',
    'كتب الفقه الإسلامي، مع العناية الخاصة بمتون وشروح وحواشي الفقه الشافعي وسائر المذاهب المعتمدة.',
    'Classical manuals, commentaries, and fatwa collections of Islamic jurisprudence, prioritizing Shafi''i texts alongside other madhhabs.',
    1
  ),
  (
    'tafsir',
    'التفسير وعلوم القرآن',
    'Tafsir (Quranic Exegesis)',
    'تفاسير القرآن الكريم بالمأثور والرأي وأحكام القرآن وعلوم التنزيل.',
    'Classical and analytical commentaries on the Noble Quran and Quranic sciences.',
    2
  ),
  (
    'hadith',
    'الحديث وعلومه',
    'Hadith & Sunnah',
    'كتب الصحاح والسنن والمسانيد وشروح الحديث ومصطلحه وعلله.',
    'Canonical Hadith collections, commentaries, chains of transmission, and Hadith terminology.',
    3
  ),
  (
    'aqeedah',
    'العقيدة',
    'Aqeedah (Islamic Theology)',
    'مصنفات أصول الدين والعقيدة الإسلامية والردود العلمية.',
    'Foundational texts of Islamic creed and systematic theology.',
    4
  ),
  (
    'usul-al-fiqh',
    'أصول الفقه',
    'Usul al-Fiqh (Legal Theory)',
    'قواعد الاستنباط وأصول الفقه والقواعد الفقهية ومقاصد الشريعة.',
    'Methodology of Islamic legal derivation, legal maxims, and objectives of Sharia.',
    5
  ),
  (
    'arabic-grammar',
    'النحو والصرف',
    'Arabic Grammar & Morphology',
    'متون وشروح النحو والصرف وعلوم اللغة العربية.',
    'Classical treaties on Arabic syntax (Nahw) and morphology (Sarf).',
    6
  ),
  (
    'arabic-literature',
    'الأدب والبلاغة',
    'Arabic Literature & Rhetoric',
    'علوم البلاغة والمعاني والبيان والبديع والأدب العربي والمعاجم.',
    'Arabic rhetoric (Balaghah), eloquence, classical poetry, and lexicons.',
    7
  ),
  (
    'tasawwuf',
    'التصوف والتزكية',
    'Tasawwuf (Purification & Ethics)',
    'كتب تزكية النفوس والآداب الشرعية والأخلاق والسلوك.',
    'Spiritual purification, Islamic ethics, and inward scholarly discipline.',
    8
  ),
  (
    'islamic-history',
    'التاريخ والتراجم',
    'Islamic History & Biographies',
    'السيرة النبوية، وطبقات العلماء، والتراجم، والتاريخ الإسلامي.',
    'Prophetic biography (Sirah), biographical dictionaries (Tabaqat), and Islamic history.',
    9
  ),
  (
    'other-sciences',
    'العلوم والفنون الأخرى',
    'Other Islamic Sciences',
    'سائر العلوم والفنون الإسلامية وآداب البحث والمناظرة والمنطق.',
    'Additional classical disciplines, logic, disputation ethics (Adab al-Bahth), and indices.',
    10
  )
ON CONFLICT (slug) DO UPDATE
SET
  name_ar = EXCLUDED.name_ar,
  name_en = EXCLUDED.name_en,
  description_ar = EXCLUDED.description_ar,
  description_en = EXCLUDED.description_en,
  sort_order = EXCLUDED.sort_order;

-- 2. Seed the 3 Required AI Research Providers
INSERT INTO public.ai_provider_settings (
  provider_key,
  display_name,
  display_name_ar,
  is_enabled,
  default_model,
  available_models,
  temperature,
  max_tokens
)
VALUES
  (
    'gemini',
    'Google Gemini',
    'جوجل جيميناي (Gemini)',
    true,
    'gemini-2.5-pro',
    '["gemini-2.5-pro", "gemini-2.5-flash"]'::jsonb,
    0.15,
    4096
  ),
  (
    'openai',
    'OpenAI ChatGPT',
    'أوبن إيه آي (ChatGPT)',
    true,
    'gpt-4o',
    '["gpt-4o", "gpt-4o-mini"]'::jsonb,
    0.15,
    4096
  ),
  (
    'anthropic',
    'Anthropic Claude',
    'أنثروبيك كلود (Claude)',
    true,
    'claude-3-7-sonnet-latest',
    '["claude-3-7-sonnet-latest", "claude-3-5-haiku-latest"]'::jsonb,
    0.15,
    4096
  )
ON CONFLICT (provider_key) DO UPDATE
SET
  display_name = EXCLUDED.display_name,
  display_name_ar = EXCLUDED.display_name_ar,
  available_models = EXCLUDED.available_models;
