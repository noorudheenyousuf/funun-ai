import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { AppShell } from '@/components/layout/AppShell';
import { UnifiedSearchLanding } from '@/components/search/UnifiedSearchLanding';
import type { ConversationRecord } from '@/types/database';

export default async function SearchLandingPage() {
  const ctx = await getAuthContext();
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

  return (
    <AppShell
      variant="home"
      isConfigured={ctx.isConfigured}
      user={{
        isAuthenticated: Boolean(ctx.user),
        fullName: ctx.profile?.full_name || 'Scholar',
        email: ctx.profile?.email || '',
        userCode: ctx.profile?.user_code || 'FN-10001',
        avatarUrl: ctx.profile?.avatar_url || null,
        isAdmin: ctx.isAdmin,
      }}
    >
      <UnifiedSearchLanding defaultMode="ai" conversations={conversations} />
    </AppShell>
  );
}
