import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@/types/database.types';
import { getBrowserCookieOptions } from './cookies';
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
        cookieOptions: getBrowserCookieOptions(),
        auth: {
          detectSessionInUrl: false,
          lock: async (name, acquireTimeout, fn) => {
            if (typeof navigator !== 'undefined' && navigator?.locks) {
              const controller = new AbortController();
              const timeoutMs =
                typeof acquireTimeout === 'number' && acquireTimeout > 0
                  ? acquireTimeout
                  : 5000;
              const timer = setTimeout(() => controller.abort(), timeoutMs);
              let entered = false;
              try {
                return await navigator.locks.request(
                  name,
                  { signal: controller.signal },
                  async () => {
                    entered = true;
                    return await fn();
                  }
                );
              } catch (err) {
                if (entered) throw err;
                return await fn();
              } finally {
                clearTimeout(timer);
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
