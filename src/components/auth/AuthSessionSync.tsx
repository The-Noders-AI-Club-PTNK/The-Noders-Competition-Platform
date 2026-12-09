'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import {
  buildPartitionedDeleteHeader,
  isHttpsBrowser,
  isSupabaseAuthCookieName,
} from '@/lib/supabase/cookies';

function clearBrowserAuthCookies() {
  if (typeof document === 'undefined' || !document.cookie) return;
  const isHttps = isHttpsBrowser();
  const names = document.cookie
    .split(';')
    .map((entry) => entry.trim().split('=')[0])
    .filter((name) => name && isSupabaseAuthCookieName(name));

  names.forEach((name) => {
    document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax${isHttps ? '; Secure' : ''}`;
    if (isHttps) {
      document.cookie = buildPartitionedDeleteHeader(name);
    }
  });
}

/**
 * Keeps Next.js Server Components (such as the header and protected pages)
 * synchronized when browser-side Supabase auth state changes (auto token
 * refresh, client-side callback session setup, or sign-in/sign-out across tabs).
 */
export default function AuthSessionSync() {
  const router = useRouter();
  const lastUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const supabase = createClient();
    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (active && lastUserIdRef.current === undefined) {
        lastUserIdRef.current = data.session?.user?.id ?? null;
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      const nextUserId = session?.user?.id ?? null;
      const prevUserId = lastUserIdRef.current;

      if (event === 'INITIAL_SESSION') {
        if (prevUserId === undefined) {
          lastUserIdRef.current = nextUserId;
        }
        return;
      }

      if (event === 'SIGNED_OUT') {
        lastUserIdRef.current = null;
        clearBrowserAuthCookies();
        if (typeof prevUserId === 'string') {
          router.refresh();
        }
        return;
      }

      if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        lastUserIdRef.current = nextUserId;
        router.refresh();
        return;
      }

      if (event === 'SIGNED_IN') {
        lastUserIdRef.current = nextUserId;
        if (prevUserId !== undefined && prevUserId !== nextUserId) {
          router.refresh();
        }
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [router]);

  return null;
}
