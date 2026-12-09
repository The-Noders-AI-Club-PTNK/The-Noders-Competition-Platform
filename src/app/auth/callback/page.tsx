'use client';

import { useEffect, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import { AuthCard } from '@/components/auth/AuthCard';

function safePath(value: string | null): string | null {
  return value && value.startsWith('/') && !value.startsWith('//') ? value : null;
}

/**
 * Auth callback landing page.
 * - Query-string flows (?code=..., ?token_hash=...&type=..., ?error=...) are
 *   delegated immediately to the server route /auth/confirm so cookies are set
 *   before rendering any protected page.
 * - Hash-fragment flows (#access_token=... from supabase.auth.resend() when
 *   using {{ .ConfirmationURL }}) are consumed here because browsers never
 *   send URL #fragments to the server.
 */
export default function AuthCallbackPage() {
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    let cancelled = false;

    async function handleCallback() {
      const search = window.location.search;
      const searchParams = new URLSearchParams(search);

      if (
        searchParams.has('code') ||
        searchParams.has('token_hash') ||
        searchParams.has('error') ||
        searchParams.has('error_code')
      ) {
        window.location.replace(`/auth/confirm${search}`);
        return;
      }

      const hash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
      const hashParams = new URLSearchParams(hash);
      const hashError = hashParams.get('error') || hashParams.get('error_code');

      if (hashError) {
        const errorCode = hashParams.get('error_code');
        const errorDescription = hashParams.get('error_description');
        const msg =
          errorCode === 'otp_expired' ||
          errorDescription?.toLowerCase().includes('expired')
            ? 'This verification link has expired or was already used. Please request a new one.'
            : errorDescription || 'Email verification failed. Please request a new link.';
        window.location.replace(`/login?error=${encodeURIComponent(msg)}`);
        return;
      }

      const accessToken = hashParams.get('access_token');
      const refreshToken = hashParams.get('refresh_token');

      if (accessToken && refreshToken) {
        const supabase = createClient();
        const { data, error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });

        if (cancelled) return;

        if (error || !data.session) {
          window.location.replace(
            `/login?error=${encodeURIComponent('Email verification failed. Please try again.')}`
          );
          return;
        }

        const explicitNext = safePath(searchParams.get('next'));
        if (explicitNext) {
          window.location.replace(explicitNext);
          return;
        }

        if (hashParams.get('type') === 'recovery') {
          window.location.replace('/auth/reset-password');
          return;
        }

        const { data: userProfile } = (await supabase
          .from('users')
          .select('role')
          .eq('id', data.session.user.id)
          .maybeSingle()) as { data: { role: string } | null };

        if (cancelled) return;

        window.location.replace(
          userProfile?.role === 'admin' ? '/admin/dashboard' : '/dashboard'
        );
        return;
      }

      window.location.replace(
        `/login?error=${encodeURIComponent('Invalid verification link.')}`
      );
    }

    handleCallback();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <AuthCard
      eyebrow="Account"
      title="Verifying your link"
      sub="Please wait a moment while we confirm your session."
    >
      <p className="text-[15px] text-text-secondary">
        Redirecting you automatically…
      </p>
    </AuthCard>
  );
}
