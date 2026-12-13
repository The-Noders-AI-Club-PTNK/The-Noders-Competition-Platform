import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js';
import { createMockSupabaseClient, hasSupabaseAdminEnv, hasSupabaseEnv } from './mock';

let client: SupabaseClient | undefined;

/**
 * Cookie-less, anonymous Supabase client for PUBLIC data only (contests,
 * leaderboards, practice stats). It reads exactly what a signed-out visitor
 * can read under RLS, so its results are safe to cache and share between
 * users. Never use it for anything user-specific.
 */
export function createPublicClient(): SupabaseClient {
  if (!hasSupabaseEnv()) {
    return createMockSupabaseClient();
  }
  if (!client) {
    try {
      client = createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
    } catch {
      return createMockSupabaseClient();
    }
  }
  return client;
}

let serviceClient: SupabaseClient | undefined;

/**
 * Cookie-less service-role client for public aggregate counts (e.g. total users)
 * inside `unstable_cache` where `next/headers` cannot be imported or read.
 */
export function createServiceClient(): SupabaseClient {
  if (!hasSupabaseAdminEnv()) {
    return createMockSupabaseClient();
  }
  if (!serviceClient) {
    try {
      serviceClient = createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
    } catch {
      return createMockSupabaseClient();
    }
  }
  return serviceClient;
}
