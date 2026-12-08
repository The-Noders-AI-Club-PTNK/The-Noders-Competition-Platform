import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { PageBand } from '@/components/ui/PageBand';
import CourseEditor, { type CourseDraft } from '@/components/admin/CourseEditor';
import { normalizeCourse } from '@/lib/data/courses';
import DeleteCourseButton from '../../DeleteCourseButton';
import { updateCourse } from './actions';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata = { title: 'Edit course – Admin' };

export default async function EditCoursePage({ params }: { params: { id: string } }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('courses')
    .select(
      'id, slug, title, short_title, partner, kind, status, description, audience, format, when_label, ran_label, cover_image, cover_alt, slides_url, announcement_url, announcement_title, created_at, updated_at, course_sessions(id, course_id, session_number, title, goal, topics, session_date, pillar, tools, topic_groups, materials)'
    )
    .eq('id', params.id)
    .is('deleted_at', null)
    .maybeSingle();

  if (!data) notFound();

  const course = normalizeCourse(data);

  const draft: CourseDraft = {
    id: course.id,
    slug: course.slug,
    title: course.title,
    short_title: course.short_title,
    partner: course.partner ?? '',
    kind: course.kind,
    status: course.status,
    description: course.description,
    audience: course.audience,
    format: course.format,
    when_label: course.when_label,
    ran_label: course.ran_label,
    cover_image: course.cover_image ?? '',
    cover_alt: course.cover_alt ?? '',
    slides_url: course.slides_url ?? '',
    announcement_url: course.announcement_url ?? '',
    announcement_title: course.announcement_title ?? '',
    sessions: course.sessions.map((s) => ({
      key: s.id,
      title: s.title,
      goal: s.goal,
      session_date: s.session_date,
      pillar: s.pillar,
      tools: s.tools,
      topicsText: s.topics.join(', '),
      topicGroups: s.topic_groups.map((g) => ({
        title: g.title,
        itemsText: g.items.join('\n'),
      })),
      slides: s.materials.slides ?? '',
      video: s.materials.video ?? '',
      notes: s.materials.notes ?? '',
      notebook: s.materials.notebook ?? '',
    })),
  };

  return (
    <>
      <PageBand
        crumbs={[{ label: 'Courses', href: '/admin/courses' }, { label: 'Edit' }]}
        title={course.title}
        description="Changes appear on the Education pages as soon as you save."
      />
      <div className="shell pb-24 pt-10 sm:pt-12">
        <CourseEditor
          mode="edit"
          initial={draft}
          save={updateCourse.bind(null, course.id)}
          below={
            <section className="flex flex-col gap-3 rounded-[18px] border border-error/30 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
              <span>
                <span className="block text-lg font-bold">Delete course</span>
                <span className="text-[15px] text-text-tertiary">
                  Hides the course and its sessions from the Education pages.
                </span>
              </span>
              <DeleteCourseButton courseId={course.id} courseTitle={course.title} after="/admin/courses" />
            </section>
          }
        />
      </div>
    </>
  );
}
