'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { COURSE_TAG } from '@/lib/data/courses';
import {
  parseCourseFormData,
  requireCourseAdmin,
  uploadCourseCoverIfProvided,
} from '@/lib/courses/adminValidation';

const db = (supabase: any) => supabase as any;

export async function updateCourse(id: string, formData: FormData) {
  const { supabase, error } = await requireCourseAdmin();
  if (error || !supabase) return { error: error ?? 'Unauthorized' };

  const parsed = parseCourseFormData(formData);
  if (parsed.error || !parsed.data) return { error: parsed.error ?? 'Invalid course data' };
  const input = parsed.data;

  // Verify course exists & fetch previous slug for revalidation
  const { data: existingCourse } = await db(supabase)
    .from('courses')
    .select('id, slug')
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle();

  if (!existingCourse) return { error: 'Course not found' };

  // Check slug uniqueness excluding current course
  const { data: conflict } = await db(supabase)
    .from('courses')
    .select('id')
    .eq('slug', input.slug)
    .neq('id', id)
    .is('deleted_at', null)
    .maybeSingle();

  if (conflict) {
    return { error: `Slug "${input.slug}" is already used by another course` };
  }

  const uploaded = await uploadCourseCoverIfProvided(supabase, formData.get('coverFile'), input.slug);
  if (uploaded.error) return { error: uploaded.error };

  const coverImage = uploaded.publicUrl ?? input.cover_image;

  const { error: updateError } = await db(supabase)
    .from('courses')
    .update({
      slug: input.slug,
      title: input.title,
      short_title: input.short_title,
      partner: input.partner,
      kind: input.kind,
      status: input.status,
      description: input.description,
      audience: input.audience,
      format: input.format,
      when_label: input.when_label,
      ran_label: input.ran_label,
      cover_image: coverImage,
      cover_alt: input.cover_alt,
      slides_url: input.slides_url,
      announcement_url: input.announcement_url,
      announcement_title: input.announcement_title,
    })
    .eq('id', id);

  if (updateError) {
    if (uploaded.filePath) {
      await supabase.storage.from('course-covers').remove([uploaded.filePath]);
    }
    return { error: updateError.message };
  }

  // Backup existing sessions in case the replacement insert fails
  const { data: oldSessions } = await db(supabase)
    .from('course_sessions')
    .select('course_id, session_number, title, goal, topics, session_date, pillar, tools, topic_groups, materials')
    .eq('course_id', id);

  const { error: deleteSessionsError } = await db(supabase)
    .from('course_sessions')
    .delete()
    .eq('course_id', id);

  if (deleteSessionsError) {
    return { error: `Failed to update sessions: ${deleteSessionsError.message}` };
  }

  if (input.sessions.length > 0) {
    const sessionRows = input.sessions.map((s) => ({
      course_id: id,
      session_number: s.session_number,
      title: s.title,
      goal: s.goal,
      topics: s.topics,
      session_date: s.session_date,
      pillar: s.pillar,
      tools: s.tools,
      topic_groups: s.topic_groups,
      materials: s.materials,
    }));

    const { error: insertSessionsError } = await db(supabase)
      .from('course_sessions')
      .insert(sessionRows);

    if (insertSessionsError) {
      if (oldSessions && oldSessions.length > 0) {
        await db(supabase).from('course_sessions').insert(oldSessions);
      }
      return { error: `Failed to save sessions: ${insertSessionsError.message}` };
    }
  }

  revalidateTag(COURSE_TAG);
  revalidatePath('/admin/courses');
  revalidatePath(`/admin/courses/${id}/edit`);
  revalidatePath('/admin/dashboard');
  revalidatePath('/education');
  revalidatePath(`/education/${input.slug}`);
  if (existingCourse.slug && existingCourse.slug !== input.slug) {
    revalidatePath(`/education/${existingCourse.slug}`);
  }

  return { success: true };
}

export async function deleteCourse(id: string) {
  const { supabase, error } = await requireCourseAdmin();
  if (error || !supabase) return { error: error ?? 'Unauthorized' };

  const { data: existing } = await db(supabase)
    .from('courses')
    .select('slug')
    .eq('id', id)
    .maybeSingle();

  const { error: deleteError } = await db(supabase)
    .from('courses')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id);

  if (deleteError) return { error: deleteError.message };

  revalidateTag(COURSE_TAG);
  revalidatePath('/admin/courses');
  revalidatePath('/admin/dashboard');
  revalidatePath('/education');
  if (existing?.slug) {
    revalidatePath(`/education/${existing.slug}`);
  }

  return { success: true };
}
