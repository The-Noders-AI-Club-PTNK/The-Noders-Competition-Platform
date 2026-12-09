import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import {
  isHttpsRequest,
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

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({
    request,
  });

  const isHttps = isHttpsRequest(request.headers, request.nextUrl.protocol);
  const origin = resolveRequestOrigin(
    request.headers,
    request.nextUrl.origin,
    request.nextUrl.protocol
  );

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
              cookiesToSet.forEach(({ name, value, options }) => {
                if (value === '' || options?.maxAge === 0) {
                  request.cookies.delete(name);
                } else {
                  request.cookies.set(name, value);
                }
              });

              response = NextResponse.next({
                request,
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

  // Helper to preserve refreshed session cookies across redirects
  function redirectWithCookies(url: string | URL): NextResponse {
    const redirectResponse = NextResponse.redirect(url);
    response.cookies.getAll().forEach((cookie) => {
      redirectResponse.cookies.set(cookie);
    });
    return applyNoStore(redirectResponse);
  }

  // Handle email verification code / token_hash in URL (redirect from email)
  const isAuthVerifyRoute =
    request.nextUrl.pathname.startsWith('/auth/callback') ||
    request.nextUrl.pathname.startsWith('/auth/confirm');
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
    } else if (request.nextUrl.pathname !== '/') {
      confirmUrl.searchParams.set('next', request.nextUrl.pathname);
    }
    return redirectWithCookies(confirmUrl);
  }

  // Refresh session if expired
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const isProtectedPath = PROTECTED_PATHS.some((path) =>
    pathname.startsWith(path)
  );
  const isAuthPath = AUTH_PATHS.some((path) => pathname.startsWith(path));

  if (isProtectedPath || isAuthPath || isAuthVerifyRoute) {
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

  return response;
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
