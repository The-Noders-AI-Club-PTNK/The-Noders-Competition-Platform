import { Fragment } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Metadata } from 'next';
import { Lock } from 'lucide-react';
import { PageBand } from '@/components/ui/PageBand';
import { buttonClasses } from '@/components/ui/Button';
import { Markdown } from '@/components/ui/Markdown';
import { getCourses, getCurrentCourseViewer, type Course } from '@/lib/data/courses';
import { WantAccessButton } from '@/components/education/WantAccessButton';
import { CONTACT_INFO } from '@/lib/constants';
import { cn } from '@/lib/utils/cn';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Education – The Noders Platform',
  description:
    'Short courses in data science and AI, taught by students for students at High School for the Gifted VNUHCM. Each session pairs one concept with hands-on practice.',
};

export default async function EducationPage() {
  const [courses, viewer] = await Promise.all([getCourses(), getCurrentCourseViewer()]);
  const activeCourses = courses.filter((c) => c.status !== 'ended');
  const pastCourses = courses.filter((c) => c.status === 'ended');
  const nextCourse =
    courses.find((c) => c.status === 'open') ?? courses.find((c) => c.status === 'upcoming') ?? null;

  return (
    <div>
      <PageBand
        eyebrow="Education"
        title="Short courses, by students, for students."
        description="Small-group courses for students starting out in data and AI. Each session pairs one concept with hands-on practice."
        aside={
          nextCourse ? (
            <aside
              aria-label="Current status"
              className="flex flex-col gap-2.5 rounded-[10px] border border-white/30 p-6 text-white"
            >
              <p className="flex items-center gap-2.5 text-sm text-navy-text">
                <span
                  className={cn(
                    'inline-block h-2 w-2 rounded-full',
                    nextCourse.status === 'open' ? 'bg-amber' : 'bg-[#9FB0CF]'
                  )}
                />
                {nextCourse.status === 'open' ? 'Enrolment open' : 'Coming up'}
              </p>
              <p className="text-[19px] font-bold leading-snug tracking-[-0.01em]">{nextCourse.title}</p>
              <div className="mt-1 flex flex-wrap gap-x-6 gap-y-2.5 text-[15px] font-semibold">
                <Link
                  href={`/education/${nextCourse.slug}`}
                  className="text-white underline underline-offset-[3px] transition-colors hover:text-navy-text"
                >
                  Details
                </Link>
              </div>
            </aside>
          ) : (
            <aside
              aria-label="Current status"
              className="flex flex-col gap-2.5 rounded-[10px] border border-white/30 p-6 text-white"
            >
              <p className="flex items-center gap-2.5 text-sm text-navy-text">
                <span className="inline-block h-2 w-2 rounded-full bg-[#9FB0CF]" />
                No course enrolling right now
              </p>
              <p className="text-[19px] font-bold leading-snug tracking-[-0.01em]">
                The next one is announced on Facebook first.
              </p>
              <div className="mt-1 flex flex-wrap gap-x-6 gap-y-2.5 text-[15px] font-semibold">
                <a
                  href={CONTACT_INFO.facebook}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-white underline underline-offset-[3px] transition-colors hover:text-navy-text"
                >
                  Get notified when enrolment opens
                </a>
              </div>
            </aside>
          )
        }
      />

      {courses.length === 0 ? (
        <section className="pt-20 sm:pt-[88px]">
          <div className="shell">
            <div className="rounded-xl bg-bg-surface px-6 py-8 text-text-tertiary">
              No courses have been published yet. Check back soon or follow our Facebook page for announcements.
            </div>
          </div>
        </section>
      ) : (
        <>
          {activeCourses.length > 0 && (
            <section className="pt-20 sm:pt-[88px]">
              <div className="shell">
                <h2 className="mb-8 text-[28px] font-bold leading-[1.15] tracking-[-0.025em] text-text-primary sm:text-[34px] lg:text-[40px]">
                  Courses
                </h2>
                {activeCourses.map((course) => (
                  <CourseListing
                    key={course.id}
                    course={course}
                    isSignedIn={Boolean(viewer.userId)}
                    userEmail={viewer.email}
                  />
                ))}
              </div>
            </section>
          )}

          {pastCourses.length > 0 && (
            <section className="pt-20 sm:pt-[88px]">
              <div className="shell">
                <h2 className="mb-8 text-[28px] font-bold leading-[1.15] tracking-[-0.025em] text-text-primary sm:text-[34px] lg:text-[40px]">
                  Past courses
                </h2>
                {pastCourses.map((course) => (
                  <CourseListing
                    key={course.id}
                    course={course}
                    isSignedIn={Boolean(viewer.userId)}
                    userEmail={viewer.email}
                  />
                ))}
              </div>
            </section>
          )}
        </>
      )}

      <section className="pb-20 pt-20 sm:pb-28 sm:pt-[104px]">
        <div className="shell">
          <div className="flex flex-wrap items-center justify-between gap-x-16 gap-y-6 rounded-xl bg-bg-surface p-7 sm:p-10 lg:p-12">
            <div className="min-w-0 flex-[1_1_520px]">
              <h2 className="mb-2 text-2xl font-bold leading-tight tracking-[-0.02em] text-text-primary sm:text-[32px]">
                Want to run a course with us?
              </h2>
              <p className="text-text-secondary">
                Schools, clubs and organisations can co-host a course, as PRISEE did.
              </p>
            </div>
            <a
              href={`mailto:${CONTACT_INFO.email}`}
              className={buttonClasses({ variant: 'primary', size: 'lg' })}
            >
              Get in touch
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}

function CourseListing({
  course,
  isSignedIn,
  userEmail,
}: {
  course: Course;
  isSignedIn: boolean;
  userEmail: string | null;
}) {
  const statusLabel = course.status === 'ended' ? 'Ended' : course.status === 'open' ? 'Open' : 'Upcoming';
  const isRestricted = course.access_mode === 'restricted';
  const isLocked = isRestricted && !course.has_access;
  const sessionHeading =
    course.status === 'ended'
      ? `What the ${course.sessions.length} ${course.sessions.length === 1 ? 'session' : 'sessions'} covered`
      : `What the ${course.sessions.length} ${course.sessions.length === 1 ? 'session' : 'sessions'} cover`;

  return (
    <div className="mb-16 last:mb-0">
      <article data-reveal className="rounded-xl bg-bg-surface p-6 sm:p-8 lg:p-10">
        <div className="flex flex-wrap items-center gap-x-14 gap-y-10">
          <div className="relative aspect-video min-w-0 flex-[1_1_440px] overflow-hidden rounded-lg bg-navy-deep">
            {course.cover_image ? (
              <Image
                src={course.cover_image}
                alt={course.cover_alt || course.title}
                fill
                sizes="(max-width: 1024px) 100vw, 560px"
                className="object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col justify-between p-6 text-white">
                <span className="font-mono text-xs uppercase tracking-wider text-navy-text">
                  {course.kind}
                  {course.partner ? ` × ${course.partner}` : ''}
                </span>
                <span className="text-2xl font-bold leading-tight tracking-[-0.02em]">{course.short_title}</span>
              </div>
            )}
          </div>

          <div className="flex min-w-0 flex-[1_1_440px] flex-col gap-[18px]">
            <div className="flex flex-wrap items-center gap-2.5">
              <p className="text-sm font-semibold text-blue">
                {[course.kind, course.partner ? `with ${course.partner}` : null, statusLabel]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {isRestricted && (
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold',
                    isLocked ? 'bg-amber-bg text-amber' : 'bg-teal-bg text-teal'
                  )}
                >
                  <Lock className="h-3 w-3" aria-hidden />
                  {isLocked ? 'Restricted access' : 'Authorized'}
                </span>
              )}
            </div>
            <h3 className="text-2xl font-bold leading-[1.12] tracking-[-0.025em] text-text-primary sm:text-[34px]">
              <Link href={`/education/${course.slug}`} className="hover:text-blue">
                {course.title}
              </Link>
            </h3>
            <Markdown variant="compact" className="text-text-secondary">
              {course.description}
            </Markdown>
            <dl className="grid grid-cols-3 gap-6 border-y border-[#2A2E37] py-[18px]">
              <div>
                <dt className="text-[13px] text-text-muted">For</dt>
                <dd className="font-semibold text-text-primary">{course.audience}</dd>
              </div>
              <div>
                <dt className="text-[13px] text-text-muted">Format</dt>
                <dd className="font-semibold text-text-primary">{course.format}</dd>
              </div>
              <div>
                <dt className="text-[13px] text-text-muted">When</dt>
                <dd className="font-semibold text-text-primary">{course.when_label}</dd>
              </div>
            </dl>
            <div className="flex flex-wrap items-center gap-x-7 gap-y-2.5 text-[15px] font-semibold">
              <Link href={`/education/${course.slug}`} className="font-semibold text-blue hover:text-text-primary">
                Course page →
              </Link>
              {!isLocked && course.slides_url && (
                <a
                  href={course.slides_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-text-primary transition-colors hover:text-blue"
                >
                  All slides ↗
                </a>
              )}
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
          </div>
        </div>
      </article>

      {course.sessions.length > 0 && (
        <>
          <h3 className="mb-1.5 mt-[72px] text-2xl font-bold tracking-[-0.015em] text-text-primary">
            {sessionHeading}
          </h3>
          <p className="mb-6 text-[15px] text-text-tertiary">
            {isLocked
              ? 'This course is restricted. Preview the syllabus below — slides, recordings, notes, and notebooks are locked for unauthorized users.'
              : 'Each session: concept first, then a hands-on notebook. Slides and recordings are on each session page.'}
          </p>
          <ol data-reveal-group className="border-b border-border-default">
            {course.sessions.map((s) => (
              <li key={s.id} className={cn('relative border-t border-border-default', isLocked && 'opacity-65')}>
                {isLocked ? (
                  <div
                    aria-disabled="true"
                    className="flex cursor-not-allowed select-none flex-wrap gap-x-10 gap-y-3 py-[26px]"
                  >
                    <span className="flex-[0_0_110px] pt-1 font-mono text-[13px] text-text-disabled">
                      Session {String(s.session_number).padStart(2, '0')}
                    </span>
                    <div className="min-w-0 flex-[1_1_380px]">
                      <div className="mb-1 flex items-center gap-2 text-[19px] font-bold tracking-[-0.01em] text-text-tertiary">
                        <span>{s.title}</span>
                        <Lock className="h-4 w-4 shrink-0 text-text-disabled" aria-hidden />
                      </div>
                      <Markdown variant="compact" noLinks className="text-[15px] text-text-muted">
                        {s.goal}
                      </Markdown>
                    </div>
                    {s.topics.length > 0 && (
                      <span className="min-w-0 flex-[1_1_300px] pt-[3px] text-sm text-text-disabled">
                        {s.topics.map((topic, ti) => (
                          <Fragment key={ti}>
                            {ti > 0 && ' · '}
                            <Markdown variant="inline" noLinks>
                              {topic}
                            </Markdown>
                          </Fragment>
                        ))}
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="group flex flex-wrap gap-x-10 gap-y-3 py-[26px]">
                    <span className="flex-[0_0_110px] pt-1 font-mono text-[13px] text-blue">
                      Session {String(s.session_number).padStart(2, '0')}
                    </span>
                    <div className="min-w-0 flex-[1_1_380px]">
                      <div className="mb-1 text-[19px] font-bold tracking-[-0.01em] text-text-primary transition-colors group-hover:text-blue">
                        <Link
                          href={`/education/${course.slug}/session/${s.session_number}`}
                          className="after:absolute after:inset-0 after:content-['']"
                        >
                          {s.title}
                        </Link>
                      </div>
                      <Markdown
                        variant="compact"
                        className="text-[15px] text-text-tertiary"
                        linkClassName="relative z-10 text-blue underline underline-offset-2 hover:text-blue-soft"
                      >
                        {s.goal}
                      </Markdown>
                    </div>
                    {s.topics.length > 0 && (
                      <span className="min-w-0 flex-[1_1_300px] pt-[3px] text-sm text-text-muted">
                        {s.topics.map((topic, ti) => (
                          <Fragment key={ti}>
                            {ti > 0 && ' · '}
                            <Markdown
                              variant="inline"
                              linkClassName="relative z-10 text-blue underline underline-offset-2 hover:text-blue-soft"
                            >
                              {topic}
                            </Markdown>
                          </Fragment>
                        ))}
                      </span>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
