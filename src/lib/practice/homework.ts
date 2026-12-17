import type { SupabaseClient } from '@supabase/supabase-js';

export type PracticeVisibility = 'public' | 'course';

export interface HomeworkFields {
  course_id: string | null;
  session_number: number | null;
  visibility: PracticeVisibility;
}

/** Reads and checks the course fields of the admin practice form. */
export async function parseHomeworkFields(
  supabase: SupabaseClient,
  formData: FormData
): Promise<{ fields: HomeworkFields; error: null } | { fields: null; error: string }> {
  const courseId = ((formData.get('courseId') as string) ?? '').trim();
  if (!courseId) return { fields: { course_id: null, session_number: null, visibility: 'public' }, error: null };

  const { data: course } = await supabase.from('courses').select('id').eq('id', courseId).maybeSingle();
  if (!course) return { fields: null, error: 'Course not found' };

  const rawSession = ((formData.get('sessionNumber') as string) ?? '').trim();
  const session = rawSession ? Number(rawSession) : null;
  if (session !== null && (!Number.isInteger(session) || session < 1)) return { fields: null, error: 'Invalid session' };

  // Anything but an explicit "public" stays private.
  const visibility: PracticeVisibility = formData.get('visibility') === 'public' ? 'public' : 'course';
  return { fields: { course_id: courseId, session_number: session, visibility }, error: null };
}
