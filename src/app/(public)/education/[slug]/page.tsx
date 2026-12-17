import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getCourseBySlug, getCurrentCourseViewer } from '@/lib/data/courses';
import { getCourseHomework } from '@/lib/data/practice';
import { CourseDetail } from '@/components/education/CourseDetail';
import { plainText } from '@/lib/ui/text';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function generateMetadata({
  params,
}: {
  params: { slug: string };
}): Promise<Metadata> {
  const course = await getCourseBySlug(params.slug);
  if (!course) return { title: 'Course not found – The Noders Platform' };

  return {
    title: `${course.title} – Education – The Noders Platform`,
    description: plainText(course.description).slice(0, 160),
  };
}

export default async function CourseDetailPage({ params }: { params: { slug: string } }) {
  const [course, viewer] = await Promise.all([
    getCourseBySlug(params.slug),
    getCurrentCourseViewer(),
  ]);
  if (!course) notFound();
  const homework = await getCourseHomework(course.id, viewer.userId);

  return (
    <CourseDetail
      course={course}
      homework={homework}
      isSignedIn={Boolean(viewer.userId)}
      userEmail={viewer.email}
    />
  );
}
