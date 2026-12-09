'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { COURSE_TAG } from '@/lib/data/courses';
import { normalizeCourseEmail } from '@/lib/courses/emails';
import {
  parseCourseFormData,
  requireCourseAdmin,
  uploadCourseCoverIfProvided,
} from '@/lib/courses/adminValidation';

const db = (supabase: any) => supabase as any;

export async function updateCourse(id: string, formData: FormData) {
  const { supabase, user, error } = await requireCourseAdmin();
  if (error || !supabase || !user) return { error: error ?? 'Unauthorized' };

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
    })
    .eq('id', id);

  if (updateError) {
    if (uploaded.filePath) {
      await supabase.storage.from('course-covers').remove([uploaded.filePath]);
    }
    return { error: updateError.message };
  }

  // Sync course-wide slides_url in protected resources table
  if (input.slides_url) {
    const { error: protectedError } = await db(supabase)
      .from('course_protected_resources')
      .upsert({ course_id: id, slides_url: input.slides_url }, { onConflict: 'course_id' });
    if (protectedError) {
      return { error: `Failed to save course slides resource: ${protectedError.message}` };
    }
  } else {
    await db(supabase).from('course_protected_resources').delete().eq('course_id', id);
  }

  // Diff and sync authorized users list (preserving existing rows & timestamps)
  const { data: existingAuthRows, error: fetchAuthError } = await db(supabase)
    .from('course_authorized_users')
    .select('id, email')
    .eq('course_id', id);

  if (fetchAuthError) {
    return { error: `Failed to read authorized users: ${fetchAuthError.message}` };
  }

  const existingRows = (existingAuthRows ?? []) as { id: string; email: string }[];
  const targetEmailSet = new Set(input.authorized_emails);
  const existingEmailSet = new Set(existingRows.map((r) => normalizeCourseEmail(r.email)));

  const idsToDelete = existingRows
    .filter((r) => !targetEmailSet.has(normalizeCourseEmail(r.email)))
    .map((r) => r.id);

  if (idsToDelete.length > 0) {
    const { error: deleteAuthError } = await db(supabase)
      .from('course_authorized_users')
      .delete()
      .in('id', idsToDelete);
    if (deleteAuthError) {
      return { error: `Failed to remove unauthorized emails: ${deleteAuthError.message}` };
    }
  }

  const emailsToInsert = input.authorized_emails.filter((email) => !existingEmailSet.has(email));
  if (emailsToInsert.length > 0) {
    const { error: insertAuthError } = await db(supabase)
      .from('course_authorized_users')
      .insert(emailsToInsert.map((email) => ({ course_id: id, email, added_by: user.id })));
    if (insertAuthError) {
      return { error: `Failed to add authorized emails: ${insertAuthError.message}` };
    }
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
  revalidatePath(`/education/${input.slug}`, 'layout');
  if (existingCourse.slug && existingCourse.slug !== input.slug) {
    revalidatePath(`/education/${existingCourse.slug}`, 'layout');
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
    revalidatePath(`/education/${existing.slug}`, 'layout');
  }

  return { success: true };
}
