import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { createPublicClient } from '@/lib/supabase/public';

export interface CourseTopicGroup {
  title: string;
  items: string[];
}

export interface CourseMaterials {
  slides?: string;
  video?: string;
  notes?: string;
  notebook?: string;
}

export interface CourseSession {
  id: string;
  course_id: string;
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

export type CourseStatus = 'upcoming' | 'open' | 'ended';

export interface Course {
  id: string;
  slug: string;
  title: string;
  short_title: string;
  partner: string | null;
  kind: string;
  status: CourseStatus;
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
  created_at: string;
  updated_at: string;
  sessions: CourseSession[];
}

export const COURSE_TAG = 'courses';

function normalizeSession(raw: any): CourseSession {
  const rawMaterials = raw.materials && typeof raw.materials === 'object' ? raw.materials : {};
  const materials: CourseMaterials = {};
  if (typeof rawMaterials.slides === 'string' && rawMaterials.slides.trim()) materials.slides = rawMaterials.slides.trim();
  if (typeof rawMaterials.video === 'string' && rawMaterials.video.trim()) materials.video = rawMaterials.video.trim();
  if (typeof rawMaterials.notes === 'string' && rawMaterials.notes.trim()) materials.notes = rawMaterials.notes.trim();
  if (typeof rawMaterials.notebook === 'string' && rawMaterials.notebook.trim()) materials.notebook = rawMaterials.notebook.trim();

  const topics = Array.isArray(raw.topics)
    ? raw.topics.filter((t: unknown): t is string => typeof t === 'string' && t.trim().length > 0)
    : [];

  const topic_groups: CourseTopicGroup[] = Array.isArray(raw.topic_groups)
    ? raw.topic_groups
        .filter((g: any) => g && typeof g.title === 'string' && g.title.trim().length > 0)
        .map((g: any) => ({
          title: g.title.trim(),
          items: Array.isArray(g.items)
            ? g.items.filter((i: unknown): i is string => typeof i === 'string' && i.trim().length > 0)
            : [],
        }))
    : [];

  return {
    id: raw.id,
    course_id: raw.course_id,
    session_number: Number(raw.session_number),
    title: raw.title ?? '',
    goal: raw.goal ?? '',
    topics,
    session_date: raw.session_date ?? '',
    pillar: raw.pillar ?? '',
    tools: raw.tools ?? '',
    topic_groups,
    materials,
  };
}

export function normalizeCourse(raw: any): Course {
  const sessions = Array.isArray(raw.course_sessions)
    ? raw.course_sessions.map(normalizeSession).sort((a: CourseSession, b: CourseSession) => a.session_number - b.session_number)
    : [];

  return {
    id: raw.id,
    slug: raw.slug,
    title: raw.title,
    short_title: raw.short_title,
    partner: raw.partner ?? null,
    kind: raw.kind ?? 'Mini-course',
    status: (raw.status as CourseStatus) ?? 'upcoming',
    description: raw.description ?? '',
    audience: raw.audience ?? '',
    format: raw.format ?? '',
    when_label: raw.when_label ?? '',
    ran_label: raw.ran_label ?? '',
    cover_image: raw.cover_image ?? null,
    cover_alt: raw.cover_alt ?? null,
    slides_url: raw.slides_url ?? null,
    announcement_url: raw.announcement_url ?? null,
    announcement_title: raw.announcement_title ?? null,
    created_at: raw.created_at,
    updated_at: raw.updated_at,
    sessions,
  };
}

const COURSE_SELECT =
  'id, slug, title, short_title, partner, kind, status, description, audience, format, when_label, ran_label, cover_image, cover_alt, slides_url, announcement_url, announcement_title, created_at, updated_at, course_sessions(id, course_id, session_number, title, goal, topics, session_date, pillar, tools, topic_groups, materials)';

/** All non-deleted courses with their sessions sorted by session_number, cached for 60s. */
export const getCourses = unstable_cache(
  async (): Promise<Course[]> => {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from('courses')
      .select(COURSE_SELECT)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (error || !data) return [];
    return (data as any[]).map(normalizeCourse);
  },
  ['courses-list-v1'],
  { revalidate: 60, tags: [COURSE_TAG] }
);

/** Single course by slug (cached and deduplicated per request). */
export const getCourseBySlug = cache((slug: string) =>
  unstable_cache(
    async (): Promise<Course | null> => {
      const supabase = createPublicClient();
      const { data, error } = await supabase
        .from('courses')
        .select(COURSE_SELECT)
        .eq('slug', slug)
        .is('deleted_at', null)
        .maybeSingle();

      if (error || !data) return null;
      return normalizeCourse(data);
    },
    ['course-by-slug-v1', slug],
    { revalidate: 60, tags: [COURSE_TAG] }
  )()
);

/** Slugify a course title into a URL-safe slug. */
export function slugifyCourseTitle(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}
