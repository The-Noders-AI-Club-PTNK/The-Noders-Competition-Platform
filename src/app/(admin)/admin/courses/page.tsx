import Link from 'next/link';
import { Globe, Lock } from 'lucide-react';
import { PageBand, BandFacts } from '@/components/ui/PageBand';
import { buttonClasses } from '@/components/ui/Button';
import { getAdminCourses } from '@/lib/data/courses';
import DeleteCourseButton from './DeleteCourseButton';
import { cn } from '@/lib/utils/cn';

export const metadata = { title: 'Courses – Admin' };

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const STATUS_STYLE = {
  open: { label: 'Open', text: 'text-teal', dot: 'bg-teal' },
  upcoming: { label: 'Upcoming', text: 'text-violet', dot: 'bg-violet' },
  ended: { label: 'Ended', text: 'text-text-muted', dot: 'bg-text-muted' },
} as const;

export default async function AdminCoursesPage() {
  const courses = await getAdminCourses();
  const restrictedCount = courses.filter((c) => c.access_mode === 'restricted').length;
  const totalSessions = courses.reduce((sum, c) => sum + c.sessions.length, 0);
  const totalMaterials = courses.reduce(
    (sum, c) =>
      sum +
      c.sessions.reduce(
        (sSum, s) => sSum + Object.values(s.materials).filter(Boolean).length,
        0
      ),
    0
  );

  return (
    <>
      <PageBand
        eyebrow="Admin"
        title="Courses"
        description="Create courses, manage access restrictions and authorized users, and attach slides, recordings, notes and Colab notebooks."
        aside={
          <Link
            href="/admin/courses/create"
            className={buttonClasses({ variant: 'primary', size: 'lg', className: 'w-full lg:w-auto' })}
          >
            New course
          </Link>
        }
      >
        <BandFacts
          facts={[
            { value: courses.length, label: 'Courses' },
            { value: restrictedCount, label: 'Restricted', color: 'text-amber' },
            { value: totalSessions, label: 'Sessions', color: 'text-teal' },
            { value: totalMaterials, label: 'Learning materials' },
          ]}
        />
      </PageBand>

      <div className="shell pb-24 pt-12 sm:pt-14">
        {courses.length === 0 ? (
          <p className="rounded-2xl bg-bg-elevated px-6 py-5 text-text-tertiary">
            No courses yet.{' '}
            <Link href="/admin/courses/create" className="link">
              Create the first one
            </Link>
            .
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {courses.map((c) => {
              const st = STATUS_STYLE[c.status];
              const materials = c.sessions.reduce(
                (sum, s) => sum + Object.values(s.materials).filter(Boolean).length,
                0
              );
              const isRestricted = c.access_mode === 'restricted';

              return (
                <li
                  key={c.id}
                  className="flex flex-col gap-4 rounded-[18px] bg-bg-surface p-5 sm:p-6 lg:flex-row lg:items-center lg:gap-8"
                >
                  <div className="min-w-0 flex-1">
                    <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                      <span className={cn('inline-flex items-center gap-1.5 font-semibold', st.text)}>
                        <span className={cn('h-2 w-2 rounded-full', st.dot)} aria-hidden />
                        {st.label}
                      </span>
                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-semibold',
                          isRestricted
                            ? 'bg-amber-bg text-amber'
                            : 'bg-teal-bg text-teal'
                        )}
                      >
                        {isRestricted ? (
                          <>
                            <Lock className="h-3 w-3" aria-hidden />
                            Restricted · {c.authorized_emails.length} authorized
                          </>
                        ) : (
                          <>
                            <Globe className="h-3 w-3" aria-hidden />
                            Public access
                          </>
                        )}
                      </span>
                      <span className="text-text-muted">
                        {c.kind}
                        {c.partner ? ` × ${c.partner}` : ''} · {c.audience} · {c.when_label}
                      </span>
                    </div>
                    <Link
                      href={`/admin/courses/${c.id}/edit`}
                      className="block truncate text-lg font-bold text-text-primary hover:underline"
                    >
                      {c.title}
                    </Link>
                    <p className="mt-1 truncate font-mono text-xs text-text-muted">/education/{c.slug}</p>
                  </div>

                  <dl className="grid grid-cols-2 gap-2 lg:w-[220px] lg:shrink-0">
                    <div className="rounded-xl bg-bg-elevated px-3 py-2.5">
                      <dt className="text-[13px] text-text-muted">Sessions</dt>
                      <dd className="font-mono text-lg">{c.sessions.length}</dd>
                    </div>
                    <div className="rounded-xl bg-bg-elevated px-3 py-2.5">
                      <dt className="text-[13px] text-text-muted">Materials</dt>
                      <dd className="font-mono text-lg">{materials}</dd>
                    </div>
                  </dl>

                  <div className="flex flex-wrap items-center gap-2 lg:w-[220px] lg:shrink-0 lg:justify-end">
                    <Link
                      href={`/admin/courses/${c.id}/edit`}
                      className={buttonClasses({ variant: 'secondary', size: 'sm' })}
                    >
                      Edit
                    </Link>
                    <Link
                      href={`/education/${c.slug}`}
                      className={buttonClasses({ variant: 'ghost', size: 'sm' })}
                    >
                      View ↗
                    </Link>
                    <DeleteCourseButton courseId={c.id} courseTitle={c.title} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
