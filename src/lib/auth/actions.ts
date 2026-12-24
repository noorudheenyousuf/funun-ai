'use server';

import { asMadhhab } from '@/lib/ai/fiqhPlan';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { requireAdminUser, requireAuthenticatedUser } from '@/lib/auth/guards';
import { writeAdminAudit } from '@/lib/admin/audit';
import { clearLoginAttempts, consumeLoginAttempt } from '@/lib/auth/loginThrottle';

/**
 * Dynamically resolve the active site origin so OAuth & email callbacks
 * work reliably on localhost, Vercel production, and preview deployments.
 */
async function getRequestOrigin(): Promise<string> {
  try {
    const hdrs = await headers();
    const forwardedHost = hdrs.get('x-forwarded-host');
    const host = forwardedHost || hdrs.get('host');
    const proto =
      hdrs.get('x-forwarded-proto') ||
      (host && host.startsWith('localhost') ? 'http' : 'https');
    if (host) {
      return `${proto}://${host}`;
    }
  } catch {
    // Fallback to env vars
  }

  if (process.env.NEXT_PUBLIC_SITE_URL) {
    return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, '');
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }
  return 'http://localhost:3000';
}

/** The visitor's address as set by Vercel's proxy (not something the visitor can choose there). */
async function getClientIp(): Promise<string> {
  const hdrs = await headers();
  return hdrs.get('x-real-ip') || hdrs.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
}

/** Used for User IDs that don't exist, so they fail exactly like a wrong password. */
const UNKNOWN_ACCOUNT_EMAIL = 'unknown-user@funun.invalid';

/**
 * Method B1: Sign in using either Funun User ID (e.g., FN-10001) OR Email + Password.
 */
export async function signInWithIdentifierAction(formData: FormData) {
  if (!isSupabaseConfigured()) {
    redirect('/login?error=supabase_not_configured');
  }

  const rawIdentifier = String(formData.get('identifier') || '').trim();
  const password = String(formData.get('password') || '');

  if (!rawIdentifier || !password) {
    redirect('/login?error=missing_credentials');
  }

  let resolvedEmail = rawIdentifier;
  let throttleAccount = rawIdentifier;
  const adminClient = createServiceRoleClient();

  // If the user entered their internal Funun User ID (e.g. FN-10001) instead of an email
  if (!rawIdentifier.includes('@')) {
    const normalizedCode = rawIdentifier.toUpperCase();

    if (!adminClient) {
      redirect('/login?error=user_id_lookup_requires_service_key');
    }

    const { data: matchedProfile, error: lookupError } = await adminClient
      .from('profiles')
      .select('email')
      .eq('user_code', normalizedCode)
      .maybeSingle();

    if (lookupError) {
      console.error('[login] User ID lookup failed:', lookupError.message);
    }

    // An unknown ID (or a deactivated account, checked after the password) must not look different
    // here, or the login form would reveal which IDs exist.
    resolvedEmail = matchedProfile?.email || UNKNOWN_ACCOUNT_EMAIL;
    throttleAccount = matchedProfile?.email || normalizedCode;
  }

  const clientIp = await getClientIp();
  if (adminClient && !(await consumeLoginAttempt(adminClient, throttleAccount, clientIp))) {
    redirect('/login?error=too_many_login_attempts');
  }

  const supabase = await createServerSupabaseClient();
  const { data: authData, error: signInError } = await supabase.auth.signInWithPassword({
    email: resolvedEmail,
    password,
  });

  if (signInError || !authData.user) {
    redirect('/login?error=invalid_credentials');
  }

  if (adminClient) {
    await clearLoginAttempts(adminClient, throttleAccount, clientIp);
  }

  // Verify account active status and role for routing
  const [{ data: profile }, { data: roles }] = await Promise.all([
    supabase.from('profiles').select('is_active').eq('id', authData.user.id).maybeSingle(),
    supabase.from('user_roles').select('role').eq('user_id', authData.user.id),
  ]);

  if (profile && !profile.is_active) {
    await supabase.auth.signOut();
    redirect('/login?error=account_deactivated');
  }

  revalidatePath('/', 'layout');
  redirect('/');
}

/**
 * Method B2: Register a new user account with automatic internal User ID assignment.
 */
export async function registerAccountAction(formData: FormData) {
  if (!isSupabaseConfigured()) {
    redirect('/register?error=supabase_not_configured');
  }

  const fullName = String(formData.get('full_name') || '').trim();
  const email = String(formData.get('email') || '').trim().toLowerCase();
  const password = String(formData.get('password') || '');
  const inviteCode = String(formData.get('invite_code') || '').trim();

  if (!fullName || !email || password.length < 8) {
    redirect('/register?error=invalid_registration_fields');
  }

  const envBetaCode = (process.env.BETA_INVITE_CODE || '').trim();
  const inviteRequired = process.env.BETA_INVITE_ONLY === 'true' || envBetaCode.length > 0;

  const siteUrl = await getRequestOrigin();
  const supabase = await createServerSupabaseClient();

  const maxBetaUsers = Math.max(0, Number(process.env.MAX_BETA_USERS ?? 20) || 0);
  if (maxBetaUsers > 0) {
    const adminClient = createServiceRoleClient();
    if (adminClient) {
      const { count } = await adminClient
        .from('profiles')
        .select('id', { count: 'exact', head: true });
      if (typeof count === 'number' && count >= maxBetaUsers) {
        redirect(`/register?error=${encodeURIComponent(`Beta tester limit (${maxBetaUsers} users) reached.`)}`);
      }
    }
  }

  if (inviteRequired) {
    if (!inviteCode) {
      redirect('/register?error=Beta invite code is required to register.');
    }
    const matchesEnvCode =
      envBetaCode.length > 0 && inviteCode.toUpperCase() === envBetaCode.toUpperCase();
    if (!matchesEnvCode) {
      const adminClient = createServiceRoleClient() ?? supabase;
      const { data: consumed } = await adminClient.rpc('consume_beta_invite', {
        p_code: inviteCode,
      });
      if (!consumed) {
        redirect('/register?error=Invalid or expired beta invite code.');
      }
    }
  }

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${siteUrl}/auth/callback`,
      data: {
        full_name: fullName,
      },
    },
  });

  if (error) {
    redirect(`/register?error=${encodeURIComponent(error.message)}`);
  }

  if (data.session) {
    revalidatePath('/', 'layout');
    redirect('/');
  }

  redirect('/login?message=verification_email_sent');
}

/**
 * Method A: Continue with Google OAuth
 */
export async function signInWithGoogleAction(formData?: FormData) {
  if (!isSupabaseConfigured()) {
    redirect('/login?error=supabase_not_configured');
  }

  const rawNext = formData ? String(formData.get('next') || '').trim() : '';
  const safeNext =
    rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '';

  const siteUrl = await getRequestOrigin();
  const callbackUrl = safeNext
    ? `${siteUrl}/auth/callback?next=${encodeURIComponent(safeNext)}`
    : `${siteUrl}/auth/callback`;

  const supabase = await createServerSupabaseClient();

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: callbackUrl,
      queryParams: {
        access_type: 'offline',
        prompt: 'consent',
      },
    },
  });

  if (error || !data.url) {
    redirect('/login?error=google_oauth_failed');
  }

  redirect(data.url);
}

/**
 * Password Recovery Request
 */
export async function requestPasswordResetAction(formData: FormData) {
  if (!isSupabaseConfigured()) {
    redirect('/forgot-password?error=supabase_not_configured');
  }

  const email = String(formData.get('email') || '').trim().toLowerCase();
  if (!email) {
    redirect('/forgot-password?error=missing_email');
  }

  const siteUrl = await getRequestOrigin();
  const supabase = await createServerSupabaseClient();

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${siteUrl}/auth/callback?next=/profile`,
  });

  if (error) {
    redirect(`/forgot-password?error=${encodeURIComponent(error.message)}`);
  }

  redirect('/forgot-password?message=reset_link_sent');
}

/**
 * Update User Profile (Full Name, Arabic Name)
 */
export async function updateProfileAction(formData: FormData) {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.isConfigured || !ctx.user) {
    redirect('/profile?error=supabase_not_configured');
  }

  const fullName = String(formData.get('full_name') || '').trim();

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from('profiles')
    .update({
      full_name: fullName,
      reading_preferences: {
        ...ctx.profile?.reading_preferences,
        madhhab: asMadhhab(formData.get('madhhab')) ?? undefined,
      },
    })
    .eq('id', ctx.user.id);

  if (error) {
    redirect(`/profile?error=${encodeURIComponent(error.message)}`);
  }

  revalidatePath('/profile');
  redirect('/profile?message=profile_updated');
}

/**
 * Update User Arabic Reading Preferences
 */
export async function updateReadingPreferencesAction(formData: FormData) {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.isConfigured || !ctx.user) {
    redirect('/settings?error=supabase_not_configured');
  }

  const fontFamily = String(formData.get('fontFamily') || 'amiri');
  const fontSize = Number(formData.get('fontSize') || 22);
  const lineHeight = Number(formData.get('lineHeight') || 2.1);
  const showHarakat = formData.get('showHarakat') === 'true';
  const readerTheme = String(formData.get('readerTheme') || 'parchment');

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from('profiles')
    .update({
      reading_preferences: {
        ...ctx.profile?.reading_preferences,
        fontFamily,
        fontSize,
        lineHeight,
        showHarakat,
        readerTheme,
      },
    })
    .eq('id', ctx.user.id);

  const redirectTarget = String(formData.get('redirectTo') || '/profile');
  const safeTarget = redirectTarget === '/settings' ? '/settings' : '/profile';

  if (error) {
    redirect(`${safeTarget}?error=${encodeURIComponent(error.message)}`);
  }

  revalidatePath('/settings');
  revalidatePath('/profile');
  redirect(`${safeTarget}?message=preferences_saved`);
}

/**
 * Admin Action: Toggle User Active Status or Grant/Revoke Admin Role
 */
export async function adminToggleUserStatusAction(formData: FormData) {
  const ctx = await requireAdminUser();
  if (!ctx.isConfigured || !ctx.user) {
    redirect('/admin/users?error=supabase_not_configured');
  }

  const targetUserId = String(formData.get('target_user_id') || '');
  const nextActive = formData.get('next_active') === 'true';

  if (!targetUserId || targetUserId === ctx.user.id) {
    redirect('/admin/users?error=cannot_deactivate_self');
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from('profiles')
    .update({ is_active: nextActive })
    .eq('id', targetUserId);

  if (error) {
    redirect(`/admin/users?error=${encodeURIComponent(error.message)}`);
  }

  await supabase.from('audit_logs').insert({
    actor_user_id: ctx.user.id,
    action: nextActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
    target_table: 'profiles',
    target_record_id: targetUserId,
    metadata: { is_active: nextActive },
  });

  revalidatePath('/admin/users');
  redirect('/admin/users?message=user_status_updated');
}

/**
 * Admin Action: make an account start fresh. The login, User ID, plan and payments stay.
 */
export async function adminResetUserAction(formData: FormData) {
  const ctx = await requireAdminUser();
  const db = createServiceRoleClient();
  if (!ctx.isConfigured || !ctx.user || !db) {
    redirect('/admin/users?error=supabase_not_configured');
  }

  const userId = String(formData.get('target_user_id') || '');
  const { data: roles, error: rolesError } = await db.from('user_roles').select('role').eq('user_id', userId);
  if (!userId || userId === ctx.user.id || rolesError || roles?.some((r) => r.role === 'ADMIN')) {
    redirect('/admin/users?error=admin_accounts_cannot_be_reset');
  }

  // Chat messages and notebook contents go with their parent rows
  const tables = ['conversations', 'bookmarks', 'personal_notes', 'notes', 'search_history', 'notebooks', 'notebook_uploads'];
  const results = await Promise.all(tables.map((table) => db.from(table).delete().eq('user_id', userId)));
  const failed = results.find((r) => r.error)?.error;
  if (failed) redirect(`/admin/users?error=${encodeURIComponent(failed.message)}`);

  // resetAt tells the reader's own devices to drop what they saved locally (DeviceReset)
  const { error } = await db
    .from('profiles')
    .update({ reading_preferences: { resetAt: Date.now() } })
    .eq('id', userId);
  if (error) redirect(`/admin/users?error=${encodeURIComponent(error.message)}`);

  // Today's question limits start again too
  await db.from('rate_limit_buckets').delete().in('bucket_key', [`ai_chat_daily:${userId}`, `ai_deep_daily:${userId}`]);

  await writeAdminAudit(db, { actorId: ctx.user.id, action: 'USER_RESET', table: 'profiles', recordId: userId });

  revalidatePath('/admin/users');
  redirect('/admin/users?message=user_reset');
}

/**
 * Sign Out Action
 */
export async function signOutAction() {
  if (isSupabaseConfigured()) {
    const supabase = await createServerSupabaseClient();
    await supabase.auth.signOut();
  }
  revalidatePath('/', 'layout');
  redirect('/login');
}
