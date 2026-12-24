import { getAuthContext } from '@/lib/auth/guards';
import { getReaderAccess } from '@/lib/ai/access';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { UnifiedSearchLanding } from '@/components/search/UnifiedSearchLanding';
import type { ConversationRecord } from '@/types/database';

export default async function UserAdvancedSearchPage() {
  const ctx = await getAuthContext();
  const access = await getReaderAccess(ctx);
  let conversations: ConversationRecord[] = [];

  if (ctx.isConfigured && ctx.user) {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase
      .from('conversations')
      .select('*')
      .eq('user_id', ctx.user.id)
      .order('updated_at', { ascending: false })
      .limit(5);
    conversations = (data as ConversationRecord[]) || [];
  }

  return <UnifiedSearchLanding defaultMode="text" conversations={conversations} aiClosed={Boolean(ctx.user) && !access} isBeta={access === 'beta'} />;
}
