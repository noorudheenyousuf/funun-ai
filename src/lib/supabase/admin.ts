import { createClient } from '@supabase/supabase-js';

/**
 * Server-only Service Role Supabase Client.
 * Strictly used on the server for resolving Funoon User ID (e.g., FN-10001) to email
 * during login and for audited administrative operations.
 * NEVER import this file in client components.
 */
export function createServiceRoleClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (
    !url ||
    !serviceKey ||
    url.includes('your-project-ref') ||
    serviceKey.includes('your-supabase-service-role-key')
  ) {
    return null;
  }

  return createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
