import Link from 'next/link';
import {
  ArrowRight,
  ArrowLeft,
  BookOpen,
  Layers,
  Sparkles,
  Search,
  Bookmark,
  FileText,
  History,
  MessageSquare,
} from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getServerI18n } from '@/lib/i18n/server';
import { AppShell } from '@/components/layout/AppShell';
import { HeroCommandBox } from '@/components/search/HeroCommandBox';
import { RecentBooksSection } from '@/components/home/RecentBooksSection';
import type {
  BookRecord,
  CategoryRecord,
  ConversationRecord,
  SearchHistoryRecord,
} from '@/types/database';

const FALLBACK_DISCIPLINES: Array<{
  slug: string;
  name_en: string;
  name_ar: string;
  description_en: string;
  description_ar: string;
}> = [
  {
    slug: 'fiqh',
    name_en: 'Islamic Fiqh',
    name_ar: 'الفقه الإسلامي',
    description_en: 'Classical manuals, commentaries & fatwa collections.',
    description_ar: 'متون وشروح وحواشي الفقه الإسلامي المعتمدة.',
  },
  {
    slug: 'hadith',
    name_en: 'Hadith',
    name_ar: 'الحديث وعلومه',
    description_en: 'Canonical collections, commentaries & terminology.',
    description_ar: 'كتب الصحاح والسنن وشروح الحديث ومصطلحه.',
  },
  {
    slug: 'tafsir',
    name_en: 'Tafsir & Quranic Sciences',
    name_ar: 'التفسير وعلوم القرآن',
    description_en: 'Classical exegesis and sciences of the Noble Quran.',
    description_ar: 'تفاسير القرآن الكريم بالمأثور والرأي وعلوم التنزيل.',
  },
  {
    slug: 'usul-al-fiqh',
    name_en: 'Usul al-Fiqh',
    name_ar: 'أصول الفقه',
    description_en: 'Methodology of Islamic legal derivation & maxims.',
    description_ar: 'قواعد الاستنباط وأصول الفقه ومقاصد الشريعة.',
  },
  {
    slug: 'arabic-grammar',
    name_en: 'Arabic Grammar',
    name_ar: 'النحو والصرف',
    description_en: 'Classical Arabic syntax (Nahw) and morphology (Sarf).',
    description_ar: 'متون وشروح النحو والصرف وعلوم اللغة العربية.',
  },
  {
    slug: 'aqeedah',
    name_en: 'Aqeedah',
    name_ar: 'العقيدة',
    description_en: 'Foundational texts of Islamic creed and theology.',
    description_ar: 'مصنفات أصول الدين والعقيدة الإسلامية.',
  },
  {
    slug: 'islamic-history',
    name_en: 'Islamic History',
    name_ar: 'التاريخ والتراجم',
    description_en: 'Prophetic biography, Tabaqat & historical chronicles.',
    description_ar: 'السيرة النبوية وطبقات العلماء والتاريخ الإسلامي.',
  },
  {
    slug: 'tasawwuf',
    name_en: 'Tasawwuf & Ethics',
    name_ar: 'التصوف والتزكية',
    description_en: 'Spiritual purification and scholarly etiquette.',
    description_ar: 'كتب تزكية النفوس والآداب الشرعية والأخلاق.',
  },
];

export default async function HomePage() {
  const [ctx, { locale, dict }] = await Promise.all([getAuthContext(), getServerI18n()]);

  let categories: Array<{
    slug: string;
    name_en: string;
    name_ar: string;
    description_en: string;
    description_ar: string;
  }> = FALLBACK_DISCIPLINES;
  let featuredBooks: BookRecord[] = [];
  let recentConversations: ConversationRecord[] = [];
  let recentSearches: SearchHistoryRecord[] = [];

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    const [catsRes, booksRes] = await Promise.all([
      supabase
        .from('categories')
        .select('slug, name_en, name_ar, description_en, description_ar')
        .order('sort_order', { ascending: true })
        .limit(8),
      supabase
        .from('books')
        .select('*')
        .eq('publication_status', 'published')
        .order('created_at', { ascending: false })
        .limit(6),
    ]);

    if (catsRes.data && catsRes.data.length > 0) {
      categories = catsRes.data as CategoryRecord[];
    }
    featuredBooks = (booksRes.data as BookRecord[]) || [];

    if (ctx.user) {
      const [convRes, searchRes] = await Promise.all([
        supabase
          .from('conversations')
          .select('*')
          .eq('user_id', ctx.user.id)
          .order('updated_at', { ascending: false })
          .limit(3),
        supabase
          .from('search_history')
          .select('*')
          .eq('user_id', ctx.user.id)
          .order('created_at', { ascending: false })
          .limit(3),
      ]);
      recentConversations = (convRes.data as ConversationRecord[]) || [];
      recentSearches = (searchRes.data as SearchHistoryRecord[]) || [];
    }
  }

  const ArrowIcon = locale === 'ar' ? ArrowLeft : ArrowRight;
  const hasContinueResearch = recentConversations.length > 0 || recentSearches.length > 0;

  const quickActions = [
    {
      href: '/research',
      title: dict.home.quickActionAi,
      desc: dict.home.quickActionAiDesc,
      icon: Sparkles,
    },
    {
      href: '/search',
      title: dict.home.quickActionSearch,
      desc: dict.home.quickActionSearchDesc,
      icon: Search,
    },
    {
      href: '/library',
      title: dict.home.quickActionLibrary,
      desc: dict.home.quickActionLibraryDesc,
      icon: BookOpen,
    },
    {
      href: '/categories',
      title: dict.home.quickActionDisciplines,
      desc: dict.home.quickActionDisciplinesDesc,
      icon: Layers,
    },
  ];

  const workspaceShortcuts = [
    { href: '/library', label: dict.home.savedBooks, icon: BookOpen },
    { href: '/bookmarks', label: dict.nav.bookmarks, icon: Bookmark },
    { href: '/notes', label: dict.home.personalNotes, icon: FileText },
    { href: '/history', label: dict.home.searchHistory, icon: History },
    { href: '/research', label: dict.home.savedAiResponses, icon: MessageSquare },
  ];

  return (
    <AppShell
      variant="home"
      isConfigured={ctx.isConfigured}
      user={{
        isAuthenticated: Boolean(ctx.user),
        fullName: ctx.profile?.full_name || 'Scholar',
        email: ctx.profile?.email || '',
        userCode: ctx.profile?.user_code || 'FN-10001',
        isAdmin: ctx.isAdmin,
      }}
    >
      {/* B. Gold-Dominant Hero Section */}
      <section className="bg-hero-gold border-b border-primary/30 px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
        <div className="max-w-4xl mx-auto text-center space-y-6">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-2 rounded-full bg-[#123C32]/12 dark:bg-primary/15 border border-[#123C32]/15 dark:border-primary/30 px-3.5 py-1 text-xs font-semibold text-[#123C32] dark:text-primary">
              <span className="w-1.5 h-1.5 rounded-full bg-[#123C32] dark:bg-primary" />
              <span>{dict.home.heroBadge}</span>
            </span>

            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-[#123C32] dark:text-[#F7F5EF]">
              {dict.home.heroTitle}
            </h1>

            <p className="text-sm sm:text-base text-[#123C32]/85 dark:text-[#F7F5EF]/80 max-w-2xl mx-auto leading-relaxed">
              {dict.home.heroDescription}
            </p>
          </div>

          <div className="pt-2">
            <HeroCommandBox />
          </div>
        </div>
      </section>

      {/* C. Quick Actions */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.href}
                href={action.href}
                className="group rounded-2xl border border-border bg-surface hover:border-primary/60 hover:shadow-sm p-4 sm:p-5 transition-all flex flex-col gap-3"
              >
                <div className="w-10 h-10 rounded-xl bg-primary/15 text-primary-strong flex items-center justify-center group-hover:bg-[#123C32] group-hover:text-primary transition-colors">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-bold text-foreground group-hover:text-primary-strong transition-colors">
                    {action.title}
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {action.desc}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* D. Continue Research (only shown when real user research/search history exists) */}
      {hasContinueResearch && (
        <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-foreground">
                {dict.home.continueResearchTitle}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {dict.home.continueResearchSubtitle}
              </p>
            </div>
            <Link
              href="/history"
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary-strong hover:underline shrink-0"
            >
              <span>{dict.home.viewAll}</span>
              <ArrowIcon className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {recentConversations.map((conv) => (
              <Link
                key={conv.id}
                href={`/research?session=${conv.id}`}
                className="rounded-2xl border border-border bg-surface hover:border-primary/60 p-4 space-y-2 transition-all"
              >
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1 text-primary-strong font-semibold">
                    <Sparkles className="w-3.5 h-3.5 text-primary" />
                    <span className="uppercase">{conv.selected_provider}</span>
                  </span>
                  <span>{new Date(conv.updated_at).toLocaleDateString()}</span>
                </div>
                <h3 className="text-sm font-bold text-foreground line-clamp-2">{conv.title}</h3>
              </Link>
            ))}

            {recentSearches.map((item) => (
              <Link
                key={item.id}
                href={`/search?q=${encodeURIComponent(item.query_text)}`}
                className="rounded-2xl border border-border bg-surface hover:border-primary/60 p-4 space-y-2 transition-all"
              >
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1 text-primary-strong font-semibold">
                    <Search className="w-3.5 h-3.5 text-primary" />
                    <span>{dict.nav.textSearch}</span>
                  </span>
                  <span>{new Date(item.created_at).toLocaleDateString()}</span>
                </div>
                <h3 dir="auto" className="text-sm font-bold font-arabic text-foreground line-clamp-2">
                  {item.query_text}
                </h3>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* E. Recently Opened Books (real client-side reader history) */}
      <RecentBooksSection />

      {/* F. Explore Islamic Disciplines */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-5">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-foreground">
              {dict.home.disciplinesTitle}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {dict.home.disciplinesSubtitle}
            </p>
          </div>
          <Link
            href="/categories"
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary-strong hover:underline shrink-0"
          >
            <span>{dict.home.viewAll}</span>
            <ArrowIcon className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {categories.map((cat) => (
            <Link
              key={cat.slug}
              href={`/library?category=${cat.slug}`}
              className="group rounded-2xl border border-border bg-surface hover:border-primary/60 hover:shadow-sm p-4 transition-all flex flex-col justify-between gap-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <h3
                  className={`text-sm font-bold text-foreground group-hover:text-primary-strong transition-colors ${
                    locale === 'ar' ? 'font-classical text-lg' : ''
                  }`}
                >
                  {locale === 'ar' ? cat.name_ar : cat.name_en}
                </h3>
                {locale === 'en' && (
                  <span
                    dir="rtl"
                    lang="ar"
                    className="font-classical text-base font-bold text-primary-strong shrink-0"
                  >
                    {cat.name_ar}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
                {locale === 'ar' ? cat.description_ar : cat.description_en}
              </p>
            </Link>
          ))}
        </div>
      </section>

      {/* G. Featured Books */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-5">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-foreground">
              {dict.home.featuredBooksTitle}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {dict.home.featuredBooksSubtitle}
            </p>
          </div>
          <Link
            href="/library"
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary-strong hover:underline shrink-0"
          >
            <span>{dict.home.viewAll}</span>
            <ArrowIcon className="w-3.5 h-3.5" />
          </Link>
        </div>

        {featuredBooks.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {featuredBooks.map((book) => (
              <div
                key={book.id}
                className="rounded-2xl border border-border bg-surface hover:border-primary/60 hover:shadow-sm p-5 flex flex-col justify-between gap-4 transition-all"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary-strong font-semibold">
                      {book.madhhab}
                    </span>
                    <span className="text-muted-foreground">
                      {book.total_volumes}{' '}
                      {book.total_volumes > 1 ? dict.home.volumes : dict.home.volume}
                    </span>
                  </div>
                  <h3
                    dir="rtl"
                    lang="ar"
                    className="font-classical text-xl font-bold text-foreground"
                  >
                    {book.title_ar}
                  </h3>
                  {locale === 'en' && book.title_en && (
                    <p className="text-xs text-muted-foreground line-clamp-1">{book.title_en}</p>
                  )}
                </div>

                <div className="pt-3 border-t border-border flex items-center justify-between">
                  <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    {book.original_source}
                  </span>
                  <Link
                    href={`/read/${book.slug}/1`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary-strong hover:underline"
                  >
                    <span>{dict.home.openReader}</span>
                    <ArrowIcon className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-border bg-surface p-8 text-center space-y-2">
            <BookOpen className="w-7 h-7 text-primary mx-auto" />
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              {dict.home.noBooksYet}
            </p>
          </div>
        )}
      </section>

      {/* H. Scholar Workspace */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-12 space-y-4">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-foreground">
            {dict.home.workspaceTitle}
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {dict.home.workspaceSubtitle}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {workspaceShortcuts.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href + item.label}
                href={item.href}
                className="group rounded-2xl border border-border bg-surface hover:border-primary/60 p-4 flex items-center gap-3 transition-all"
              >
                <div className="w-9 h-9 rounded-xl bg-primary/12 text-primary-strong flex items-center justify-center shrink-0 group-hover:bg-[#123C32] group-hover:text-primary transition-colors">
                  <Icon className="w-4 h-4" />
                </div>
                <span className="text-xs font-semibold text-foreground group-hover:text-primary-strong truncate">
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* I. Simple, Compact Footer */}
      <footer className="border-t border-border bg-[#123C32] text-[#F7F5EF] pb-24 lg:pb-0">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#F7F5EF]/80">
          <div className="flex items-center gap-2">
            <span className="font-bold text-primary">{dict.brand.name}</span>
            <span aria-hidden="true">•</span>
            <span>{dict.footer.copyright}</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/library" className="hover:text-primary transition-colors">
              {dict.nav.library}
            </Link>
            <Link href="/research" className="hover:text-primary transition-colors">
              {dict.nav.aiResearch}
            </Link>
            <Link href="/search" className="hover:text-primary transition-colors">
              {dict.nav.textSearch}
            </Link>
            <Link href="/settings" className="hover:text-primary transition-colors">
              {dict.nav.settings}
            </Link>
          </div>
        </div>
      </footer>
    </AppShell>
  );
}
