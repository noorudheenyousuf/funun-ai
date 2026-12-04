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
    const { data } = await supabase
      .from('conversations')
      .select('*')
      .eq('user_id', ctx.user.id)
      .order('updated_at', { ascending: false })
      .limit(10);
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
