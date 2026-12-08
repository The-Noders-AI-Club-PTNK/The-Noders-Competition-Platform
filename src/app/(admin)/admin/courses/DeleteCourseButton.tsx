'use client';

import ConfirmDelete from '@/components/admin/ConfirmDelete';
import { deleteCourse } from './[id]/edit/actions';

export default function DeleteCourseButton({
  courseId,
  courseTitle,
  after,
}: {
  courseId: string;
  courseTitle: string;
  after?: string;
}) {
  return (
    <ConfirmDelete
      noun="course"
      name={courseTitle}
      note="It will be hidden from the Education page and course list."
      action={async () => (await deleteCourse(courseId)) as { error?: string } | undefined}
      after={after}
    />
  );
}
