'use server';

import { createAdminClient, createClient } from '@/lib/supabase/server';
import { SITE_URL } from '@/lib/constants';
import {
  DUPLICATE_EMAIL_ERROR,
  isDuplicateEmailError,
  mapAuthEmailError,
} from '@/lib/email/errors';
import { isValidEmail, validatePassword } from '@/lib/utils/validation';

const SIGNUP_ERROR_MESSAGES: Record<string, string> = {
  'User already registered': DUPLICATE_EMAIL_ERROR,
  'Password should be at least 8 characters': 'Password must be at least 6 characters long',
  'Password should be at least 6 characters': 'Password must be at least 6 characters long',
};

async function emailExistsInUsersTable(normalizedEmail: string): Promise<boolean> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return false;
  }

  try {
    const adminClient = createAdminClient();
    const escaped = normalizedEmail.replace(/[\\%_]/g, '\\$&');
    const { data, error } = await adminClient
      .from('users')
      .select('id')
      .ilike('email', escaped)
      .limit(1)
      .maybeSingle();

    return !error && Boolean(data);
  } catch {
    return false;
  }
}

export async function signUp(formData: FormData) {
  const rawEmail = String(formData.get('email') ?? '');
  const email = rawEmail.trim().toLowerCase();
  const password = String(formData.get('password') ?? '');
  const fullName = String(formData.get('fullName') ?? '').trim();

  if (!email || !password || !fullName) {
    return { error: 'All fields are required' };
  }

  if (!isValidEmail(email)) {
    return { error: 'Please use a valid email address.' };
  }

  const passwordCheck = validatePassword(password);
  if (!passwordCheck.valid) {
    return { error: passwordCheck.errors.join('. ') };
  }

  // Catch already-registered emails (including unconfirmed accounts that
  // GoTrue would otherwise silently resend without updating the password).
  if (await emailExistsInUsersTable(email)) {
    return { error: DUPLICATE_EMAIL_ERROR };
  }

  const supabase = await createClient();

  const { data, error } = await supabase.auth.signUp({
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
    if (isDuplicateEmailError(error)) {
      return { error: DUPLICATE_EMAIL_ERROR };
    }

    // Concurrent signups or trigger unique violations surface as a generic
    // GoTrue 500 ("Database error saving new user"); verify conflict without
    // exposing internal database details.
    if (error.message.toLowerCase().includes('database error saving new user')) {
      if (await emailExistsInUsersTable(email)) {
        return { error: DUPLICATE_EMAIL_ERROR };
      }
      return { error: 'Unable to create your account right now. Please try again.' };
    }

    return { error: mapAuthEmailError(error, SIGNUP_ERROR_MESSAGES) };
  }

  // When email confirmation is enabled, Supabase Auth returns error: null
  // with an empty identities array for existing confirmed accounts to avoid
  // silent false-success redirects.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return { error: DUPLICATE_EMAIL_ERROR };
  }

  if (!data.user) {
    return { error: 'Unable to create your account right now. Please try again.' };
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
