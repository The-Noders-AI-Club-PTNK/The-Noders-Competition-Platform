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
 * Build Supabase auth cookie attributes that work both in top-level tabs and
 * inside HTTPS embedded iframes, while still functioning on local HTTP dev.
 *
 * Note: Supabase SSR browser/server sync requires `httpOnly: false` so the
 * browser client can read and auto-refresh session cookies alongside SSR.
 */
export function mergeAuthCookieOptions(
  options: CookieOptions | undefined,
  isHttps: boolean
): CookieOptions {
  const base: CookieOptions = {
    path: '/',
    httpOnly: false,
    ...options,
  };

  if (isHttps) {
    return {
      ...base,
      sameSite: 'none',
      secure: true,
      partitioned: true,
    };
  }

  return {
    ...base,
    sameSite: 'lax',
    secure: false,
  };
}

export function getBrowserCookieOptions(): CookieOptions {
  return mergeAuthCookieOptions(undefined, isHttpsBrowser());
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
