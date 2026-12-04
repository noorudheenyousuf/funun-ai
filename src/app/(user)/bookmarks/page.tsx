import Link from 'next/link';
import { Bookmark } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getServerI18n } from '@/lib/i18n/server';
import { cleanShamelaPlainText } from '@/lib/arabic/shamelaMarkup';
import type { BookmarkRecord } from '@/types/database';

export default async function UserBookmarksPage() {
  const [ctx, { dict }] = await Promise.all([getAuthContext(), getServerI18n()]);
  let bookmarks: BookmarkRecord[] = [];

  if (ctx.isConfigured && ctx.user) {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase
      .from('bookmarks')
      .select('*')
      .eq('user_id', ctx.user.id)
      .order('created_at', { ascending: false });

    bookmarks = (data as BookmarkRecord[]) || [];
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-5 space-y-1">
        <span className="text-xs font-semibold uppercase tracking-wider text-primary-strong">
          {dict.bookmarksPage.eyebrow}
        </span>
        <h1 className="text-2xl font-bold text-foreground">{dict.bookmarksPage.title}</h1>
        <p className="text-xs text-muted-foreground">{dict.bookmarksPage.subtitle}</p>
      </div>

      {bookmarks.length > 0 ? (
        <div className="space-y-3">
          {bookmarks.map((bm) => (
            <div key={bm.id} className="rounded-2xl border border-border bg-surface p-5 space-y-2.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="font-semibold text-primary-strong uppercase">
                  {bm.bookmark_type}
                </span>
                <span>{new Date(bm.created_at).toLocaleDateString()}</span>
              </div>
              {bm.quoted_original_text && (
                <blockquote
                  dir="rtl"
                  lang="ar"
                  className="arabic-classical text-lg text-foreground border-r-2 border-primary pr-3"
                >
                  {cleanShamelaPlainText(bm.quoted_original_text)}
                </blockquote>
              )}
              {bm.label && <p className="text-xs text-foreground font-medium">{bm.label}</p>}
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-3">
          <Bookmark className="w-8 h-8 text-primary mx-auto" />
          <h2 className="text-base font-bold text-foreground">{dict.bookmarksPage.emptyTitle}</h2>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            {dict.bookmarksPage.emptyDesc}
          </p>
          <div className="pt-1">
            <Link
              href="/library"
              className="inline-flex items-center px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold transition-colors"
            >
              {dict.bookmarksPage.exploreLibrary}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
