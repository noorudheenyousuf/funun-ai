import { Bookmark } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { BookmarkRecord } from '@/types/database';

export default async function UserBookmarksPage() {
  const ctx = await getAuthContext();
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
      <div className="border-b border-border pb-5">
        <span className="text-xs font-semibold uppercase tracking-wider text-primary">
          Private User Collection (RLS Isolated)
        </span>
        <h1 className="text-2xl font-bold text-foreground">
          Bookmarks & Saved Quotations • الإشارات المرجعية والاقتباسات
        </h1>
        <p className="text-xs text-muted-foreground mt-1">
          Protected by Supabase RLS policy <code className="font-mono">bookmarks_owner_all (auth.uid() = user_id)</code>.
        </p>
      </div>

      {bookmarks.length > 0 ? (
        <div className="space-y-3">
          {bookmarks.map((bm) => (
            <div key={bm.id} className="rounded-xl border border-border bg-surface p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="font-semibold text-primary uppercase">{bm.bookmark_type}</span>
                <span>{new Date(bm.created_at).toLocaleDateString()}</span>
              </div>
              {bm.quoted_original_text && (
                <blockquote
                  dir="rtl"
                  lang="ar"
                  className="arabic-classical text-lg text-foreground border-r-2 border-primary pr-3"
                >
                  {bm.quoted_original_text}
                </blockquote>
              )}
              {bm.label && <p className="text-xs text-muted-foreground">{bm.label}</p>}
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-2">
          <Bookmark className="w-8 h-8 text-primary mx-auto" />
          <h2 className="text-base font-bold text-foreground">No Saved Bookmarks or Quotations Yet</h2>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Pages and verbatim Arabic quotations you bookmark inside the Turathi Book Reader will appear here privately.
          </p>
        </div>
      )}
    </div>
  );
}
