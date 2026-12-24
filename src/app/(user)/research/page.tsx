import React, { Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { getReaderAccess } from '@/lib/ai/access';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { ResearchWorkspace } from '@/components/research/ResearchWorkspace';
import type { ConversationRecord } from '@/types/database';

export default async function UserAIResearchPage() {
  const ctx = await getAuthContext();
  const access = await getReaderAccess(ctx);
  let conversations: ConversationRecord[] = [];

  if (ctx.isConfigured && ctx.user) {
    const supabase = await createServerSupabaseClient();
    const thirtyDaysAgoIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

    // (Old chats are pruned when a new chat is created, not on every page view.)
    const { data } = await supabase
      .from('conversations')
      .select('*')
      .eq('user_id', ctx.user.id)
      .gte('updated_at', thirtyDaysAgoIso)
      .order('updated_at', { ascending: false })
      .limit(20);
    conversations = (data as ConversationRecord[]) || [];
  }

  return (
    <Suspense
      fallback={
        <div className="py-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      }
    >
      <ResearchWorkspace conversations={conversations} isAdmin={Boolean(ctx.isAdmin)} aiClosed={Boolean(ctx.user) && !access} isBeta={access === 'beta'} />
    </Suspense>
  );
}
