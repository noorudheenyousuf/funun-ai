import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { ProfileHub, type ProfileTabId } from '@/components/profile/ProfileHub';

function resolveInitialTab(tab?: string, message?: string): ProfileTabId {
  if (tab === 'account' || tab === 'reading' || tab === 'preferences') {
    return tab;
  }
  if (message === 'preferences_saved') {
    return 'reading';
  }
  return 'account';
}

export default async function UserProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; message?: string; error?: string }>;
}) {
  const [ctx, params] = await Promise.all([getAuthContext(), searchParams]);

  const stats = {
    bookmarks: 0,
    notes: 0,
    searches: 0,
  };

  if (ctx.isConfigured && ctx.user) {
    try {
      const supabase = await createServerSupabaseClient();
      const [bookmarksRes, notesRes, searchesRes] = await Promise.all([
        supabase
          .from('bookmarks')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', ctx.user.id),
        supabase
          .from('personal_notes')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', ctx.user.id),
        supabase
          .from('search_history')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', ctx.user.id),
      ]);

      stats.bookmarks = bookmarksRes.count ?? 0;
      stats.notes = notesRes.count ?? 0;
      stats.searches = searchesRes.count ?? 0;
    } catch {
      // Non-blocking fallback when counts are unavailable
    }
  }

  const prefs = ctx.profile?.reading_preferences || {
    fontFamily: 'amiri',
    fontSize: 22,
    lineHeight: 2.1,
    showHarakat: true,
    readerTheme: 'parchment',
  };

  return (
    <ProfileHub
      initialTab={resolveInitialTab(params.tab, params.message)}
      message={params.message}
      error={params.error}
      isAuthenticated={Boolean(ctx.user)}
      isAdmin={ctx.isAdmin}
      userCode={ctx.profile?.user_code || 'FN-10001'}
      email={ctx.profile?.email || 'scholar@funun.ai'}
      fullName={ctx.profile?.full_name || 'Scholar'}
      arabicName={ctx.profile?.arabic_name || ''}
      avatarUrl={ctx.profile?.avatar_url || null}
      authProvider={ctx.profile?.auth_provider || 'email'}
      roles={ctx.roles}
      readingPreferences={prefs}
      stats={stats}
    />
  );
}
