import React, { Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { ResearchWorkspace } from '@/components/research/ResearchWorkspace';
import type { ConversationRecord } from '@/types/database';

export default async function UserAIResearchPage() {
  const ctx = await getAuthContext();
  let conversations: ConversationRecord[] = [];

  if (ctx.isConfigured && ctx.user) {
    const supabase = await createServerSupabaseClient();
    const thirtyDaysAgoIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

    void supabase
      .from('conversations')
      .delete()
      .eq('user_id', ctx.user.id)
      .lt('updated_at', thirtyDaysAgoIso);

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
      <ResearchWorkspace conversations={conversations} />
    </Suspense>
  );
}
