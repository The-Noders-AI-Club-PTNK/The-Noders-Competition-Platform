'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { COURSE_TAG } from '@/lib/data/courses';
import {
  parseCourseFormData,
  requireCourseAdmin,
  uploadCourseCoverIfProvided,
} from '@/lib/courses/adminValidation';

const db = (supabase: any) => supabase as any;

export async function createCourse(formData: FormData) {
  const { supabase, user, error } = await requireCourseAdmin();
  if (error || !supabase || !user) return { error: error ?? 'Unauthorized' };

  const parsed = parseCourseFormData(formData);
  if (parsed.error || !parsed.data) return { error: parsed.error ?? 'Invalid course data' };
  const input = parsed.data;

  // Check slug uniqueness among active courses
  const { data: existingSlug } = await db(supabase)
    .from('courses')
    .select('id')
    .eq('slug', input.slug)
    .is('deleted_at', null)
    .maybeSingle();

  if (existingSlug) {
    return { error: `Slug "${input.slug}" is already used by another course` };
  }

  const uploaded = await uploadCourseCoverIfProvided(supabase, formData.get('coverFile'), input.slug);
  if (uploaded.error) return { error: uploaded.error };

  const coverImage = uploaded.publicUrl ?? input.cover_image;

  const { data: course, error: insertError } = await db(supabase)
    .from('courses')
    .insert({
      slug: input.slug,
      title: input.title,
      short_title: input.short_title,
      partner: input.partner,
      kind: input.kind,
      status: input.status,
      access_mode: input.access_mode,
      description: input.description,
      audience: input.audience,
      format: input.format,
      when_label: input.when_label,
      ran_label: input.ran_label,
      cover_image: coverImage,
      cover_alt: input.cover_alt,
      slides_url: input.access_mode === 'public' ? input.slides_url : null,
      announcement_url: input.announcement_url,
      announcement_title: input.announcement_title,
      created_by: user.id,
    })
    .select('id, slug')
    .single();

  if (insertError || !course) {
    if (uploaded.filePath) {
      await supabase.storage.from('course-covers').remove([uploaded.filePath]);
    }
    return { error: insertError?.message ?? 'Failed to create course' };
  }

  if (input.slides_url) {
    const { error: protectedError } = await db(supabase)
      .from('course_protected_resources')
      .upsert(
        { course_id: course.id, slides_url: input.slides_url },
        { onConflict: 'course_id' }
      );

    if (protectedError) {
      await db(supabase).from('courses').delete().eq('id', course.id);
      if (uploaded.filePath) {
        await supabase.storage.from('course-covers').remove([uploaded.filePath]);
      }
      return { error: `Failed to save course slides resource: ${protectedError.message}` };
    }
  }

  if (input.authorized_emails.length > 0) {
    const authRows = input.authorized_emails.map((email) => ({
      course_id: course.id,
      email,
      added_by: user.id,
    }));

    const { error: authUsersError } = await db(supabase)
      .from('course_authorized_users')
      .insert(authRows);

    if (authUsersError) {
      await db(supabase).from('courses').delete().eq('id', course.id);
      if (uploaded.filePath) {
        await supabase.storage.from('course-covers').remove([uploaded.filePath]);
      }
      return { error: `Failed to save authorized users: ${authUsersError.message}` };
    }
  }

  if (input.sessions.length > 0) {
    const sessionRows = input.sessions.map((s) => ({
      course_id: course.id,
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

    const { error: sessionsError } = await db(supabase).from('course_sessions').insert(sessionRows);
    if (sessionsError) {
      await db(supabase).from('courses').delete().eq('id', course.id);
      if (uploaded.filePath) {
        await supabase.storage.from('course-covers').remove([uploaded.filePath]);
      }
      return { error: `Failed to save sessions: ${sessionsError.message}` };
    }
  }

  revalidateTag(COURSE_TAG);
  revalidatePath('/admin/courses');
  revalidatePath('/admin/dashboard');
  revalidatePath('/education');
  revalidatePath(`/education/${course.slug}`, 'layout');

  return { success: true, courseId: course.id as string };
}
