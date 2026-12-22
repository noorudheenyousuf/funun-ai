import Link from 'next/link';
import { History, Search, MessageSquare, ArrowUpRight } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getServerI18n } from '@/lib/i18n/server';
import type { ConversationRecord, SearchHistoryRecord } from '@/types/database';
import { formatDate } from '@/lib/i18n/locale';

export default async function UserChatHistoryPage() {
  const [ctx, { dict, locale }] = await Promise.all([getAuthContext(), getServerI18n()]);
  let conversations: ConversationRecord[] = [];
  let searches: SearchHistoryRecord[] = [];

  if (ctx.isConfigured && ctx.user) {
    const supabase = await createServerSupabaseClient();
    const [convRes, searchRes] = await Promise.all([
      supabase
        .from('conversations')
        .select('*')
        .eq('user_id', ctx.user.id)
        .order('updated_at', { ascending: false })
        .limit(30),
      supabase
        .from('search_history')
        .select('*')
        .eq('user_id', ctx.user.id)
        .order('created_at', { ascending: false })
        .limit(30),
    ]);

    conversations = (convRes.data as ConversationRecord[]) || [];
    searches = (searchRes.data as SearchHistoryRecord[]) || [];
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-5 space-y-1">
        <span className="text-xs font-semibold uppercase tracking-wider text-primary-strong">
          {dict.historyPage.eyebrow}
        </span>
        <h1 className="text-2xl font-bold text-foreground">{dict.historyPage.title}</h1>
        <p className="text-xs text-muted-foreground">{dict.historyPage.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Text Searches */}
        <section className="space-y-3">
          <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
            <Search className="w-4 h-4 text-primary" />
            <span>{dict.historyPage.tabSearches}</span>
          </h2>

          {searches.length > 0 ? (
            <div className="space-y-2.5">
              {searches.map((item) => (
                <Link
                  key={item.id}
                  href={`/search?q=${encodeURIComponent(item.query_text)}`}
                  className="rounded-xl border border-border bg-surface hover:border-primary/60 p-4 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p dir="auto" className="text-sm font-bold font-arabic text-foreground truncate">
                      {item.query_text}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {dict.historyPage.resultsCount.replace('{count}', String(item.results_count))}{' '}
                      • {formatDate(item.created_at, locale)}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary-strong shrink-0">
                    <span>{dict.historyPage.runAgain}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-border bg-surface p-8 text-center space-y-2">
              <Search className="w-7 h-7 text-primary mx-auto" />
              <h3 className="text-sm font-bold text-foreground">
                {dict.historyPage.noSearchesTitle}
              </h3>
              <p className="text-xs text-muted-foreground">{dict.historyPage.noSearchesDesc}</p>
            </div>
          )}
        </section>

        {/* AI Conversations */}
        <section className="space-y-3">
          <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-primary" />
            <span>{dict.historyPage.tabConversations}</span>
          </h2>

          {conversations.length > 0 ? (
            <div className="space-y-2.5">
              {conversations.map((conv) => (
                <Link
                  key={conv.id}
                  href={`/research?conversation=${encodeURIComponent(conv.id)}`}
                  className="rounded-xl border border-border bg-surface hover:border-primary/60 p-4 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="min-w-0 space-y-0.5">
                    <h3 dir="auto" className="text-sm font-bold text-foreground truncate">
                      {conv.title}
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      {conv.selected_provider} ({conv.selected_model}) • {conv.search_scope}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary-strong shrink-0">
                    <span>{formatDate(conv.updated_at, locale)}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-border bg-surface p-8 text-center space-y-2">
              <History className="w-7 h-7 text-primary mx-auto" />
              <h3 className="text-sm font-bold text-foreground">
                {dict.historyPage.noConversationsTitle}
              </h3>
              <p className="text-xs text-muted-foreground">
                {dict.historyPage.noConversationsDesc}
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
