import Link from 'next/link';
import {
  BookOpen,
  Sparkles,
  Bookmark,
  FileText,
  History,
  Layers,
  Search,
} from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getServerI18n } from '@/lib/i18n/server';

export default async function UserDashboardHomePage() {
  const [ctx, { dict }] = await Promise.all([getAuthContext(), getServerI18n()]);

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

  const metrics = [
    { label: dict.workspace.publishedBooks, value: counts.publishedBooks, icon: BookOpen, href: '/library' },
    { label: dict.workspace.disciplines, value: counts.categories, icon: Layers, href: '/categories' },
    { label: dict.workspace.myBookmarks, value: counts.myBookmarks, icon: Bookmark, href: '/bookmarks' },
    { label: dict.workspace.myNotes, value: counts.myNotes, icon: FileText, href: '/notes' },
    { label: dict.workspace.aiSessions, value: counts.myConversations, icon: History, href: '/history' },
  ];

  const shortcuts = [
    { href: '/research', label: dict.nav.aiResearch, icon: Sparkles },
    { href: '/search', label: dict.nav.textSearch, icon: Search },
    { href: '/library', label: dict.nav.library, icon: BookOpen },
    { href: '/bookmarks', label: dict.nav.bookmarks, icon: Bookmark },
    { href: '/notes', label: dict.nav.notes, icon: FileText },
    { href: '/history', label: dict.nav.history, icon: History },
  ];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl border border-primary/30 bg-[#123C32] text-[#F7F5EF] p-6 sm:p-7">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-xs font-mono text-primary">
              <span>{ctx.profile?.user_code || 'FN-10001'}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold">{dict.workspace.title}</h1>
            <p className="text-xs sm:text-sm text-[#F7F5EF]/80 max-w-xl">
              {dict.workspace.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/research"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-[#123C32] font-semibold text-xs transition-colors"
            >
              <Sparkles className="w-4 h-4" />
              <span>{dict.workspace.launchResearch}</span>
            </Link>
            <Link
              href="/library"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-white/20 bg-white/10 hover:bg-white/15 text-[#F7F5EF] font-semibold text-xs transition-colors"
            >
              <BookOpen className="w-4 h-4 text-primary" />
              <span>{dict.workspace.browseLibrary}</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {metrics.map((m) => {
          const Icon = m.icon;
          return (
            <Link
              key={m.label}
              href={m.href}
              className="rounded-2xl border border-border bg-surface hover:border-primary/60 p-4 space-y-2 transition-colors"
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="truncate">{m.label}</span>
                <Icon className="w-4 h-4 text-primary shrink-0" />
              </div>
              <p className="text-2xl font-bold text-foreground">{m.value}</p>
            </Link>
          );
        })}
      </div>

      {/* Workspace Shortcuts */}
      <div className="space-y-3">
        <h2 className="text-sm font-bold text-foreground">{dict.workspace.quickLinks}</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {shortcuts.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-2xl border border-border bg-surface hover:border-primary/60 p-4 flex items-center gap-3 transition-colors"
              >
                <div className="w-9 h-9 rounded-xl bg-primary/15 text-primary-strong flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4" />
                </div>
                <span className="text-xs font-semibold text-foreground">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
