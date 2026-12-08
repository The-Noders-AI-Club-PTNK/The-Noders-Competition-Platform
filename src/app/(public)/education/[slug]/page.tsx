import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getCourseBySlug } from '@/lib/data/courses';
import { CourseDetail } from '@/components/education/CourseDetail';

export async function generateMetadata({
  params,
}: {
  params: { slug: string };
}): Promise<Metadata> {
  const course = await getCourseBySlug(params.slug);
  if (!course) return { title: 'Course not found – The Noders Platform' };

  return {
    title: `${course.title} – Education – The Noders Platform`,
    description: course.description,
  };
}

export default async function CourseDetailPage({ params }: { params: { slug: string } }) {
  const course = await getCourseBySlug(params.slug);
  if (!course) notFound();
  return <CourseDetail course={course} />;
}
