import Link from 'next/link';
import {
  Sparkles,
  BookOpen,
  Search,
  Bookmark,
  FileText,
  Layers,
  ShieldCheck,
  ArrowRight,
} from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export default async function UserHomeDashboardPage() {
  const ctx = await getAuthContext();

  let counts = {
    publishedBooks: 0,
    categories: 10,
    myBookmarks: 0,
    myNotes: 0,
    myConversations: 0,
  };

  if (ctx.isConfigured && ctx.user) {
    const supabase = await createServerSupabaseClient();
    const [booksRes, catsRes, bmRes, notesRes, convRes] = await Promise.all([
      supabase
        .from('books')
        .select('id', { count: 'exact', head: true })
        .eq('publication_status', 'published'),
      supabase.from('categories').select('id', { count: 'exact', head: true }),
      supabase
        .from('bookmarks')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', ctx.user.id),
      supabase
        .from('personal_notes')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', ctx.user.id),
      supabase
        .from('conversations')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', ctx.user.id),
    ]);

    counts = {
      publishedBooks: booksRes.count ?? 0,
      categories: catsRes.count ?? 10,
      myBookmarks: bmRes.count ?? 0,
      myNotes: notesRes.count ?? 0,
      myConversations: convRes.count ?? 0,
    };
  }

  return (
    <div className="space-y-8">
      {/* Welcome Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#059669] via-[#047857] to-[#064E3B] text-[#FAF7F2] p-6 sm:p-8 shadow-md">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-black/25 text-xs font-mono">
              <span>Scholar User ID: {ctx.profile?.user_code || 'FN-10001'}</span>
              <span>•</span>
              <span>Role: {ctx.isAdmin ? 'ADMIN & SCHOLAR' : 'USER (Scholar)'}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold">
              Welcome to Funun AI (فنون AI)
            </h1>
            <p className="text-sm text-[#FAF7F2]/85 max-w-2xl">
              Explore the shared classical Islamic library, read preserved Arabic texts with adjustable harakat and typography, and conduct multi-model AI research with verified citations.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              href="/research"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FAF7F2] text-[#047857] font-semibold text-sm hover:bg-[#F4ECD8] transition-colors"
            >
              <Sparkles className="w-4 h-4" />
              <span>Launch AI Research</span>
            </Link>
            <Link
              href="/library"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#FAF7F2]/30 bg-black/20 text-[#FAF7F2] font-semibold text-sm hover:bg-black/30 transition-colors"
            >
              <BookOpen className="w-4 h-4" />
              <span>Browse Library</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Live Scholarly Workspace Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-xl border border-border bg-surface p-5 space-y-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Published Books</span>
            <BookOpen className="w-4 h-4 text-primary" />
          </div>
          <p className="text-2xl font-bold text-foreground">{counts.publishedBooks}</p>
          <p className="text-[11px] text-muted-foreground">Shared Library (Read-Only)</p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-5 space-y-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Islamic Disciplines</span>
            <Layers className="w-4 h-4 text-primary" />
          </div>
          <p className="text-2xl font-bold text-foreground">{counts.categories}</p>
          <p className="text-[11px] text-muted-foreground">العلوم والفنون</p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-5 space-y-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>My Bookmarks</span>
            <Bookmark className="w-4 h-4 text-primary" />
          </div>
          <p className="text-2xl font-bold text-foreground">{counts.myBookmarks}</p>
          <p className="text-[11px] text-muted-foreground">Private Pages & Quotes</p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-5 space-y-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>My Notes</span>
            <FileText className="w-4 h-4 text-primary" />
          </div>
          <p className="text-2xl font-bold text-foreground">{counts.myNotes}</p>
          <p className="text-[11px] text-muted-foreground">Private Annotations</p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-5 space-y-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Research Sessions</span>
            <Sparkles className="w-4 h-4 text-primary" />
          </div>
          <p className="text-2xl font-bold text-foreground">{counts.myConversations}</p>
          <p className="text-[11px] text-muted-foreground">Private AI History</p>
        </div>
      </div>

      {/* Quick Navigation Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Link
          href="/research"
          className="group rounded-2xl border border-border bg-surface p-6 hover:border-primary/60 transition-all space-y-3"
        >
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
            <Sparkles className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-bold text-foreground group-hover:text-primary">
            AI Research (Gemini, ChatGPT, Claude)
          </h2>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Query across all books, a specific discipline (such as Shafi&apos;i Fiqh), or selected texts with strict Arabic passage citations.
          </p>
          <div className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
            <span>Open AI Research</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </div>
        </Link>

        <Link
          href="/search"
          className="group rounded-2xl border border-border bg-surface p-6 hover:border-primary/60 transition-all space-y-3"
        >
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
            <Search className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-bold text-foreground group-hover:text-primary">
            Advanced Classical Text Search
          </h2>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Search exact Arabic phrases with or without diacritics (harakat), filter by Madhhab and Author, or run pgvector semantic queries.
          </p>
          <div className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
            <span>Open Text Search</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </div>
        </Link>

        <Link
          href="/settings"
          className="group rounded-2xl border border-border bg-surface p-6 hover:border-primary/60 transition-all space-y-3"
        >
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-bold text-foreground group-hover:text-primary">
            Turathi Reading Preferences
          </h2>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Customize your classical Arabic font (Amiri / Scheherazade), font size, line height, harakat display toggle, and parchment reading theme.
          </p>
          <div className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
            <span>Configure Reader</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </div>
        </Link>
      </div>
    </div>
  );
}
