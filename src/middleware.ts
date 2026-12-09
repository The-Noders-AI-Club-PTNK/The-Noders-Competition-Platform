import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import {
  buildPartitionedDeleteHeader,
  isCookieDeletion,
  isHttpsRequest,
  isSupabaseAuthCookieName,
  mergeAuthCookieOptions,
  resolveRequestOrigin,
} from '@/lib/supabase/cookies';
import { createMockSupabaseClient, hasSupabaseEnv } from '@/lib/supabase/mock';

const PROTECTED_PATHS = ['/dashboard', '/admin', '/profile', '/teams'];
const AUTH_PATHS = ['/login', '/signup'];

function safeRedirectPath(value: string | null): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return null;
  if (AUTH_PATHS.some((path) => value === path || value.startsWith(`${path}?`) || value.startsWith(`${path}/`))) {
    return null;
  }
  return value;
}

function applyNoStore(res: NextResponse): NextResponse {
  res.headers.set(
    'Cache-Control',
    'private, no-store, no-cache, max-age=0, must-revalidate'
  );
  res.headers.set('Pragma', 'no-cache');
  return res;
}

function isNonRetryableAuthError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { name?: string; status?: number; code?: string; message?: string };
  if (err.name === 'AuthRetryableFetchError') return false;
  if (typeof err.status === 'number' && err.status >= 500) return false;
  if (
    err.code === 'refresh_token_not_found' ||
    err.code === 'session_not_found' ||
    err.status === 400 ||
    err.status === 401 ||
    err.status === 403
  ) {
    return true;
  }
  return typeof err.message === 'string' && err.message.includes('Refresh Token');
}

export async function middleware(request: NextRequest) {
  const isHttps = isHttpsRequest(request.headers, request.nextUrl.protocol);
  const origin = resolveRequestOrigin(
    request.headers,
    request.nextUrl.origin,
    request.nextUrl.protocol
  );
  const pathname = request.nextUrl.pathname;

  // Handle email verification code / token_hash in URL (redirect from email)
  const isAuthVerifyRoute =
    pathname.startsWith('/auth/callback') ||
    pathname.startsWith('/auth/confirm');
  const code = request.nextUrl.searchParams.get('code');
  const tokenHash = request.nextUrl.searchParams.get('token_hash');
  const otpType = request.nextUrl.searchParams.get('type');

  if (!isAuthVerifyRoute && (code || (tokenHash && otpType))) {
    const confirmUrl = new URL('/auth/confirm', origin);
    if (code) confirmUrl.searchParams.set('code', code);
    if (tokenHash) confirmUrl.searchParams.set('token_hash', tokenHash);
    if (otpType) confirmUrl.searchParams.set('type', otpType);
    // Keep where the link pointed (e.g. /auth/reset-password) so the handler lands there.
    const explicitNext = request.nextUrl.searchParams.get('next');
    if (explicitNext) {
      confirmUrl.searchParams.set('next', explicitNext);
    } else if (pathname !== '/') {
      confirmUrl.searchParams.set('next', pathname);
    }
    return applyNoStore(NextResponse.redirect(confirmUrl));
  }

  if (isAuthVerifyRoute) {
    return applyNoStore(NextResponse.next({ request }));
  }

  const isProtectedPath = PROTECTED_PATHS.some((path) =>
    pathname.startsWith(path)
  );
  const isAuthPath = AUTH_PATHS.some((path) => pathname.startsWith(path));
  const isPrefetch =
    request.headers.get('next-router-prefetch') !== null ||
    request.headers.get('purpose') === 'prefetch' ||
    request.headers.get('x-middleware-prefetch') === '1';

  // Never race refresh tokens on background Next.js prefetches for public routes.
  if (isPrefetch && !isProtectedPath && !isAuthPath) {
    return NextResponse.next({ request });
  }

  const hasAuthCookie = request.cookies
    .getAll()
    .some((cookie) => isSupabaseAuthCookieName(cookie.name));

  // Without an auth cookie there is no session to validate or refresh.
  if (!hasAuthCookie) {
    if (isProtectedPath) {
      const redirectUrl = new URL('/login', origin);
      const fullTarget = `${pathname}${request.nextUrl.search}`;
      redirectUrl.searchParams.set('redirect', fullTarget);
      return applyNoStore(NextResponse.redirect(redirectUrl));
    }
    const res = NextResponse.next({ request });
    return isAuthPath ? applyNoStore(res) : res;
  }

  let response = NextResponse.next({
    request,
  });
  const deletedCookieNames = new Set<string>();

  function appendPartitionedDeletes(res: NextResponse): NextResponse {
    if (!isHttps || deletedCookieNames.size === 0) return res;
    deletedCookieNames.forEach((name) => {
      res.headers.append('set-cookie', buildPartitionedDeleteHeader(name));
    });
    return res;
  }

  // Helper to preserve refreshed/cleared session cookies across redirects
  function redirectWithCookies(url: string | URL): NextResponse {
    const redirectResponse = NextResponse.redirect(url);
    response.cookies.getAll().forEach((cookie) => {
      redirectResponse.cookies.set(cookie);
    });
    return appendPartitionedDeletes(applyNoStore(redirectResponse));
  }

  const supabase = hasSupabaseEnv()
    ? createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
          cookies: {
            getAll() {
              return request.cookies.getAll();
            },
            setAll(cookiesToSet) {
              const previousCookies = response.cookies.getAll();

              cookiesToSet.forEach(({ name, value, options }) => {
                if (isCookieDeletion(value, options)) {
                  request.cookies.delete(name);
                  deletedCookieNames.add(name);
                } else {
                  request.cookies.set(name, value);
                  deletedCookieNames.delete(name);
                }
              });

              response = NextResponse.next({
                request,
              });

              previousCookies.forEach((cookie) => {
                response.cookies.set(cookie);
              });

              cookiesToSet.forEach(({ name, value, options }) => {
                response.cookies.set(
                  name,
                  value,
                  mergeAuthCookieOptions(options, isHttps)
                );
              });
            },
          },
        }
      )
    : createMockSupabaseClient();

  // Refresh session if expired
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  // Ensure invalid/revoked auth cookies are cleared from both request and response
  // so downstream Server Components do not retry the same dead refresh token.
  if (!user && isNonRetryableAuthError(authError)) {
    const remainingAuthCookies = request.cookies
      .getAll()
      .filter((cookie) => isSupabaseAuthCookieName(cookie.name));

    remainingAuthCookies.forEach(({ name }) => {
      request.cookies.delete(name);
      deletedCookieNames.add(name);
    });

    if (remainingAuthCookies.length > 0) {
      const previousCookies = response.cookies.getAll();
      response = NextResponse.next({ request });
      previousCookies.forEach((cookie) => {
        response.cookies.set(cookie);
      });
      remainingAuthCookies.forEach(({ name }) => {
        response.cookies.set(
          name,
          '',
          mergeAuthCookieOptions({ maxAge: 0 }, isHttps)
        );
      });
    }
  }

  if (isProtectedPath || isAuthPath) {
    applyNoStore(response);
  }

  if (isProtectedPath && !user) {
    const redirectUrl = new URL('/login', origin);
    const fullTarget = `${pathname}${request.nextUrl.search}`;
    redirectUrl.searchParams.set('redirect', fullTarget);
    return redirectWithCookies(redirectUrl);
  }

  // Admin-only routes
  const isAdminPath = pathname.startsWith('/admin');
  if (isAdminPath && user) {
    const { data: profile } = (await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .maybeSingle()) as { data: { role: string } | null };

    if (profile?.role !== 'admin') {
      return redirectWithCookies(new URL('/dashboard', origin));
    }
  }

  // Auth routes - redirect appropriately if already logged in
  if (isAuthPath && user) {
    const { data: profile } = (await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .maybeSingle()) as { data: { role: string } | null };

    const isAdmin = profile?.role === 'admin';
    const requestedRedirect = safeRedirectPath(
      request.nextUrl.searchParams.get('redirect')
    );

    if (
      requestedRedirect &&
      (!requestedRedirect.startsWith('/admin') || isAdmin)
    ) {
      return redirectWithCookies(new URL(requestedRedirect, origin));
    }

    if (isAdmin) {
      return redirectWithCookies(new URL('/admin/dashboard', origin));
    }
    return redirectWithCookies(new URL('/dashboard', origin));
  }

  return appendPartitionedDeletes(response);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
