import Link from 'next/link';
import { Layers, ArrowRight, ArrowLeft } from 'lucide-react';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getServerI18n } from '@/lib/i18n/server';
import type { CategoryRecord } from '@/types/database';

const SEEDED_CATEGORIES_FALLBACK: Array<{
  slug: string;
  name_ar: string;
  name_en: string;
  description_ar: string;
  description_en: string;
  sort_order: number;
}> = [
  {
    slug: 'fiqh',
    name_ar: 'الفقه الإسلامي',
    name_en: 'Fiqh (Islamic Jurisprudence)',
    description_ar: 'كتب الفقه الإسلامي، مع العناية الخاصة بمتون وشروح وحواشي الفقه الشافعي وسائر المذاهب المعتمدة.',
    description_en: "Classical manuals, commentaries, and fatwa collections of Islamic jurisprudence, prioritizing Shafi'i texts alongside other madhhabs.",
    sort_order: 1,
  },
  {
    slug: 'tafsir',
    name_ar: 'التفسير وعلوم القرآن',
    name_en: 'Tafsir (Quranic Exegesis)',
    description_ar: 'تفاسير القرآن الكريم بالمأثور والرأي وأحكام القرآن وعلوم التنزيل.',
    description_en: 'Classical and analytical commentaries on the Noble Quran and Quranic sciences.',
    sort_order: 2,
  },
  {
    slug: 'hadith',
    name_ar: 'الحديث وعلومه',
    name_en: 'Hadith & Sunnah',
    description_ar: 'كتب الصحاح والسنن والمسانيد وشروح الحديث ومصطلحه وعلله.',
    description_en: 'Canonical Hadith collections, commentaries, chains of transmission, and Hadith terminology.',
    sort_order: 3,
  },
  {
    slug: 'aqeedah',
    name_ar: 'العقيدة',
    name_en: 'Aqeedah (Islamic Theology)',
    description_ar: 'مصنفات أصول الدين والعقيدة الإسلامية والردود العلمية.',
    description_en: 'Foundational texts of Islamic creed and systematic theology.',
    sort_order: 4,
  },
  {
    slug: 'usul-al-fiqh',
    name_ar: 'أصول الفقه',
    name_en: 'Usul al-Fiqh (Legal Theory)',
    description_ar: 'قواعد الاستنباط وأصول الفقه والقواعد الفقهية ومقاصد الشريعة.',
    description_en: 'Methodology of Islamic legal derivation, legal maxims, and objectives of Sharia.',
    sort_order: 5,
  },
  {
    slug: 'arabic-grammar',
    name_ar: 'النحو والصرف',
    name_en: 'Arabic Grammar & Morphology',
    description_ar: 'متون وشروح النحو والصرف وعلوم اللغة العربية.',
    description_en: 'Classical treatises on Arabic syntax (Nahw) and morphology (Sarf).',
    sort_order: 6,
  },
  {
    slug: 'arabic-literature',
    name_ar: 'الأدب والبلاغة',
    name_en: 'Arabic Literature & Rhetoric',
    description_ar: 'علوم البلاغة والمعاني والبيان والبديع والأدب العربي والمعاجم.',
    description_en: 'Arabic rhetoric (Balaghah), eloquence, classical poetry, and lexicons.',
    sort_order: 7,
  },
  {
    slug: 'tasawwuf',
    name_ar: 'التصوف والتزكية',
    name_en: 'Tasawwuf (Purification & Ethics)',
    description_ar: 'كتب تزكية النفوس والآداب الشرعية والأخلاق والسلوك.',
    description_en: 'Spiritual purification, Islamic ethics, and inward scholarly discipline.',
    sort_order: 8,
  },
  {
    slug: 'islamic-history',
    name_ar: 'التاريخ والتراجم',
    name_en: 'Islamic History & Biographies',
    description_ar: 'السيرة النبوية، وطبقات العلماء، والتراجم، والتاريخ الإسلامي.',
    description_en: 'Prophetic biography (Sirah), biographical dictionaries (Tabaqat), and Islamic history.',
    sort_order: 9,
  },
  {
    slug: 'other-sciences',
    name_ar: 'العلوم والفنون الأخرى',
    name_en: 'Other Islamic Sciences',
    description_ar: 'سائر العلوم والفنون الإسلامية وآداب البحث والمناظرة والمنطق.',
    description_en: 'Additional classical disciplines, logic, disputation ethics, and indices.',
    sort_order: 10,
  },
];

export default async function UserCategoriesPage() {
  const { locale, dict } = await getServerI18n();
  let categories = SEEDED_CATEGORIES_FALLBACK;

  if (isSupabaseConfigured()) {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase
      .from('categories')
      .select('*')
      .order('sort_order', { ascending: true });

    if (data && data.length > 0) {
      categories = data as CategoryRecord[];
    }
  }

  const ArrowIcon = locale === 'ar' ? ArrowLeft : ArrowRight;

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-5 space-y-1">
        <span className="text-xs font-semibold uppercase tracking-wider text-primary-strong">
          {dict.categoriesPage.eyebrow}
        </span>
        <h1 className="text-2xl font-bold text-foreground">{dict.categoriesPage.title}</h1>
        <p className="text-xs text-muted-foreground">{dict.categoriesPage.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {categories.map((cat) => (
          <Link
            key={cat.slug}
            href={`/library?category=${cat.slug}`}
            className="group rounded-2xl border border-border bg-surface p-5 space-y-3 hover:border-primary/60 hover:shadow-sm transition-all flex flex-col justify-between"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary/15 text-primary-strong text-xs font-semibold">
                  <Layers className="w-3.5 h-3.5 text-primary" />
                  <span>
                    {dict.categoriesPage.disciplineNum} #{cat.sort_order}
                  </span>
                </div>
                <ArrowIcon className="w-4 h-4 text-muted-foreground group-hover:text-primary-strong transition-colors" />
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <h2
                  className={`font-bold text-foreground group-hover:text-primary-strong transition-colors ${
                    locale === 'ar' ? 'font-classical text-2xl' : 'text-lg'
                  }`}
                >
                  {locale === 'ar' ? cat.name_ar : cat.name_en}
                </h2>
                {locale === 'en' && (
                  <span
                    dir="rtl"
                    lang="ar"
                    className="font-classical text-xl font-bold text-primary-strong shrink-0"
                  >
                    {cat.name_ar}
                  </span>
                )}
              </div>

              <p className="text-xs text-muted-foreground leading-relaxed">
                {locale === 'ar' ? cat.description_ar : cat.description_en}
              </p>
            </div>

            <div className="pt-2 text-xs font-semibold text-primary-strong inline-flex items-center gap-1">
              <span>{dict.categoriesPage.viewBooks}</span>
              <ArrowIcon className="w-3.5 h-3.5" />
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
