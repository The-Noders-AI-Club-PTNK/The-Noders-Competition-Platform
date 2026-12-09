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

export function isSupabaseSessionCookieName(name: string): boolean {
  return /^sb-.+-auth-token(?:\.\d+)?$/.test(name);
}

function decodeBase64UrlUtf8(input: string): string {
  const padded = input
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(input.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Inspect Supabase SSR session cookies locally to check whether the access
 * token is expired or within the refresh margin (default 120s, safely above
 * GoTrueClient's 90s EXPIRY_MARGIN_MS). Returns `true` whenever a refresh or
 * cleanup via `supabase.auth.getUser()` is needed.
 */
export function needsSessionRefresh(
  cookies: ReadonlyArray<{ name: string; value: string }>,
  marginMs = 120_000
): boolean {
  const groups = new Map<string, Map<number, string>>();

  for (const { name, value } of cookies) {
    const match = name.match(/^(sb-.+-auth-token)(?:\.(\d+))?$/);
    if (!match) continue;
    const base = match[1];
    const index = match[2] !== undefined ? Number(match[2]) : -1;
    let map = groups.get(base);
    if (!map) {
      map = new Map();
      groups.set(base, map);
    }
    map.set(index, value);
  }

  if (groups.size !== 1) return true;

  const parts = Array.from(groups.values())[0];
  let raw = '';
  if (parts.has(-1)) {
    raw = parts.get(-1)!;
  } else {
    for (let i = 0; i < parts.size; i += 1) {
      const chunk = parts.get(i);
      if (chunk === undefined) return true;
      raw += chunk;
    }
  }

  if (!raw) return true;

  try {
    const jsonText = raw.startsWith('base64-')
      ? decodeBase64UrlUtf8(raw.slice('base64-'.length))
      : raw;
    const session = JSON.parse(jsonText) as {
      access_token?: unknown;
      refresh_token?: unknown;
      expires_at?: unknown;
    };

    if (
      typeof session.access_token !== 'string' ||
      !session.access_token ||
      typeof session.refresh_token !== 'string' ||
      !session.refresh_token
    ) {
      return true;
    }

    let expiresAtSec =
      typeof session.expires_at === 'number' ? session.expires_at : null;

    if (expiresAtSec === null) {
      const jwtParts = session.access_token.split('.');
      if (jwtParts.length !== 3) return true;
      const payload = JSON.parse(decodeBase64UrlUtf8(jwtParts[1])) as {
        exp?: unknown;
      };
      if (typeof payload.exp !== 'number') return true;
      expiresAtSec = payload.exp;
    }

    return expiresAtSec * 1000 - Date.now() < marginMs;
  } catch {
    return true;
  }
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
