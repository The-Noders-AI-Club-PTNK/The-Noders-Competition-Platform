'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

export async function signIn(formData: FormData) {
  const email = (formData.get('email') as string | null)?.trim() ?? '';
  const password = (formData.get('password') as string | null) ?? '';
  const redirectTo = formData.get('redirect') as string | null;

  if (!email || !password) {
    return { error: 'Email and password are required' };
  }

  const supabase = await createClient();

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.user) {
    // Map Supabase errors to user-friendly messages
    const errorMessages: Record<string, string> = {
      'Invalid login credentials': 'Invalid email or password',
      'Email not confirmed': 'Please verify your email before logging in',
    };

    return {
      error:
        (error?.message ? errorMessages[error.message] || error.message : null) ||
        'Unable to sign in. Please try again.',
    };
  }

  // Fetch user role (and create missing profile row if the account pre-dated the trigger)
  const { data: profile, error: profileError } = (await supabase
    .from('users')
    .select('role')
    .eq('id', data.user.id)
    .maybeSingle()) as { data: { role: string } | null; error: unknown };

  if (!profile && !profileError) {
    await (supabase.from('users') as any).insert({
      id: data.user.id,
      email: (data.user.email ?? email).toLowerCase(),
      role: 'user',
      full_name: data.user.user_metadata?.full_name || null,
      avatar_url: data.user.user_metadata?.avatar_url || null,
    });
  }

  const isAdmin = profile?.role === 'admin';
  const safeRedirect =
    redirectTo &&
    redirectTo.startsWith('/') &&
    !redirectTo.startsWith('//') &&
    !redirectTo.startsWith('/login') &&
    !redirectTo.startsWith('/signup')
      ? redirectTo
      : null;

  let destination = isAdmin ? '/admin/dashboard' : '/dashboard';
  if (safeRedirect && (!safeRedirect.startsWith('/admin') || isAdmin)) {
    destination = safeRedirect;
  }

  revalidatePath('/', 'layout');

  return { success: true as const, redirectTo: destination };
}
