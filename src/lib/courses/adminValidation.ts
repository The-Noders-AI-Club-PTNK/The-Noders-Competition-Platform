import { createClient } from '@/lib/supabase/server';
import {
  slugifyCourseTitle,
  type CourseAccessMode,
  type CourseMaterials,
  type CourseStatus,
  type CourseTopicGroup,
} from '@/lib/courses/types';
import { isValidCourseEmail, normalizeCourseEmail } from '@/lib/courses/emails';

export interface ParsedSessionInput {
  session_number: number;
  title: string;
  goal: string;
  topics: string[];
  session_date: string;
  pillar: string;
  tools: string;
  topic_groups: CourseTopicGroup[];
  materials: CourseMaterials;
}

export interface ParsedCourseInput {
  slug: string;
  title: string;
  short_title: string;
  partner: string | null;
  kind: string;
  status: CourseStatus;
  access_mode: CourseAccessMode;
  authorized_emails: string[];
  description: string;
  audience: string;
  format: string;
  when_label: string;
  ran_label: string;
  cover_image: string | null;
  cover_alt: string | null;
  slides_url: string | null;
  announcement_url: string | null;
  announcement_title: string | null;
  sessions: ParsedSessionInput[];
}

export async function requireCourseAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase: null, user: null, error: 'Not authenticated' as const };
  const { data: profile } = (await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .maybeSingle()) as { data: { role: string } | null };
  if (profile?.role !== 'admin') return { supabase: null, user: null, error: 'Unauthorized' as const };
  return { supabase, user, error: null };
}

function isValidHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function optionalUrl(raw: FormDataEntryValue | null, label: string): { value: string | null; error?: string } {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return { value: null };
  if (!isValidHttpUrl(trimmed)) return { value: null, error: `${label} must be a valid http(s) URL` };
  return { value: trimmed };
}

export function parseCourseFormData(formData: FormData): { data?: ParsedCourseInput; error?: string } {
  const title = (formData.get('title') as string)?.trim() ?? '';
  const shortTitle = (formData.get('shortTitle') as string)?.trim() || title;
  const rawSlug = (formData.get('slug') as string)?.trim() || title;
  const slug = slugifyCourseTitle(rawSlug);
  const partner = (formData.get('partner') as string)?.trim() || null;
  const kind = (formData.get('kind') as string)?.trim() || 'Mini-course';
  const status = (formData.get('status') as string) || 'upcoming';
  const accessMode = (formData.get('accessMode') as string) || 'public';
  const description = (formData.get('description') as string)?.trim() ?? '';
  const audience = (formData.get('audience') as string)?.trim() ?? '';
  const format = (formData.get('format') as string)?.trim() ?? '';
  const whenLabel = (formData.get('whenLabel') as string)?.trim() ?? '';
  const ranLabel = (formData.get('ranLabel') as string)?.trim() ?? '';
  const coverAlt = (formData.get('coverAlt') as string)?.trim() || null;
  const announcementTitle = (formData.get('announcementTitle') as string)?.trim() || null;

  if (!title) return { error: 'Course title is required' };
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
    return { error: 'URL slug must contain lowercase letters, numbers, or hyphens' };
  }
  if (!description) return { error: 'Description is required' };
  if (!audience) return { error: 'Target audience is required' };
  if (!format) return { error: 'Format is required' };
  if (!whenLabel) return { error: '"When" label is required' };
  if (!ranLabel) return { error: '"Ran" label is required' };

  if (status !== 'upcoming' && status !== 'open' && status !== 'ended') {
    return { error: 'Invalid course status' };
  }

  if (accessMode !== 'public' && accessMode !== 'restricted') {
    return { error: 'Invalid course access mode' };
  }

  const authorizedEmails: string[] = [];
  const seenEmails = new Set<string>();
  const authorizedEmailsJson = formData.get('authorizedEmailsJson');
  if (typeof authorizedEmailsJson === 'string' && authorizedEmailsJson.trim()) {
    let parsedEmails: unknown;
    try {
      parsedEmails = JSON.parse(authorizedEmailsJson);
    } catch {
      return { error: 'Invalid authorized users data' };
    }
    if (!Array.isArray(parsedEmails)) {
      return { error: 'Invalid authorized users payload' };
    }
    for (const rawEmail of parsedEmails) {
      if (typeof rawEmail !== 'string') {
        return { error: 'Authorized email entries must be strings' };
      }
      const normalized = normalizeCourseEmail(rawEmail);
      if (!normalized) continue;
      if (!isValidCourseEmail(normalized)) {
        return { error: `Invalid authorized email address: ${rawEmail}` };
      }
      if (!seenEmails.has(normalized)) {
        seenEmails.add(normalized);
        authorizedEmails.push(normalized);
      }
    }
  }

  const coverUrlRes = optionalUrl(formData.get('coverImage'), 'Cover image URL');
  if (coverUrlRes.error) return { error: coverUrlRes.error };

  const slidesUrlRes = optionalUrl(formData.get('slidesUrl'), 'Course-wide slides URL');
  if (slidesUrlRes.error) return { error: slidesUrlRes.error };

  const announcementUrlRes = optionalUrl(formData.get('announcementUrl'), 'Announcement URL');
  if (announcementUrlRes.error) return { error: announcementUrlRes.error };

  let rawSessions: any[] = [];
  const sessionsJson = formData.get('sessionsJson');
  if (typeof sessionsJson === 'string' && sessionsJson.trim()) {
    try {
      const parsed = JSON.parse(sessionsJson);
      if (!Array.isArray(parsed)) return { error: 'Invalid sessions payload' };
      rawSessions = parsed;
    } catch {
      return { error: 'Invalid sessions data' };
    }
  }

  const sessions: ParsedSessionInput[] = [];
  for (let i = 0; i < rawSessions.length; i++) {
    const s = rawSessions[i] ?? {};
    const sTitle = typeof s.title === 'string' ? s.title.trim() : '';
    const sGoal = typeof s.goal === 'string' ? s.goal.trim() : '';
    const sDate = typeof s.session_date === 'string' ? s.session_date.trim() : '';
    const sPillar = typeof s.pillar === 'string' ? s.pillar.trim() : '';
    const sTools = typeof s.tools === 'string' ? s.tools.trim() : '';

    if (!sTitle) return { error: `Session ${i + 1} title is required` };
    if (!sGoal) return { error: `Session ${i + 1} goal is required` };

    const rawMat = s.materials && typeof s.materials === 'object' ? s.materials : {};
    const materials: CourseMaterials = {};
    for (const [key, label] of [
      ['slides', 'Slides URL'],
      ['video', 'Recording URL'],
      ['notes', 'Notes URL'],
      ['notebook', 'Notebook URL'],
    ] as const) {
      const val = typeof rawMat[key] === 'string' ? rawMat[key].trim() : '';
      if (val) {
        if (!isValidHttpUrl(val)) {
          return { error: `Session ${i + 1} ${label} must be a valid http(s) URL` };
        }
        materials[key] = val;
      }
    }

    const topics = Array.isArray(s.topics)
      ? s.topics.filter((t: unknown): t is string => typeof t === 'string' && t.trim().length > 0).map((t: string) => t.trim())
      : [];

    const topicGroups: CourseTopicGroup[] = Array.isArray(s.topic_groups)
      ? s.topic_groups
          .filter((g: any) => g && typeof g.title === 'string' && g.title.trim().length > 0)
          .map((g: any) => ({
            title: g.title.trim(),
            items: Array.isArray(g.items)
              ? g.items.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0).map((x: string) => x.trim())
              : [],
          }))
          .filter((g: CourseTopicGroup) => g.items.length > 0)
      : [];

    sessions.push({
      session_number: i + 1,
      title: sTitle,
      goal: sGoal,
      topics,
      session_date: sDate || `Session ${i + 1}`,
      pillar: sPillar || 'Core',
      tools: sTools,
      topic_groups: topicGroups,
      materials,
    });
  }

  return {
    data: {
      slug,
      title,
      short_title: shortTitle,
      partner,
      kind,
      status,
      access_mode: accessMode,
      authorized_emails: authorizedEmails,
      description,
      audience,
      format,
      when_label: whenLabel,
      ran_label: ranLabel,
      cover_image: coverUrlRes.value,
      cover_alt: coverAlt,
      slides_url: slidesUrlRes.value,
      announcement_url: announcementUrlRes.value,
      announcement_title: announcementTitle,
      sessions,
    },
  };
}

const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'];

export async function uploadCourseCoverIfProvided(
  supabase: Awaited<ReturnType<typeof createClient>>,
  file: FormDataEntryValue | null,
  slug: string
): Promise<{ publicUrl?: string; filePath?: string; error?: string }> {
  if (!(file instanceof File) || file.size === 0) return {};

  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return { error: 'Cover image must be PNG, JPG, WebP, or GIF' };
  }
  if (file.size > 5 * 1024 * 1024) {
    return { error: 'Cover image must be under 5 MB' };
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
  const filePath = `${slug}-${Date.now()}.${ext}`;
  const { error: uploadError } = await supabase.storage
    .from('course-covers')
    .upload(filePath, file, { contentType: file.type, upsert: false });

  if (uploadError) {
    return { error: `Failed to upload cover image: ${uploadError.message}` };
  }

  const { data: pub } = supabase.storage.from('course-covers').getPublicUrl(filePath);
  return { publicUrl: pub.publicUrl, filePath };
}
