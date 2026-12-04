import type { AuthError } from '@supabase/supabase-js';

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
 * Maps Supabase Auth email/signup errors into user-facing messages.
 */
export function mapAuthEmailError(
  error: Pick<AuthError, 'code' | 'status' | 'message'>,
  overrides: Record<string, string> = {}
): string {
  if (isEmailRateLimitError(error)) {
    return 'Too many email requests were sent recently. Please wait a minute and try again.';
  }

  if (error.code === 'email_address_not_authorized' || error.code === 'email_address_invalid') {
    return 'Please use a valid email address.';
  }

  return overrides[error.message] || error.message;
}
