import type { SupabaseClient } from '@supabase/supabase-js';

function isValidHttpUrl(value: string | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed === 'undefined' || trimmed === 'null') return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function hasSupabaseEnv(): boolean {
  return Boolean(
    isValidHttpUrl(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
  );
}

export function hasSupabaseAdminEnv(): boolean {
  return Boolean(
    isValidHttpUrl(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

const NOT_CONFIGURED_MSG =
  'Database is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to enable live data and authentication.';

function makeQueryBuilder() {
  let isSingle = false;

  const result = () => ({
    data: isSingle ? null : [],
    error: null,
    count: 0,
    status: 200,
    statusText: 'OK',
  });

  const builder: Record<string, any> = {
    select() {
      return builder;
    },
    insert() {
      return builder;
    },
    update() {
      return builder;
    },
    upsert() {
      return builder;
    },
    delete() {
      return builder;
    },
    eq() {
      return builder;
    },
    neq() {
      return builder;
    },
    gt() {
      return builder;
    },
    gte() {
      return builder;
    },
    lt() {
      return builder;
    },
    lte() {
      return builder;
    },
    like() {
      return builder;
    },
    ilike() {
      return builder;
    },
    is() {
      return builder;
    },
    in() {
      return builder;
    },
    contains() {
      return builder;
    },
    or() {
      return builder;
    },
    not() {
      return builder;
    },
    filter() {
      return builder;
    },
    order() {
      return builder;
    },
    limit() {
      return builder;
    },
    range() {
      return builder;
    },
    single() {
      isSingle = true;
      return Promise.resolve(result());
    },
    maybeSingle() {
      isSingle = true;
      return Promise.resolve(result());
    },
    then(onFulfilled: (value: any) => any, onRejected?: (reason: any) => any) {
      return Promise.resolve(result()).then(onFulfilled, onRejected);
    },
  };

  return builder;
}

function authUnavailableError() {
  return {
    name: 'AuthApiError',
    message: NOT_CONFIGURED_MSG,
    status: 503,
    code: 'service_unavailable',
  };
}

export function createMockSupabaseClient<T = any>(): SupabaseClient<T> {
  const mock = {
    from: () => makeQueryBuilder(),
    rpc: () => Promise.resolve({ data: null, error: null }),
    auth: {
      getUser: async () => ({ data: { user: null }, error: null }),
      getSession: async () => ({ data: { session: null }, error: null }),
      signInWithPassword: async () => ({
        data: { user: null, session: null },
        error: authUnavailableError(),
      }),
      signUp: async () => ({
        data: { user: null, session: null },
        error: authUnavailableError(),
      }),
      signOut: async () => ({ error: null }),
      resetPasswordForEmail: async () => ({
        data: {},
        error: authUnavailableError(),
      }),
      updateUser: async () => ({
        data: { user: null },
        error: authUnavailableError(),
      }),
      resend: async () => ({
        data: { user: null, session: null },
        error: authUnavailableError(),
      }),
      verifyOtp: async () => ({
        data: { user: null, session: null },
        error: authUnavailableError(),
      }),
      exchangeCodeForSession: async () => ({
        data: { user: null, session: null },
        error: authUnavailableError(),
      }),
      setSession: async () => ({
        data: { user: null, session: null },
        error: authUnavailableError(),
      }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => {} } },
      }),
    },
    storage: {
      from: () => ({
        upload: async () => ({ data: null, error: { message: NOT_CONFIGURED_MSG } }),
        download: async () => ({ data: null, error: { message: NOT_CONFIGURED_MSG } }),
        remove: async () => ({ data: [], error: null }),
        getPublicUrl: (path: string) => ({ data: { publicUrl: path || '' } }),
      }),
    },
    functions: {
      invoke: async () => ({ data: null, error: { message: NOT_CONFIGURED_MSG } }),
    },
  };

  return mock as unknown as SupabaseClient<T>;
}
