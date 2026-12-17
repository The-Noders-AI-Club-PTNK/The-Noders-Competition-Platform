import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getCourseBySlug, getCurrentCourseViewer } from '@/lib/data/courses';
import { getCourseHomework } from '@/lib/data/practice';
import { SessionPlayer } from '@/components/education/SessionPlayer';
import { RestrictedSessionView } from '@/components/education/RestrictedSessionView';
import { plainText } from '@/lib/ui/text';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function generateMetadata({
  params,
}: {
  params: { slug: string; id: string };
}): Promise<Metadata> {
  const course = await getCourseBySlug(params.slug);
  const session = course?.sessions.find((s) => String(s.session_number) === params.id);
  if (!course || !session) return { title: 'Session not found – The Noders Platform' };

  if (course.access_mode === 'restricted' && !course.has_access) {
    return {
      title: `Restricted Session — ${course.short_title}`,
      description: 'Access to this course session is restricted to authorized users.',
    };
  }

  return {
    title: `Session ${session.session_number}: ${session.title} — ${course.short_title}`,
    description: `${plainText(session.goal)} Slides, recording, notes and practice notebook.`.slice(0, 160),
  };
}

export default async function SessionDetailPage({
  params,
}: {
  params: { slug: string; id: string };
}) {
  const [course, viewer] = await Promise.all([
    getCourseBySlug(params.slug),
    getCurrentCourseViewer(),
  ]);
  const session = course?.sessions.find((s) => String(s.session_number) === params.id);
  if (!course || !session) notFound();

  if (course.access_mode === 'restricted' && !course.has_access) {
    return (
      <RestrictedSessionView
        courseSlug={course.slug}
        courseTitle={course.title}
        courseShortTitle={course.short_title}
        sessionNumber={session.session_number}
        sessionTitle={session.title}
        sessionDate={session.session_date}
        sessionCount={course.sessions.length}
        isSignedIn={Boolean(viewer.userId)}
        userEmail={viewer.email}
      />
    );
  }

  const homework = (await getCourseHomework(course.id, viewer.userId)).filter((h) => h.sessionNumber === session.session_number);
  return <SessionPlayer course={course} session={session} homework={homework} />;
}
