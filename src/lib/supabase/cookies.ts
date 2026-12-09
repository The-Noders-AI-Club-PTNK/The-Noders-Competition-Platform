import type { CookieOptions } from '@supabase/ssr';

/**
 * Determine whether the incoming request is served over HTTPS (directly or
 * behind a TLS-terminating reverse proxy).
 */
export function isHttpsRequest(
  headers: Pick<Headers, 'get'>,
  urlProtocol?: string
): boolean {
  const forwardedProto = headers
    .get('x-forwarded-proto')
    ?.split(',')[0]
    ?.trim()
    .toLowerCase();

  if (forwardedProto === 'https') return true;
  if (forwardedProto === 'http') return false;
  if (urlProtocol === 'https:') return true;

  const host = (
    headers.get('x-forwarded-host') ||
    headers.get('host') ||
    ''
  )
    .trim()
    .toLowerCase();

  if (
    host &&
    !host.startsWith('localhost') &&
    !host.startsWith('127.0.0.1') &&
    !host.startsWith('0.0.0.0') &&
    process.env.NEXT_PUBLIC_SITE_URL?.startsWith('https://')
  ) {
    return true;
  }

  return false;
}

/**
 * Determine whether the browser is running on HTTPS.
 */
export function isHttpsBrowser(): boolean {
  return (
    typeof window !== 'undefined' && window.location?.protocol === 'https:'
  );
}

/**
 * Build standard Supabase auth cookie attributes for SSR and browser clients.
 *
 * Note: Supabase SSR browser/server sync requires `httpOnly: false` so the
 * browser client can read and auto-refresh session cookies alongside SSR.
 * Avoid `Partitioned` / `SameSite=None` on standard web requests because
 * CHIPS partitioned cookies live in a separate jar and fail to overwrite or
 * expire existing unpartitioned cookies.
 */
export function mergeAuthCookieOptions(
  options: CookieOptions | undefined,
  isHttps: boolean
): CookieOptions {
  return {
    path: '/',
    httpOnly: false,
    sameSite: 'lax',
    ...options,
    secure: isHttps,
  };
}

export function getBrowserCookieOptions(): CookieOptions {
  return mergeAuthCookieOptions(undefined, isHttpsBrowser());
}

export function isCookieDeletion(
  value: string,
  options?: CookieOptions
): boolean {
  return value === '' || options?.maxAge === 0;
}

export function isSupabaseAuthCookieName(name: string): boolean {
  return name.startsWith('sb-') && name.includes('-auth-token');
}

/**
 * Build a Set-Cookie header value that expires a legacy `Partitioned` cookie
 * when an auth cookie is deleted on HTTPS. Only emit on cookie deletion so
 * older browsers that ignore `Partitioned` never delete an active session.
 */
export function buildPartitionedDeleteHeader(name: string): string {
  return `${name}=; Path=/; Max-Age=0; SameSite=None; Secure; Partitioned`;
}

/**
 * Resolve the external origin of an incoming request, honoring validated
 * proxy headers so redirects never target internal loopback addresses.
 */
export function resolveRequestOrigin(
  headers: Pick<Headers, 'get'>,
  fallbackOrigin: string,
  urlProtocol?: string
): string {
  const forwardedHost = headers
    .get('x-forwarded-host')
    ?.split(',')[0]
    ?.trim();
  const rawHost =
    forwardedHost || headers.get('host')?.split(',')[0]?.trim() || '';

  if (rawHost && /^[a-z0-9.-]+(:\d+)?$/i.test(rawHost)) {
    const proto = isHttpsRequest(headers, urlProtocol) ? 'https' : 'http';
    return `${proto}://${rawHost}`;
  }

  return fallbackOrigin;
}
