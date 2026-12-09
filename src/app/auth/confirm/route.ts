import { createServerClient, type CookieOptions } from '@supabase/ssr';
import type { EmailOtpType } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import {
  buildPartitionedDeleteHeader,
  isCookieDeletion,
  isHttpsRequest,
  isSupabaseSessionCookieName,
  mergeAuthCookieOptions,
  resolveRequestOrigin,
} from '@/lib/supabase/cookies';
import { createMockSupabaseClient, hasSupabaseEnv } from '@/lib/supabase/mock';
import type { Database } from '@/types/database.types';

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

function redirectWithCookies(
  url: URL,
  cookiesToSet: { name: string; value: string; options: CookieOptions }[],
  isHttps: boolean
) {
  const response = NextResponse.redirect(url);
  const deletedNames = new Set<string>();
  cookiesToSet.forEach(({ name, value, options }) => {
    if (isCookieDeletion(value, options)) {
      deletedNames.add(name);
    } else {
      deletedNames.delete(name);
    }
    response.cookies.set(name, value, mergeAuthCookieOptions(options, isHttps));
  });
  if (isHttps) {
    deletedNames.forEach((name) => {
      response.headers.append('set-cookie', buildPartitionedDeleteHeader(name));
    });
  }
  response.headers.set(
    'Cache-Control',
    'private, no-store, no-cache, max-age=0, must-revalidate'
  );
  return response;
}

function mapTokenError(errorCode: string | null, message?: string): string {
  if (errorCode === 'otp_expired' || message?.toLowerCase().includes('expired')) {
    return 'This verification link has expired or was already used. Please request a new one.';
  }
  return 'Email verification failed or the link is invalid. Please request a new one.';
}

async function resolveDestination(
  supabase: ReturnType<typeof createServerClient<Database>>,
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

export function HEAD() {
  return new Response(null, {
    status: 200,
    headers: {
      'Cache-Control': 'private, no-store, no-cache, max-age=0, must-revalidate',
    },
  });
}

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const origin = resolveRequestOrigin(
    request.headers,
    requestUrl.origin,
    requestUrl.protocol
  );
  const isHttps = isHttpsRequest(request.headers, requestUrl.protocol);

  const code = requestUrl.searchParams.get('code');
  const tokenHash = requestUrl.searchParams.get('token_hash');
  const rawType = requestUrl.searchParams.get('type');
  const errorParam = requestUrl.searchParams.get('error');
  const errorCode = requestUrl.searchParams.get('error_code');
  const errorDescription = requestUrl.searchParams.get('error_description');
  const explicitNext = safePath(requestUrl.searchParams.get('next'));

  const pendingCookies: { name: string; value: string; options: CookieOptions }[] = [];
  const existingSessionCookieNames = request.cookies
    .getAll()
    .map((c) => c.name)
    .filter((name) => isSupabaseSessionCookieName(name));

  if (errorParam || errorCode) {
    return redirectWithCookies(
      new URL(
        `/login?error=${encodeURIComponent(mapTokenError(errorCode, errorDescription ?? undefined))}`,
        origin
      ),
      pendingCookies,
      isHttps
    );
  }

  // Only expose PKCE code-verifier cookies to the verification client so any
  // pre-existing expired session cookie never triggers a background refresh or
  // SIGNED_OUT overwrite while verifyOtp / exchangeCodeForSession runs.
  const verificationCookies = request.cookies
    .getAll()
    .filter((c) => c.name.endsWith('-code-verifier'));

  function expireReplacedSessionChunks() {
    const writtenNames = new Set(pendingCookies.map((c) => c.name));
    existingSessionCookieNames.forEach((name) => {
      if (!writtenNames.has(name)) {
        pendingCookies.push({ name, value: '', options: { maxAge: 0 } });
      }
    });
  }

  const supabase = hasSupabaseEnv()
    ? createServerClient<Database>(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
          cookies: {
            getAll() {
              return verificationCookies;
            },
            setAll(cookiesToSet) {
              cookiesToSet.forEach((c) => {
                pendingCookies.push(c);
                const idx = verificationCookies.findIndex((v) => v.name === c.name);
                if (c.value === '' || c.options?.maxAge === 0) {
                  if (idx !== -1) verificationCookies.splice(idx, 1);
                } else if (idx !== -1) {
                  verificationCookies[idx] = { name: c.name, value: c.value };
                } else {
                  verificationCookies.push({ name: c.name, value: c.value });
                }
              });
            },
          },
        }
      )
    : (createMockSupabaseClient<Database>() as unknown as ReturnType<
        typeof createServerClient<Database>
      >);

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
        return redirectWithCookies(
          new URL(
            `/login?error=${encodeURIComponent(mapTokenError(error?.code ?? null, error?.message))}`,
            origin
          ),
          pendingCookies,
          isHttps
        );
      }

      expireReplacedSessionChunks();
      const destination = await resolveDestination(
        supabase,
        data.session.user.id,
        explicitNext,
        otpType === 'recovery'
      );
      return redirectWithCookies(
        new URL(destination, origin),
        pendingCookies,
        isHttps
      );
    }

    // 2. PKCE code exchange flow (signUp / resetPasswordForEmail with {{ .ConfirmationURL }})
    if (code) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);

      if (error || !data.session) {
        console.error('Error exchanging code for session:', error);
        return redirectWithCookies(
          new URL(
            `/login?error=${encodeURIComponent(mapTokenError(error?.code ?? null, error?.message))}`,
            origin
          ),
          pendingCookies,
          isHttps
        );
      }

      expireReplacedSessionChunks();
      const redirectType = (data as { redirectType?: string | null }).redirectType;
      const destination = await resolveDestination(
        supabase,
        data.session.user.id,
        explicitNext,
        redirectType === 'PASSWORD_RECOVERY'
      );
      return redirectWithCookies(
        new URL(destination, origin),
        pendingCookies,
        isHttps
      );
    }
  } catch (err) {
    console.error('Unexpected error during auth confirmation:', err);
    return redirectWithCookies(
      new URL(
        `/login?error=${encodeURIComponent('An unexpected error occurred.')}`,
        origin
      ),
      pendingCookies,
      isHttps
    );
  }

  return redirectWithCookies(
    new URL(
      `/login?error=${encodeURIComponent('Invalid verification link.')}`,
      origin
    ),
    pendingCookies,
    isHttps
  );
}
