import { createServerClient } from '@supabase/ssr';
import { createClient as createSupabaseClient, type User } from '@supabase/supabase-js';
import { cookies, headers } from 'next/headers';
import { cache } from 'react';
import type { Database } from '@/types/database.types';
import {
  isHttpsRequest,
  isSupabaseSessionCookieName,
  mergeAuthCookieOptions,
} from './cookies';
import {
  createMockSupabaseClient,
  hasSupabaseAdminEnv,
  hasSupabaseEnv,
} from './mock';

type ServerSupabaseClient = ReturnType<typeof createServerClient<Database>>;
type AdminSupabaseClient = ReturnType<typeof createSupabaseClient<Database>>;

/**
 * Per-request cached user lookup for Server Components so RootLayout
 * (HeaderWithAuth), AdminLayout, and page/data components share one
 * verified `supabase.auth.getUser()` round-trip per RSC render pass.
 */
export const getServerUser = cache(async (): Promise<User | null> => {
  if (!hasSupabaseEnv()) return null;

  const cookieStore = await cookies();
  const hasSessionCookie = cookieStore
    .getAll()
    .some((cookie) => isSupabaseSessionCookieName(cookie.name));

  if (!hasSessionCookie) return null;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user ?? null;
});

export async function createClient(): Promise<ServerSupabaseClient> {
  if (!hasSupabaseEnv()) {
    return createMockSupabaseClient<Database>() as unknown as ServerSupabaseClient;
  }

  const cookieStore = await cookies();
  const headerStore = await headers();
  const isHttps = isHttpsRequest(headerStore);

  try {
    return createServerClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          },
          setAll(cookiesToSet) {
            try {
              cookiesToSet.forEach(({ name, value, options }) => {
                cookieStore.set(
                  name,
                  value,
                  mergeAuthCookieOptions(options, isHttps)
                );
              });
            } catch {
              // The `setAll` method was called from a Server Component.
              // This can be ignored when middleware refreshes user sessions.
            }
          },
        },
      }
    );
  } catch {
    return createMockSupabaseClient<Database>() as unknown as ServerSupabaseClient;
  }
}

// Admin client with service role key (bypasses RLS)
export function createAdminClient(): AdminSupabaseClient {
  if (!hasSupabaseAdminEnv()) {
    return createMockSupabaseClient<Database>() as unknown as AdminSupabaseClient;
  }

  try {
    return createSupabaseClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      }
    );
  } catch {
    return createMockSupabaseClient<Database>() as unknown as AdminSupabaseClient;
  }
}
