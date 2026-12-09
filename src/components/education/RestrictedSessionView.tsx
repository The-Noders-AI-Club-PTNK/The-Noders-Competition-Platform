import Link from 'next/link';
import { ArrowLeft, Lock } from 'lucide-react';
import { buttonClasses } from '@/components/ui/Button';
import { WantAccessButton } from './WantAccessButton';

interface RestrictedSessionViewProps {
  courseSlug: string;
  courseTitle: string;
  courseShortTitle: string;
  sessionNumber: number;
  sessionTitle: string;
  sessionDate: string;
  sessionCount: number;
  isSignedIn: boolean;
  userEmail: string | null;
}

/**
 * Rendered on /education/[slug]/session/[id] when a course is restricted and the
 * current viewer lacks authorization. Receives zero material URLs.
 */
export function RestrictedSessionView({
  courseSlug,
  courseTitle,
  courseShortTitle,
  sessionNumber,
  sessionTitle,
  sessionDate,
  sessionCount,
  isSignedIn,
  userEmail,
}: RestrictedSessionViewProps) {
  const redirectPath = `/education/${courseSlug}/session/${sessionNumber}`;
  const loginHref = `/login?redirect=${encodeURIComponent(redirectPath)}`;

  return (
    <div>
      <section className="band">
        <div className="shell flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 py-[18px]">
          <nav aria-label="Breadcrumb" className="text-[15px] text-navy-text">
            <Link href="/education" className="hover:text-white">
              Education
            </Link>
            <span aria-hidden="true" className="mx-2 opacity-60">
              /
            </span>
            <Link
              href={`/education/${courseSlug}`}
              className="font-semibold text-white hover:text-navy-text"
            >
              {courseShortTitle}
            </Link>
          </nav>
          <div className="flex items-center gap-2 text-sm text-navy-text">
            <Lock className="h-3.5 w-3.5" aria-hidden />
            <span>
              Session {String(sessionNumber).padStart(2, '0')} of {sessionCount} · Restricted
            </span>
          </div>
        </div>
      </section>

      <div className="shell pb-24 pt-12 sm:pb-28 sm:pt-16">
        <div className="mx-auto max-w-2xl rounded-2xl border border-border-default bg-bg-surface p-7 sm:p-10">
          <div className="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-amber-bg text-amber">
            <Lock className="h-6 w-6" aria-hidden />
          </div>

          <p className="mb-1.5 font-mono text-sm text-text-muted">
            Session {String(sessionNumber).padStart(2, '0')} · {sessionDate}
          </p>
          <h1 className="mb-3 text-2xl font-bold leading-tight tracking-[-0.02em] text-text-primary sm:text-3xl">
            {sessionTitle}
          </h1>
          <p className="mb-6 text-base leading-relaxed text-text-secondary">
            This session and all of its learning materials (recordings, slides, notes, and
            notebooks) are restricted to authorized users for{' '}
            <strong className="text-text-primary">{courseTitle}</strong>.
          </p>

          {isSignedIn && userEmail && (
            <p className="mb-6 rounded-xl border border-border-default bg-bg-elevated px-4 py-3 text-sm text-text-tertiary">
              You are signed in as{' '}
              <span className="font-mono font-medium text-text-primary">{userEmail}</span>, which
              is not currently on this course&apos;s authorized list.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <WantAccessButton
              courseTitle={courseTitle}
              courseSlug={courseSlug}
              isSignedIn={isSignedIn}
              userEmail={userEmail}
              redirectPath={redirectPath}
              variant="primary"
            />
            {!isSignedIn && (
              <Link
                href={loginHref}
                className={buttonClasses({ variant: 'secondary', size: 'lg' })}
              >
                Sign in with authorized email
              </Link>
            )}
            <Link
              href={`/education/${courseSlug}`}
              className={buttonClasses({ variant: 'outline', size: 'lg' })}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden />
              Back to course overview
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
