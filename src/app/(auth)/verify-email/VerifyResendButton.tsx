'use client';

import { resendVerificationEmail } from '@/app/(auth)/signup/actions';
import { ResendActionButton } from '@/components/auth/ResendActionButton';

/**
 * Client wrapper passing the signup resend Server Action to ResendActionButton.
 */
export function VerifyResendButton({ email }: { email: string }) {
  return (
    <ResendActionButton
      idleLabel="Resend confirmation email"
      sentFallback="A new confirmation link has been sent."
      onResend={() => resendVerificationEmail(email)}
      className="mt-4"
    />
  );
}
