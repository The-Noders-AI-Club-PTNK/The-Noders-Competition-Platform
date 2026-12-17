import { Fragment } from 'react';
import Link from 'next/link';
import { Lock } from 'lucide-react';
import type { Course, CourseSession } from '@/lib/data/courses';
import type { PracticeSummary } from '@/lib/data/practice';
import { CONTACT_INFO } from '@/lib/constants';
import { buttonClasses } from '@/components/ui/Button';
import { Markdown } from '@/components/ui/Markdown';
import { cn } from '@/lib/utils/cn';
import { HomeworkList } from './HomeworkList';
import { WantAccessButton } from './WantAccessButton';

const MATERIALS: { key: keyof CourseSession['materials']; label: string; icon: string }[] = [
  { key: 'slides', label: 'Slides', icon: '▭' },
  { key: 'video', label: 'Recording', icon: '▶' },
  { key: 'notes', label: 'Notes', icon: '¶' },
  { key: 'notebook', label: 'Notebook', icon: '{}' },
];

interface CourseDetailProps {
  course: Course;
  homework?: PracticeSummary[];
  isSignedIn?: boolean;
  userEmail?: string | null;
}

/**
 * Course hub matching The-Noders-PTNK's CourseDetail layout: navy hero band with
 * course structure strip, session-by-session materials list, sticky study aside,
 * and bottom CTA panel. Enforces locked/greyed-out TOC and "Want Access?" flow
 * when the course is restricted and the viewer is unauthorized.
 */
export function CourseDetail({
  course,
  homework = [],
  isSignedIn = false,
  userEmail = null,
}: CourseDetailProps) {
  const sessions = course.sessions;
  const firstSession = sessions[0];
  // Homework for the whole course, or for a session that no longer exists
  const courseHomework = homework.filter((h) => !sessions.some((s) => s.session_number === h.sessionNumber));
  const isRestricted = course.access_mode === 'restricted';
  const isLocked = isRestricted && !course.has_access;

  const recordings = sessions.filter((s) => s.available_materials.video).length;
  const slidesCount = sessions.filter((s) => s.available_materials.slides).length;
  const notebooks = sessions.filter((s) => s.available_materials.notebook).length;

  const statusLine =
    course.status === 'ended'
      ? `Completed ${course.when_label}`
      : course.status === 'open'
        ? 'Enrolling now'
        : 'Coming up';

  return (
    <div>
      <section className="band">
        <div className="shell pb-14 pt-11">
          <nav aria-label="Breadcrumb" className="mb-8 text-sm text-navy-text">
            <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <li className="flex items-center gap-2">
                <Link href="/education" className="band-link">
                  Education
                </Link>
              </li>
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="opacity-60">
                  /
                </span>
                <span aria-current="page">{course.short_title}</span>
              </li>
            </ol>
          </nav>

          <div className="flex flex-wrap items-end gap-x-[72px] gap-y-10">
            <div className="min-w-0 flex-[1_1_520px]">
              <div className="mb-3.5 flex flex-wrap items-center gap-2.5 text-[15px] text-navy-text">
                <span>
                  {course.kind} · The Noders{course.partner ? ` × ${course.partner}` : ''} · {statusLine}
                </span>
                {isRestricted && (
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-white/25 bg-white/10 px-2.5 py-0.5 text-xs font-semibold text-white">
                    <Lock className="h-3.5 w-3.5" aria-hidden />
                    {isLocked ? 'Restricted access' : 'Authorized access'}
                  </span>
                )}
              </div>
              <h1 className="mb-[18px] text-[32px] font-bold leading-[1.06] tracking-[-0.03em] sm:text-[40px] lg:text-[50px]">
                {course.title}
              </h1>
              {sessions.length > 0 ? (
                <p className="max-w-[580px] text-lg text-navy-text">
                  {`${sessions.length} ${sessions.length === 1 ? 'session' : 'sessions'} for ${course.audience.toLowerCase()} students with no background.`}
                  {isLocked
                    ? ' Course materials are restricted to authorized participants.'
                    : course.status === 'ended' &&
                      (isRestricted
                        ? ' Your account has full access to every slide deck, recording, note, and notebook below.'
                        : ' The course has ended — every slide deck, recording, note and notebook is open below, free.')}
                </p>
              ) : (
                <div className="flex max-w-[580px] flex-col gap-3 text-lg text-navy-text">
                  {course.description && (
                    <Markdown variant="compact" tone="navy" className="text-lg text-navy-text">
                      {course.description}
                    </Markdown>
                  )}
                  {isLocked && <p>Course materials are restricted to authorized participants.</p>}
                </div>
              )}
            </div>

            <div className="flex min-w-0 flex-[0_1_380px] flex-col gap-3">
              {isLocked ? (
                <>
                  <WantAccessButton
                    variant="hero"
                    courseTitle={course.title}
                    courseSlug={course.slug}
                    isSignedIn={isSignedIn}
                    userEmail={userEmail}
                  />
                  {!isSignedIn && (
                    <Link
                      href={`/login?redirect=${encodeURIComponent(`/education/${course.slug}`)}`}
                      className="text-sm font-semibold text-white underline underline-offset-4 hover:text-navy-text"
                    >
                      Already authorized? Sign in →
                    </Link>
                  )}
                </>
              ) : firstSession ? (
                <Link
                  href={`/education/${course.slug}/session/${firstSession.session_number}`}
                  className={buttonClasses({
                    size: 'lg',
                    className: 'min-h-[52px] justify-between bg-white text-navy-deep hover:bg-navy-text',
                  })}
                >
                  Start with session {firstSession.session_number} <span aria-hidden="true">→</span>
                </Link>
              ) : (
                <a
                  href={CONTACT_INFO.facebook}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClasses({
                    size: 'lg',
                    className: 'min-h-[52px] justify-between bg-white text-navy-deep hover:bg-navy-text',
                  })}
                >
                  Follow updates on Facebook <span aria-hidden="true">↗</span>
                </a>
              )}
              <p className="text-sm text-navy-text">
                {recordings} recorded {recordings === 1 ? 'session' : 'sessions'} · {slidesCount} slide{' '}
                {slidesCount === 1 ? 'deck' : 'decks'} · {notebooks} Colab{' '}
                {notebooks === 1 ? 'notebook' : 'notebooks'}
              </p>
            </div>
          </div>

          {sessions.length > 0 && (
            <ol
              aria-label="Course structure"
              className="mt-12 grid grid-cols-1 gap-x-6 gap-y-4 border-t border-white/[0.22] pt-[22px] sm:grid-cols-2 lg:grid-cols-4"
            >
              {sessions.map((s) => (
                <li key={s.id} className={cn('flex flex-col gap-1', isLocked && 'opacity-80')}>
                  <span className="flex items-center gap-1.5 font-mono text-[13px] text-navy-text">
                    {isLocked && <Lock className="h-3 w-3 shrink-0" aria-hidden />}
                    {String(s.session_number).padStart(2, '0')} · {s.session_date}
                  </span>
                  <span className="text-xl font-bold leading-tight">{s.pillar}</span>
                  <span className="text-sm text-navy-text">{s.tools}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>

      <section className="pt-[72px]">
        <div className="shell flex flex-wrap items-start gap-x-16 gap-y-12">
          <div className="min-w-0 flex-[1_1_680px]">
            {sessions.length > 0 && course.description.trim() && (
              <div className="mb-10 rounded-xl bg-bg-surface p-6 sm:p-7">
                <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-[0.06em] text-text-muted">
                  About this course
                </h2>
                <Markdown variant="compact" className="text-text-secondary">
                  {course.description}
                </Markdown>
              </div>
            )}
            <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="h-section mb-2">Sessions &amp; materials</h2>
                <p className="text-text-tertiary">
                  {isLocked
                    ? 'You can review the syllabus table of contents below. Materials are locked for unauthorized users.'
                    : 'Open any material straight from here, or open a session for everything side by side.'}
                </p>
              </div>
              {isLocked && (
                <WantAccessButton
                  variant="outline"
                  courseTitle={course.title}
                  courseSlug={course.slug}
                  isSignedIn={isSignedIn}
                  userEmail={userEmail}
                />
              )}
            </div>

            {isLocked && (
              <div className="mb-7 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border-default bg-bg-surface px-5 py-4">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-bg-elevated text-text-muted">
                    <Lock className="h-4 w-4" aria-hidden />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-text-primary">
                      Restricted course materials
                    </p>
                    <p className="mt-0.5 text-sm text-text-tertiary">
                      {isSignedIn && userEmail
                        ? `Signed in as ${userEmail}. Only authorized accounts can open slides, recordings, notes, and notebooks.`
                        : 'Sign in with an authorized email address or click Want Access? for more details.'}
                    </p>
                  </div>
                </div>
                {!isSignedIn && (
                  <Link
                    href={`/login?redirect=${encodeURIComponent(`/education/${course.slug}`)}`}
                    className={buttonClasses({ variant: 'secondary', size: 'sm' })}
                  >
                    Sign in
                  </Link>
                )}
              </div>
            )}

            {sessions.length === 0 ? (
              <p className="rounded-xl bg-bg-surface px-6 py-6 text-text-tertiary">
                Sessions and learning materials for this course haven&apos;t been published yet.
              </p>
            ) : (
              <ol className="border-b border-border-default">
                {sessions.map((s) => (
                  <li
                    key={s.id}
                    className={cn(
                      'grid grid-cols-[48px_1fr] gap-x-5 border-t border-border-default py-7 sm:grid-cols-[64px_1fr]',
                      isLocked && 'opacity-65'
                    )}
                  >
                    <span
                      className={cn(
                        'font-mono text-[28px] font-medium leading-none sm:text-[32px]',
                        isLocked ? 'text-text-disabled' : 'text-blue'
                      )}
                    >
                      {String(s.session_number).padStart(2, '0')}
                    </span>
                    <div className="min-w-0">
                      <div className="mb-0.5 flex flex-wrap items-center gap-2 text-sm text-text-muted">
                        <span>
                          {s.session_date} · {s.pillar}
                        </span>
                        {isLocked && (
                          <span className="inline-flex items-center gap-1 rounded bg-bg-surface px-2 py-0.5 text-xs font-medium text-text-muted">
                            <Lock className="h-3 w-3" aria-hidden />
                            Locked
                          </span>
                        )}
                      </div>
                      <h3 className="mb-1.5 text-[21px] font-bold leading-snug tracking-[-0.01em]">
                        {isLocked ? (
                          <span
                            aria-disabled="true"
                            className="inline-flex cursor-not-allowed select-none items-center gap-2 text-text-tertiary"
                          >
                            <span>{s.title}</span>
                            <Lock className="h-4 w-4 shrink-0 text-text-disabled" aria-hidden />
                          </span>
                        ) : (
                          <Link
                            href={`/education/${course.slug}/session/${s.session_number}`}
                            className="text-text-primary transition-colors hover:text-blue"
                          >
                            {s.title}
                          </Link>
                        )}
                      </h3>
                      <Markdown
                        variant="compact"
                        noLinks={isLocked}
                        className={cn('mb-2', isLocked ? 'text-text-muted' : 'text-text-secondary')}
                      >
                        {s.goal}
                      </Markdown>
                      {s.topics.length > 0 && (
                        <p className="mb-[18px] text-sm text-text-muted">
                          {s.topics.map((topic, ti) => (
                            <Fragment key={ti}>
                              {ti > 0 && ' · '}
                              <Markdown variant="inline" noLinks={isLocked}>
                                {topic}
                              </Markdown>
                            </Fragment>
                          ))}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        {MATERIALS.map((m) => {
                          if (isLocked) {
                            const hasMaterial = s.available_materials[m.key];
                            return hasMaterial ? (
                              <span
                                key={m.key}
                                aria-disabled="true"
                                className="inline-flex min-h-[40px] cursor-not-allowed select-none items-center gap-2 rounded-md border border-dashed border-[#2A2E37] bg-bg-surface/60 px-3.5 text-sm font-medium text-text-disabled"
                              >
                                <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden />
                                {m.label}
                              </span>
                            ) : (
                              <span
                                key={m.key}
                                className="inline-flex min-h-[40px] items-center rounded-md border border-dashed border-[#2A2E37] px-3.5 text-sm text-text-disabled"
                              >
                                {m.label} — none
                              </span>
                            );
                          }

                          const url = s.materials[m.key];
                          return url ? (
                            <a
                              key={m.key}
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[40px] items-center gap-2 rounded-md border border-border-subtle px-3.5 text-sm font-medium text-text-secondary transition-colors hover:border-blue hover:text-white"
                            >
                              <span aria-hidden="true" className="font-mono text-xs text-blue">
                                {m.icon}
                              </span>
                              {m.label}
                            </a>
                          ) : (
                            <span
                              key={m.key}
                              className="inline-flex min-h-[40px] items-center rounded-md border border-dashed border-[#2A2E37] px-3.5 text-sm text-text-disabled"
                            >
                              {m.label} — none
                            </span>
                          );
                        })}
                      </div>
                      {homework.some((h) => h.sessionNumber === s.session_number) && (
                        <div className="mt-4">
                          <HomeworkList items={homework.filter((h) => h.sessionNumber === s.session_number)} />
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
            {courseHomework.length > 0 && (
              <div className="mt-12">
                <h2 className="h-section mb-5">Course homework</h2>
                <HomeworkList items={courseHomework} />
              </div>
            )}
          </div>

          <aside className="flex min-w-0 flex-[0_1_340px] flex-col gap-5 lg:sticky lg:top-[100px]">
            <div className="rounded-xl bg-bg-surface p-6">
              <h2 className="mb-3.5 text-[17px] font-bold text-text-primary">How to study it on your own</h2>
              <ol className="flex list-decimal flex-col gap-2.5 pl-5 text-[15px] text-text-secondary">
                <li>Watch the recording with the slides open beside it.</li>
                <li>Read the notes for anything you missed.</li>
                <li>Do the Colab notebook before moving on — later sessions build on it.</li>
              </ol>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 rounded-xl bg-bg-surface p-6 text-[15px]">
              <dt className="text-text-muted">For</dt>
              <dd className="text-right text-text-primary">{course.audience}</dd>
              <dt className="text-text-muted">Background</dt>
              <dd className="text-right text-text-primary">None required</dd>
              <dt className="text-text-muted">Ran</dt>
              <dd className="text-right text-text-primary">{course.ran_label}</dd>
              <dt className="text-text-muted">Organisers</dt>
              <dd className="text-right text-text-primary">
                The Noders{course.partner ? ` × ${course.partner}` : ''}
              </dd>
              <dt className="text-text-muted">Materials</dt>
              <dd
                className={cn(
                  'text-right',
                  isLocked
                    ? 'font-medium text-amber'
                    : isRestricted
                      ? 'font-medium text-teal'
                      : 'text-text-primary'
                )}
              >
                {isLocked ? 'Restricted' : isRestricted ? 'Authorized access' : 'Free & open'}
              </dd>
            </dl>
            {course.announcement_url && (
              <a
                href={course.announcement_url}
                target="_blank"
                rel="noopener noreferrer"
                className="group block rounded-xl bg-bg-surface px-6 py-5"
              >
                <span className="block text-[13px] text-text-muted">Announcement</span>
                <span className="block font-semibold leading-snug text-text-primary transition-colors group-hover:text-blue">
                  {course.announcement_title ||
                    `${course.partner ? `${course.partner} × ` : ''}The Noders: ${course.short_title} ↗`}
                </span>
              </a>
            )}
          </aside>
        </div>
      </section>

      <section className="pb-20 pt-[104px] sm:pb-28">
        <div className="shell">
          <div className="flex flex-wrap items-center justify-between gap-x-16 gap-y-6 rounded-xl bg-bg-surface p-7 sm:p-10 lg:p-12">
            <div className="min-w-0 flex-[1_1_520px]">
              <h2 className="mb-2 text-2xl font-bold leading-tight tracking-[-0.02em] text-text-primary sm:text-[32px]">
                {isLocked ? 'Need access to this course?' : 'Want the next one live?'}
              </h2>
              <p className="text-text-secondary">
                {isLocked
                  ? 'Contact The Noders or follow announcements on our official Facebook page to request course access.'
                  : 'New courses are announced on Facebook first. Finished this one? Our contests are the natural next step.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              {isLocked ? (
                <WantAccessButton
                  variant="primary"
                  courseTitle={course.title}
                  courseSlug={course.slug}
                  isSignedIn={isSignedIn}
                  userEmail={userEmail}
                />
              ) : (
                <a
                  href={CONTACT_INFO.facebook}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClasses({ variant: 'primary', size: 'lg' })}
                >
                  Get notified
                </a>
              )}
              <Link href="/competitions" className={buttonClasses({ variant: 'outline', size: 'lg' })}>
                See the contests
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
