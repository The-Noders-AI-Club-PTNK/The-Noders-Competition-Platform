import type { EmailOtpType } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

const VALID_OTP_TYPES = new Set<EmailOtpType>([
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
]);

function safePath(value: string | null): string | null {
  return value && value.startsWith('/') && !value.startsWith('//') ? value : null;
}

function redirectToLoginError(origin: string, message: string) {
  return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(message)}`, origin));
}

function mapTokenError(errorCode: string | null, message?: string): string {
  if (errorCode === 'otp_expired' || message?.toLowerCase().includes('expired')) {
    return 'This verification link has expired or was already used. Please request a new one.';
  }
  return 'Email verification failed or the link is invalid. Please request a new one.';
}

async function resolveDestination(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  explicitNext: string | null,
  isRecovery: boolean
): Promise<string> {
  if (explicitNext) return explicitNext;
  if (isRecovery) return '/auth/reset-password';

  const { data: userProfile } = (await supabase
    .from('users')
    .select('role')
    .eq('id', userId)
    .maybeSingle()) as { data: { role: string } | null };

  return userProfile?.role === 'admin' ? '/admin/dashboard' : '/dashboard';
}

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const tokenHash = requestUrl.searchParams.get('token_hash');
  const rawType = requestUrl.searchParams.get('type');
  const errorParam = requestUrl.searchParams.get('error');
  const errorCode = requestUrl.searchParams.get('error_code');
  const errorDescription = requestUrl.searchParams.get('error_description');
  const explicitNext = safePath(requestUrl.searchParams.get('next'));

  if (errorParam || errorCode) {
    return redirectToLoginError(
      requestUrl.origin,
      mapTokenError(errorCode, errorDescription ?? undefined)
    );
  }

  const supabase = await createClient();

  try {
    // 1. Token-hash OTP flow (works for signup, resend, and recovery across browsers/devices)
    if (tokenHash && rawType && VALID_OTP_TYPES.has(rawType as EmailOtpType)) {
      const otpType = rawType as EmailOtpType;
      const { data, error } = await supabase.auth.verifyOtp({
        type: otpType,
        token_hash: tokenHash,
      });

      if (error || !data.session) {
        console.error('Error verifying OTP token_hash:', error);
        return redirectToLoginError(
          requestUrl.origin,
          mapTokenError(error?.code ?? null, error?.message)
        );
      }

      const destination = await resolveDestination(
        supabase,
        data.session.user.id,
        explicitNext,
        otpType === 'recovery'
      );
      return NextResponse.redirect(new URL(destination, requestUrl.origin));
    }

    // 2. PKCE code exchange flow (signUp / resetPasswordForEmail with {{ .ConfirmationURL }})
    if (code) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);

      if (error || !data.session) {
        console.error('Error exchanging code for session:', error);
        return redirectToLoginError(
          requestUrl.origin,
          mapTokenError(error?.code ?? null, error?.message)
        );
      }

      const redirectType = (data as { redirectType?: string | null }).redirectType;
      const destination = await resolveDestination(
        supabase,
        data.session.user.id,
        explicitNext,
        redirectType === 'PASSWORD_RECOVERY'
      );
      return NextResponse.redirect(new URL(destination, requestUrl.origin));
    }
  } catch (err) {
    console.error('Unexpected error during auth confirmation:', err);
    return redirectToLoginError(requestUrl.origin, 'An unexpected error occurred.');
  }

  return redirectToLoginError(requestUrl.origin, 'Invalid verification link.');
}
