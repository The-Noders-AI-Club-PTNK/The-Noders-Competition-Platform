import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getCourseBySlug } from '@/lib/data/courses';
import { SessionPlayer } from '@/components/education/SessionPlayer';

export async function generateMetadata({
  params,
}: {
  params: { slug: string; id: string };
}): Promise<Metadata> {
  const course = await getCourseBySlug(params.slug);
  const session = course?.sessions.find((s) => String(s.session_number) === params.id);
  if (!course || !session) return { title: 'Session not found – The Noders Platform' };

  return {
    title: `Session ${session.session_number}: ${session.title} — ${course.short_title}`,
    description: `${session.goal} Slides, recording, notes and practice notebook.`,
  };
}

export default async function SessionDetailPage({
  params,
}: {
  params: { slug: string; id: string };
}) {
  const course = await getCourseBySlug(params.slug);
  const session = course?.sessions.find((s) => String(s.session_number) === params.id);
  if (!course || !session) notFound();

  return <SessionPlayer course={course} session={session} />;
}
