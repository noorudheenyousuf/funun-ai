import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import type { ProfileRecord, UserRole } from '@/types/database';

export interface AuthenticatedContext {
  isConfigured: boolean;
  user: {
    id: string;
    email: string;
  } | null;
  profile: ProfileRecord | null;
  roles: UserRole[];
  isAdmin: boolean;
}

const DEFAULT_PREFERENCES = {
  fontFamily: 'amiri' as const,
  fontSize: 22,
  lineHeight: 2.1,
  showHarakat: true,
  readerTheme: 'parchment' as const,
  zoom: 100,
  pageMode: 'scrollable' as const,
};

/**
 * Fetches the authenticated user's session, internal profile (with Funoon User ID FN-XXXXX),
 * and verified database roles from user_roles.
 * Wrapped in React.cache() so layout.tsx and page.tsx share a single request-level fetch.
 */
export const getAuthContext = cache(async (): Promise<AuthenticatedContext> => {
  const configured = isSupabaseConfigured();
  if (!configured) {
    return {
      isConfigured: false,
      user: null,
      profile: null,
      roles: [],
      isAdmin: false,
    };
  }

  const supabase = await createServerSupabaseClient();
  // Local JWT verification (no network round-trip); middleware already refreshed the session.
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  const user = claims?.sub
    ? {
        id: claims.sub,
        email: (claims.email as string | undefined) ?? '',
        user_metadata: (claims.user_metadata ?? {}) as Record<string, unknown>,
        identities: undefined as
          | Array<{ provider: string; identity_data?: Record<string, unknown> }>
          | undefined,
      }
    : null;

  if (!user) {
    return {
      isConfigured: true,
      user: null,
      profile: null,
      roles: [],
      isAdmin: false,
    };
  }

  const [{ data: profileData }, { data: rolesData }] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
    supabase.from('user_roles').select('role').eq('user_id', user.id),
  ]);

  // Deactivated accounts lose access to every page AND API route (routes check ctx.user)
  if (profileData && profileData.is_active === false) {
    return {
      isConfigured: true,
      user: null,
      profile: profileData as ProfileRecord,
      roles: [],
      isAdmin: false,
    };
  }

  const roles: UserRole[] =
    rolesData && rolesData.length > 0
      ? (rolesData.map((r) => r.role as UserRole) ?? ['USER'])
      : ['USER'];

  const googleIdentity = user.identities?.find((id) => id.provider === 'google');
  const identityAvatar =
    (googleIdentity?.identity_data?.avatar_url as string | undefined) ||
    (googleIdentity?.identity_data?.picture as string | undefined) ||
    null;

  const oauthAvatar =
    (user.user_metadata?.avatar_url as string | undefined) ||
    (user.user_metadata?.picture as string | undefined) ||
    identityAvatar ||
    null;

  const profile: ProfileRecord = profileData
    ? {
        ...profileData,
        avatar_url: profileData.avatar_url || oauthAvatar,
        reading_preferences: profileData.reading_preferences ?? DEFAULT_PREFERENCES,
      }
    : {
        id: user.id,
        user_code: 'FN-10001',
        email: user.email || '',
        full_name: user.user_metadata?.full_name || user.user_metadata?.name || 'Scholar',
        arabic_name: user.user_metadata?.arabic_name || '',
        avatar_url: oauthAvatar,
        auth_provider: 'email',
        is_active: true,
        reading_preferences: DEFAULT_PREFERENCES,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

  return {
    isConfigured: true,
    user: {
      id: user.id,
      email: user.email || '',
    },
    profile,
    roles,
    isAdmin: roles.includes('ADMIN') && profile.is_active,
  };
});

/**
 * Server-side guard requiring an active authenticated user.
 */
export async function requireAuthenticatedUser(): Promise<AuthenticatedContext> {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return ctx;
  }
  if (ctx.profile && !ctx.profile.is_active) {
    redirect('/login?error=account_deactivated');
  }
  if (!ctx.user || !ctx.profile) {
    redirect('/login');
  }
  return ctx;
}

/**
 * Server-side guard requiring an active ADMIN role verified against PostgreSQL user_roles.
 * Never relies on frontend visibility alone.
 */
export async function requireAdminUser(): Promise<AuthenticatedContext> {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return ctx;
  }
  if (ctx.profile && !ctx.profile.is_active) {
    redirect('/login?error=account_deactivated');
  }
  if (!ctx.user || !ctx.profile) {
    redirect('/login?next=/admin');
  }
  if (!ctx.isAdmin) {
    redirect('/dashboard?error=admin_access_required');
  }
  return ctx;
}
