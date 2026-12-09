import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import type { Database } from '@/types/database.types';
import {
  createMockSupabaseClient,
  hasSupabaseAdminEnv,
  hasSupabaseEnv,
} from './mock';

type ServerSupabaseClient = ReturnType<typeof createServerClient<Database>>;
type AdminSupabaseClient = ReturnType<typeof createSupabaseClient<Database>>;

export async function createClient(): Promise<ServerSupabaseClient> {
  if (!hasSupabaseEnv()) {
    return createMockSupabaseClient<Database>() as unknown as ServerSupabaseClient;
  }

  const cookieStore = await cookies();

  try {
    return createServerClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          get(name: string) {
            return cookieStore.get(name)?.value;
          },
          set(name: string, value: string, options: CookieOptions) {
            try {
              cookieStore.set({ name, value, ...options });
            } catch (error) {
              // The `set` method was called from a Server Component.
              // This can be ignored if you have middleware refreshing
              // user sessions.
            }
          },
          remove(name: string, options: CookieOptions) {
            try {
              cookieStore.set({ name, value: '', ...options });
            } catch (error) {
              // The `delete` method was called from a Server Component.
              // This can be ignored if you have middleware refreshing
              // user sessions.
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
