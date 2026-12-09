import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { createMockSupabaseClient, hasSupabaseEnv } from '@/lib/supabase/mock';

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = hasSupabaseEnv()
    ? createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
          cookies: {
            get(name: string) {
              return request.cookies.get(name)?.value;
            },
        set(name: string, value: string, options: CookieOptions) {
          request.cookies.set({
            name,
            value,
            ...options,
          });
          response = NextResponse.next({
            request: {
              headers: request.headers,
            },
          });
          response.cookies.set({
            name,
            value,
            ...options,
          });
        },
        remove(name: string, options: CookieOptions) {
          request.cookies.set({
            name,
            value: '',
            ...options,
          });
          response = NextResponse.next({
            request: {
              headers: request.headers,
            },
          });
          response.cookies.set({
            name,
            value: '',
            ...options,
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
    return redirectResponse;
  }

  // Handle email verification code / token_hash in URL (redirect from email)
  const isAuthVerifyRoute =
    request.nextUrl.pathname.startsWith('/auth/callback') ||
    request.nextUrl.pathname.startsWith('/auth/confirm');
  const code = request.nextUrl.searchParams.get('code');
  const tokenHash = request.nextUrl.searchParams.get('token_hash');
  const otpType = request.nextUrl.searchParams.get('type');

  if (!isAuthVerifyRoute && (code || (tokenHash && otpType))) {
    const confirmUrl = new URL('/auth/confirm', request.url);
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
  const { data: { user } } = await supabase.auth.getUser();

  // Protected routes - require authentication
  const protectedPaths = ['/dashboard', '/admin', '/profile', '/teams'];
  const isProtectedPath = protectedPaths.some(path =>
    request.nextUrl.pathname.startsWith(path)
  );

  if (isProtectedPath && !user) {
    // Redirect to login if accessing protected route without auth
    const redirectUrl = new URL('/login', request.url);
    redirectUrl.searchParams.set('redirect', request.nextUrl.pathname);
    return redirectWithCookies(redirectUrl);
  }

  // Admin-only routes
  const isAdminPath = request.nextUrl.pathname.startsWith('/admin');
  if (isAdminPath && user) {
    // Check if user is admin
    const { data: profile } = await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .single();

    if (profile?.role !== 'admin') {
      // Redirect non-admin users away from admin routes
      return redirectWithCookies(new URL('/dashboard', request.url));
    }
  }

  // Auth routes - redirect to dashboard if already logged in
  const authPaths = ['/login', '/signup'];
  const isAuthPath = authPaths.some(path =>
    request.nextUrl.pathname.startsWith(path)
  );

  if (isAuthPath && user) {
    // Check user role to redirect appropriately
    const { data: profile } = await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .single();

    if (profile?.role === 'admin') {
      return redirectWithCookies(new URL('/admin/dashboard', request.url));
    }
    return redirectWithCookies(new URL('/dashboard', request.url));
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
