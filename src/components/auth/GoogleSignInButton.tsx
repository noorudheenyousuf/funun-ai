'use client';

import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { useUI } from '@/components/layout/UIProvider';
import { pick } from '@/lib/i18n/locale';
import { translateMessage } from '@/lib/i18n/messages';

interface GoogleSignInButtonProps {
  nextPath?: string;
  label?: string;
}

/**
 * Initiates Google OAuth via our server-side Route Handler (/api/v1/auth/google)
 * so the PKCE code_verifier cookie is set atomically on the HTTP redirect response.
 */
export function GoogleSignInButton({
  nextPath,
  label,
}: GoogleSignInButtonProps) {
  const { locale } = useUI();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = () => {
    if (!isSupabaseConfigured()) {
      setError(translateMessage('supabase_not_configured', locale));
      return;
    }

    setLoading(true);
    setError(null);

    const safeNext =
      nextPath && nextPath.startsWith('/') && !nextPath.startsWith('//')
        ? nextPath
        : '';

    const target = safeNext
      ? `/api/v1/auth/google?next=${encodeURIComponent(safeNext)}`
      : '/api/v1/auth/google';

    window.location.assign(target);
  };

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={handleGoogleSignIn}
        disabled={loading}
        className="w-full flex items-center justify-center gap-2.5 rounded-xl border border-border bg-background hover:bg-muted px-4 py-2.5 text-sm font-semibold text-foreground transition-colors disabled:opacity-60"
      >
        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin text-primary" />
        ) : (
          <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#EA4335"
              d="M12 5c1.6 0 3 .6 4.1 1.7l3.1-3.1C17.3 1.8 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.8C6.2 7.2 8.9 5 12 5z"
            />
            <path
              fill="#4285F4"
              d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6l3.7 2.9c2.2-2 3.7-5 3.7-8.7z"
            />
            <path
              fill="#FBBC05"
              d="M5.3 14.8c-.2-.8-.4-1.6-.4-2.5s.2-1.7.4-2.5L1.6 7C.6 9 0 11.2 0 13.5s.6 4.5 1.6 6.5l3.7-2.9z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5l-3.7 2.8C3.5 21.4 7.4 24 12 24z"
            />
          </svg>
        )}
        <span>{label ?? pick(locale, 'Continue with Google', 'Google വഴി തുടരുക', 'المتابعة عبر Google')}</span>
      </button>

      {error && (
        <p className="text-xs text-red-600 dark:text-red-400 text-center">{error}</p>
      )}
    </div>
  );
}
