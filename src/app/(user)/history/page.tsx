import { History } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { ConversationRecord } from '@/types/database';

export default async function UserChatHistoryPage() {
  const ctx = await getAuthContext();
  let conversations: ConversationRecord[] = [];

  if (ctx.isConfigured && ctx.user) {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase
      .from('conversations')
      .select('*')
      .eq('user_id', ctx.user.id)
      .order('updated_at', { ascending: false });

    conversations = (data as ConversationRecord[]) || [];
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-5">
        <span className="text-xs font-semibold uppercase tracking-wider text-primary">
          Private Research Log (RLS Isolated)
        </span>
        <h1 className="text-2xl font-bold text-foreground">
          AI Chat History • سجل المحادثات والأبحاث
        </h1>
        <p className="text-xs text-muted-foreground mt-1">
          Protected by Supabase RLS policy <code className="font-mono">conversations_owner_all (auth.uid() = user_id)</code>.
        </p>
      </div>

      {conversations.length > 0 ? (
        <div className="space-y-3">
          {conversations.map((conv) => (
            <div
              key={conv.id}
              className="rounded-xl border border-border bg-surface p-4 flex items-center justify-between"
            >
              <div>
                <h2 className="text-sm font-bold text-foreground">{conv.title}</h2>
                <p className="text-xs text-muted-foreground">
                  Provider: {conv.selected_provider} ({conv.selected_model}) • Scope: {conv.search_scope}
                </p>
              </div>
              <span className="text-xs text-muted-foreground">
                {new Date(conv.updated_at).toLocaleDateString()}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-2">
          <History className="w-8 h-8 text-primary mx-auto" />
          <h2 className="text-base font-bold text-foreground">No AI Research Conversations Yet</h2>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Your multi-model research sessions with Gemini, ChatGPT, and Claude will be archived here privately.
          </p>
        </div>
      )}
    </div>
  );
}
