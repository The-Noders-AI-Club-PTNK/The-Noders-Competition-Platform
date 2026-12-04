'use server';

import { createClient } from '@/lib/supabase/server';
import { SITE_URL } from '@/lib/constants';
import { mapAuthEmailError } from '@/lib/email/errors';

const SIGNUP_ERROR_MESSAGES: Record<string, string> = {
  'User already registered': 'An account with this email already exists',
  'Password should be at least 8 characters': 'Password must be at least 6 characters long',
  'Password should be at least 6 characters': 'Password must be at least 6 characters long',
};

export async function signUp(formData: FormData) {
  const email = formData.get('email') as string;
  const password = formData.get('password') as string;
  const fullName = formData.get('fullName') as string;

  if (!email || !password || !fullName) {
    return { error: 'All fields are required' };
  }

  const supabase = await createClient();

  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${SITE_URL}/auth/callback`,
      data: {
        full_name: fullName,
      },
    },
  });

  if (error) {
    return { error: mapAuthEmailError(error, SIGNUP_ERROR_MESSAGES) };
  }

  return {
    success: true,
    message: 'Check your email to verify your account',
    email,
  };
}

/**
 * Resends the signup confirmation email for a pending account.
 */
export async function resendVerificationEmail(email: string) {
  const normalized = email.trim();
  if (!normalized) {
    return { error: 'Email address is missing. Please sign up again.' };
  }

  const supabase = await createClient();

  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: normalized,
    options: {
      emailRedirectTo: `${SITE_URL}/auth/callback`,
    },
  });

  if (error) {
    return { error: mapAuthEmailError(error) };
  }

  return {
    success: true,
    message: 'A new confirmation link has been sent.',
  };
}
