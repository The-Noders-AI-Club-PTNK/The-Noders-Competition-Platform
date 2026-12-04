import type { AuthError } from '@supabase/supabase-js';

export const DUPLICATE_EMAIL_ERROR =
  'This email address is already registered. Please sign in or use another email.';

/**
 * Returns true when Supabase Auth rejects an email request due to rate limiting.
 */
export function isEmailRateLimitError(
  error: Pick<AuthError, 'code' | 'status' | 'message'>
): boolean {
  const msg = error.message.toLowerCase();
  return (
    error.status === 429 ||
    error.code === 'over_email_send_rate_limit' ||
    error.code === 'over_request_rate_limit' ||
    msg.includes('rate limit') ||
    msg.includes('you can only request this after')
  );
}

/**
 * Returns true when Supabase Auth reports that an account already exists for the email.
 */
export function isDuplicateEmailError(
  error: Pick<AuthError, 'code' | 'status' | 'message'>
): boolean {
  const msg = error.message.toLowerCase();
  return (
    error.code === 'user_already_exists' ||
    error.code === 'email_exists' ||
    /already\s+(been\s+)?(registered|exists)/.test(msg) ||
    msg.includes('duplicate key')
  );
}

/**
 * Maps Supabase Auth email/signup errors into safe, user-facing messages.
 */
export function mapAuthEmailError(
  error: Pick<AuthError, 'code' | 'status' | 'message'>,
  overrides: Record<string, string> = {}
): string {
  if (isDuplicateEmailError(error)) {
    return DUPLICATE_EMAIL_ERROR;
  }

  if (isEmailRateLimitError(error)) {
    return 'Too many email requests were sent recently. Please wait a minute and try again.';
  }

  if (error.code === 'email_address_not_authorized' || error.code === 'email_address_invalid') {
    return 'Please use a valid email address.';
  }

  if (overrides[error.message]) {
    return overrides[error.message];
  }

  const msg = error.message.toLowerCase();
  if (
    (typeof error.status === 'number' && error.status >= 500) ||
    msg.includes('database error') ||
    msg.includes('violates') ||
    msg.includes('sqlstate')
  ) {
    return 'Unable to process your request right now. Please try again.';
  }

  return error.message;
}
