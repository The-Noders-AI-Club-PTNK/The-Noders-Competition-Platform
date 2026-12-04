import fs from 'fs';
import path from 'path';
import { SITE_URL } from '@/lib/constants';

/**
 * Email template configuration for Supabase
 *
 * The HTML files in src/lib/email/templates/ use Supabase's
 * {{ .TokenHash }} + {{ .RedirectTo }} Go template variables (handled by
 * /auth/callback -> /auth/confirm via supabase.auth.verifyOtp) so initial,
 * resent, and cross-browser verification & recovery links work reliably.
 * Paste them directly into:
 * Supabase Dashboard > Authentication > Email Templates
 */

export const EMAIL_TEMPLATES = {
  VERIFY_EMAIL: 'verify-email.html',
  RESET_PASSWORD: 'reset-password.html',
} as const;

/**
 * Read email template file
 */
export function getEmailTemplate(templateName: keyof typeof EMAIL_TEMPLATES): string {
  const templatePath = path.join(process.cwd(), 'src', 'lib', 'email', 'templates', EMAIL_TEMPLATES[templateName]);

  try {
    return fs.readFileSync(templatePath, 'utf-8');
  } catch (error) {
    console.error(`Failed to read email template: ${templateName}`, error);
    throw new Error(`Email template not found: ${templateName}`);
  }
}

/**
 * Replace placeholders in email template
 */
export function replaceEmailPlaceholders(
  template: string,
  replacements: Record<string, string>
): string {
  let result = template;

  for (const [key, value] of Object.entries(replacements)) {
    const placeholder = `{{${key}}}`;
    result = result.replace(new RegExp(placeholder, 'g'), value);
  }

  return result;
}

/**
 * Configuration guide for Supabase Email Templates & Custom SMTP (Gmail)
 */
export const SUPABASE_EMAIL_SETUP_GUIDE = `
# Supabase Email & Gmail SMTP Setup Guide

## 1. Verify Email Template (Confirm signup)

1. Go to: Supabase Dashboard > Authentication > Email Templates > Confirm signup
2. Paste the HTML from: src/lib/email/templates/verify-email.html
   (Uses {{ .TokenHash }} + {{ .RedirectTo }} with type=signup)

## 2. Reset Password Template

1. Go to: Supabase Dashboard > Authentication > Email Templates > Reset Password
2. Paste the HTML from: src/lib/email/templates/reset-password.html
   (Uses {{ .TokenHash }} + {{ .RedirectTo }} with type=recovery&next=/auth/reset-password)

## 3. Email Redirect Configuration

Set the redirect URLs in Supabase:
1. Go to: Authentication > URL Configuration
2. Set Site URL: ${SITE_URL}
3. Add Redirect URLs:
   - ${SITE_URL}/auth/callback
   - ${SITE_URL}/auth/confirm
   - ${SITE_URL}/auth/reset-password
   - http://localhost:3000/auth/callback
   - http://localhost:3000/auth/confirm
   - http://localhost:3000/auth/reset-password

## 4. Custom SMTP Setup (Google Gmail SMTP)

To bypass Supabase's 2 emails/hour Free-plan limit:
1. Enable 2-Step Verification on your Gmail sender account and create a 16-character App Password.
2. Go to: Supabase Dashboard > Authentication > SMTP Settings (or Project Settings > Authentication)
3. Enable Custom SMTP:
   - Sender email: must match the authenticated Gmail address (e.g. thenodersptnk@gmail.com)
   - Sender name: The Noders Competition Platform
   - Host: smtp.gmail.com
   - Port: 465 (SSL/TLS) or 587 (STARTTLS)
   - Username: your Gmail address
   - Password: your Google App Password
4. Adjust Authentication > Rate Limits (e.g. 30-60 emails/hour) while staying within Gmail's 500/day limit.

## Available Supabase Variables

- {{ .ConfirmationURL }} - The confirmation/verification URL
- {{ .Token }} - The email confirmation token
- {{ .TokenHash }} - Hashed token
- {{ .SiteURL }} - Your site URL
- {{ .Email }} - User's email address
`;

/**
 * Helper to generate verification page URL
 */
export function getVerificationPageUrl(email: string): string {
  return `${SITE_URL}/verify-email?email=${encodeURIComponent(email)}`;
}

/**
 * Helper to get auth callback URL
 */
export function getAuthCallbackUrl(): string {
  return `${SITE_URL}/auth/callback`;
}
