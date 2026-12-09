import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@/types/database.types';
import { createMockSupabaseClient, hasSupabaseEnv } from './mock';

type BrowserSupabaseClient = ReturnType<typeof createBrowserClient<Database>>;
let client: BrowserSupabaseClient | undefined;

export function createClient(): BrowserSupabaseClient {
  if (!hasSupabaseEnv()) {
    return createMockSupabaseClient<Database>() as unknown as BrowserSupabaseClient;
  }
  if (client) return client;
  try {
    client = createBrowserClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        auth: {
          lock: async (name, _acquireTimeout, fn) => {
            if (typeof navigator !== 'undefined' && navigator?.locks) {
              try {
                return await navigator.locks.request(name, fn);
              } catch {
                return await fn();
              }
            }
            return await fn();
          },
        },
      }
    );
    return client;
  } catch {
    return createMockSupabaseClient<Database>() as unknown as BrowserSupabaseClient;
  }
}
