import Link from 'next/link';
import { ArrowRight, BookOpen, Layers, Sparkles, Search } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { TopNav } from '@/components/layout/TopNav';
import { HeroCommandBox } from '@/components/search/HeroCommandBox';

const FEATURED_DISCIPLINES = [
  {
    slug: 'fiqh',
    nameAr: 'الفقه الإسلامي',
    nameEn: 'Fiqh & Shafi\'i Texts',
    desc: 'Classical manuals, commentaries & fatwa collections.',
  },
  {
    slug: 'tafsir',
    nameAr: 'التفسير وعلوم القرآن',
    nameEn: 'Quranic Exegesis',
    desc: 'Classical tafsir and Quranic sciences.',
  },
  {
    slug: 'hadith',
    nameAr: 'الحديث وعلومه',
    nameEn: 'Hadith & Sunnah',
    desc: 'Canonical collections, commentaries & terminology.',
  },
  {
    slug: 'usul-al-fiqh',
    nameAr: 'أصول الفقه',
    nameEn: 'Usul al-Fiqh',
    desc: 'Methodology of Islamic legal derivation.',
  },
  {
    slug: 'aqeedah',
    nameAr: 'العقيدة',
    nameEn: 'Islamic Theology',
    desc: 'Foundational texts of creed and kalam.',
  },
  {
    slug: 'arabic-grammar',
    nameAr: 'النحو والصرف',
    nameEn: 'Arabic Grammar',
    desc: 'Classical Arabic syntax and morphology.',
  },
];

export default async function HomePage() {
  const ctx = await getAuthContext();
  let booksCount = 0;
  let authorsCount = 0;
  let categoriesCount = 10;

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    const [bRes, aRes, cRes] = await Promise.all([
      supabase
        .from('books')
        .select('id', { count: 'exact', head: true })
        .eq('publication_status', 'published'),
      supabase.from('authors').select('id', { count: 'exact', head: true }),
      supabase.from('categories').select('id', { count: 'exact', head: true }),
    ]);
    booksCount = bRes.count ?? 0;
    authorsCount = aRes.count ?? 0;
    categoriesCount = cRes.count ?? 10;
  }

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      {/* Minimal Integrated Top Navigation */}
      <TopNav
        user={{
          isAuthenticated: Boolean(ctx.user),
          fullName: ctx.profile?.full_name || 'Scholar',
          email: ctx.profile?.email || '',
          userCode: ctx.profile?.user_code || 'FN-10001',
          isAdmin: ctx.isAdmin,
        }}
        counts={{
          books: booksCount,
          authors: authorsCount,
          categories: categoriesCount,
        }}
      />

      {/* Mobile-First Full-Height Mint / Emerald Hero */}
      <section className="bg-hero text-white min-h-[calc(100dvh-4rem)] sm:min-h-[540px] flex flex-col justify-between px-4 sm:px-6 lg:px-8 pt-8 pb-8 sm:py-16">
        {/* Top Centered Brand & Headline */}
        <div className="max-w-3xl mx-auto text-center space-y-3 my-auto pb-8 sm:pb-10">
          <div className="font-classical text-3xl sm:text-4xl font-bold text-white/95">
            فُنُون
          </div>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white">
            AI-Powered Islamic Research
          </h1>
          <p className="text-sm sm:text-base text-white/85 max-w-xl mx-auto">
            Explore classical Arabic books with verbatim Harakat preservation, exact Text Search, and cited AI Search via Gemini, ChatGPT &amp; Claude.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <Link
              href="/research"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 px-3.5 py-2 text-xs font-medium text-white transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Search</span>
            </Link>
            <Link
              href="/search"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 px-3.5 py-2 text-xs font-medium text-white transition-colors"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Advanced Text Search</span>
            </Link>
          </div>
        </div>

        {/* Thumb-Friendly Bottom-Anchored Floating White Command Box */}
        <div className="w-full pt-2">
          <HeroCommandBox />
        </div>
      </section>

      {/* Crisp White Lower Section — Featured Disciplines */}
      <main className="flex-1 bg-background">
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-6">
          <div className="flex items-center justify-between">
            <Link
              href="/categories"
              className="inline-flex items-center gap-2 text-xl sm:text-2xl font-bold text-foreground hover:text-primary transition-colors"
            >
              <span>Featured Disciplines</span>
              <ArrowRight className="w-5 h-5" />
            </Link>
            <span dir="rtl" lang="ar" className="text-sm font-arabic text-muted-foreground">
              العلوم والفنون
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {FEATURED_DISCIPLINES.map((item) => (
              <Link
                key={item.slug}
                href={`/categories?discipline=${item.slug}`}
                className="group rounded-2xl border border-border bg-surface hover:border-primary/40 hover:shadow-md p-5 transition-all flex items-start justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="text-sm font-bold text-foreground group-hover:text-primary transition-colors">
                    {item.nameEn}
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {item.desc}
                  </p>
                </div>
                <span
                  dir="rtl"
                  lang="ar"
                  className="font-classical text-xl font-bold text-primary shrink-0"
                >
                  {item.nameAr}
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* Quick Workspace Access Strip & Theme-Colored Footer */}
        <footer className="bg-hero text-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Link
                href="/library"
                className="rounded-2xl border border-white/15 bg-white/10 hover:bg-white/20 p-5 flex items-center gap-4 transition-colors"
              >
                <div className="w-10 h-10 rounded-xl bg-white/15 text-white flex items-center justify-center shrink-0">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white">Shared Books Library</div>
                  <div className="text-xs text-white/80">Turathi Arabic Reader</div>
                </div>
              </Link>

              <Link
                href="/search"
                className="rounded-2xl border border-white/15 bg-white/10 hover:bg-white/20 p-5 flex items-center gap-4 transition-colors"
              >
                <div className="w-10 h-10 rounded-xl bg-white/15 text-white flex items-center justify-center shrink-0">
                  <Search className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white">Global Text Search</div>
                  <div className="text-xs text-white/80">With or without Harakat</div>
                </div>
              </Link>

              <Link
                href="/dashboard"
                className="rounded-2xl border border-white/15 bg-white/10 hover:bg-white/20 p-5 flex items-center gap-4 transition-colors"
              >
                <div className="w-10 h-10 rounded-xl bg-white/15 text-white flex items-center justify-center shrink-0">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white">Scholar Workspace</div>
                  <div className="text-xs text-white/80">Bookmarks, Notes &amp; History</div>
                </div>
              </Link>
            </div>

            <div className="border-t border-white/15 pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-white/80">
              <div className="flex items-center gap-2">
                <span className="font-bold text-white">FUNUN AI</span>
                <span aria-hidden="true">•</span>
                <span dir="rtl" lang="ar" className="font-classical text-sm text-white/95">
                  فُنُون
                </span>
                <span aria-hidden="true">•</span>
                <span>Islamic Scholarly Research &amp; Digital Library</span>
              </div>
              <div className="flex items-center gap-4">
                <Link href="/library" className="hover:text-white transition-colors">
                  Library
                </Link>
                <Link href="/research" className="hover:text-white transition-colors">
                  AI Search
                </Link>
                <Link href="/search" className="hover:text-white transition-colors">
                  Text Search
                </Link>
                <Link href="/dashboard" className="hover:text-white transition-colors">
                  Workspace
                </Link>
              </div>
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}
