'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ExternalLink, Lock, Mail } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { buttonClasses } from '@/components/ui/Button';
import { CONTACT_INFO } from '@/lib/constants';
import { cn } from '@/lib/utils/cn';

interface WantAccessButtonProps {
  courseTitle: string;
  courseSlug: string;
  isSignedIn: boolean;
  userEmail?: string | null;
  redirectPath?: string;
  variant?: 'hero' | 'primary' | 'outline';
  className?: string;
  label?: string;
}

export function WantAccessButton({
  courseTitle,
  courseSlug,
  isSignedIn,
  userEmail,
  redirectPath,
  variant = 'primary',
  className,
  label = 'Want Access?',
}: WantAccessButtonProps) {
  const [open, setOpen] = useState(false);

  const loginTarget = redirectPath || `/education/${courseSlug}`;
  const loginHref = `/login?redirect=${encodeURIComponent(loginTarget)}`;
  const mailHref = `mailto:${CONTACT_INFO.email}?subject=${encodeURIComponent(
    `Course Access Request: ${courseTitle}`
  )}`;

  const buttonClass =
    variant === 'hero'
      ? buttonClasses({
          size: 'lg',
          className: cn(
            'min-h-[52px] justify-between bg-white text-navy-deep hover:bg-navy-text',
            className
          ),
        })
      : buttonClasses({
          variant,
          size: variant === 'outline' ? 'md' : 'lg',
          className,
        });

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={buttonClass}>
        <span className="inline-flex items-center gap-2">
          <Lock className="h-4 w-4 shrink-0" aria-hidden />
          {label}
        </span>
        {variant === 'hero' && <span aria-hidden="true">→</span>}
      </button>

      <Modal
        isOpen={open}
        onClose={() => setOpen(false)}
        title="Want Access?"
        size="md"
        footer={
          <button
            type="button"
            onClick={() => setOpen(false)}
            className={buttonClasses({ variant: 'ghost', size: 'sm' })}
          >
            Close
          </button>
        }
      >
        <div className="flex flex-col gap-5 text-[15px] leading-relaxed text-text-secondary">
          <div className="rounded-xl border border-amber/30 bg-amber-bg px-4 py-3.5 text-text-primary">
            <p className="font-semibold text-amber">Restricted Course Materials</p>
            <p className="mt-1 text-sm text-text-secondary">
              Access to <strong className="text-text-primary">{courseTitle}</strong> is limited to
              authorized users.
            </p>
          </div>

          <p>
            Please contact <strong className="text-text-primary">The Noders</strong> or wait for
            further announcements on{' '}
            <strong className="text-text-primary">The Noders&apos; official page</strong> if you
            wish to access the course materials.
          </p>

          <div className="flex flex-col gap-2.5">
            <a
              href={mailHref}
              className={buttonClasses({
                variant: 'primary',
                className: 'w-full justify-between',
              })}
            >
              <span className="inline-flex items-center gap-2">
                <Mail className="h-4 w-4" aria-hidden />
                Contact The Noders ({CONTACT_INFO.email})
              </span>
              <span aria-hidden="true">→</span>
            </a>

            <a
              href={CONTACT_INFO.facebook}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClasses({
                variant: 'outline',
                className: 'w-full justify-between',
              })}
            >
              <span className="inline-flex items-center gap-2">
                <ExternalLink className="h-4 w-4" aria-hidden />
                The Noders&apos; Official Page
              </span>
              <span aria-hidden="true">↗</span>
            </a>
          </div>

          <div className="rounded-xl border border-border-default bg-bg-elevated px-4 py-3.5 text-sm">
            {isSignedIn ? (
              <p className="text-text-tertiary">
                Signed in as{' '}
                <span className="font-mono font-medium text-text-primary">
                  {userEmail || 'your account'}
                </span>
                . If your access was granted to a different email address, sign in with that
                authorized email to unlock materials automatically.
              </p>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-text-tertiary">
                  Already authorized? Sign in with your email to unlock access.
                </span>
                <Link
                  href={loginHref}
                  onClick={() => setOpen(false)}
                  className={buttonClasses({ variant: 'secondary', size: 'sm' })}
                >
                  Sign in
                </Link>
              </div>
            )}
          </div>
        </div>
      </Modal>
    </>
  );
}
