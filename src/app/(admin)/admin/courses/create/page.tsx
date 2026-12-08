import { PageBand } from '@/components/ui/PageBand';
import CourseEditor, { EMPTY_COURSE } from '@/components/admin/CourseEditor';
import { createCourse } from './actions';

export const metadata = { title: 'New course – Admin' };

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default function CreateCoursePage() {
  return (
    <>
      <PageBand
        crumbs={[{ label: 'Courses', href: '/admin/courses' }, { label: 'New' }]}
        title="New course"
        description="Create a course with sessions and learning materials matching the Education layout."
      />
      <div className="shell pb-24 pt-10 sm:pt-12">
        <CourseEditor mode="create" initial={EMPTY_COURSE} save={createCourse} />
      </div>
    </>
  );
}
