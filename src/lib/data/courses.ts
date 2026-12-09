import { cache } from 'react';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { hasSupabaseAdminEnv } from '@/lib/supabase/mock';
import { normalizeCourseEmail } from '@/lib/courses/emails';
import {
  COURSE_TAG,
  slugifyCourseTitle,
  type AdminCourse,
  type AvailableCourseMaterials,
  type Course,
  type CourseAccessMode,
  type CourseMaterials,
  type CourseSession,
  type CourseStatus,
  type CourseTopicGroup,
} from '@/lib/courses/types';

export {
  COURSE_TAG,
  slugifyCourseTitle,
  type AdminCourse,
  type AvailableCourseMaterials,
  type Course,
  type CourseAccessMode,
  type CourseMaterials,
  type CourseSession,
  type CourseStatus,
  type CourseTopicGroup,
};

function extractMaterials(raw: any): CourseMaterials {
  const rawMaterials = raw && typeof raw === 'object' ? raw : {};
  const materials: CourseMaterials = {};
  if (typeof rawMaterials.slides === 'string' && rawMaterials.slides.trim()) {
    materials.slides = rawMaterials.slides.trim();
  }
  if (typeof rawMaterials.video === 'string' && rawMaterials.video.trim()) {
    materials.video = rawMaterials.video.trim();
  }
  if (typeof rawMaterials.notes === 'string' && rawMaterials.notes.trim()) {
    materials.notes = rawMaterials.notes.trim();
  }
  if (typeof rawMaterials.notebook === 'string' && rawMaterials.notebook.trim()) {
    materials.notebook = rawMaterials.notebook.trim();
  }
  return materials;
}

function normalizeSession(raw: any, allowMaterials = true): CourseSession {
  const extracted = extractMaterials(raw.materials);
  const available_materials: AvailableCourseMaterials = {
    slides: typeof raw.has_slides === 'boolean' ? raw.has_slides : Boolean(extracted.slides),
    video: typeof raw.has_video === 'boolean' ? raw.has_video : Boolean(extracted.video),
    notes: typeof raw.has_notes === 'boolean' ? raw.has_notes : Boolean(extracted.notes),
    notebook: typeof raw.has_notebook === 'boolean' ? raw.has_notebook : Boolean(extracted.notebook),
  };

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
    materials: allowMaterials ? extracted : {},
    available_materials,
  };
}

function resolveProtectedSlidesUrl(raw: any): string | null {
  const rel = raw.course_protected_resources;
  const protectedUrl = Array.isArray(rel)
    ? rel[0]?.slides_url
    : rel && typeof rel === 'object'
      ? rel.slides_url
      : null;

  const candidate =
    typeof protectedUrl === 'string' && protectedUrl.trim()
      ? protectedUrl.trim()
      : typeof raw.slides_url === 'string' && raw.slides_url.trim()
        ? raw.slides_url.trim()
        : null;

  return candidate;
}

export function normalizeCourse(raw: any, options?: { hasAccess?: boolean }): Course {
  const access_mode: CourseAccessMode = raw.access_mode === 'restricted' ? 'restricted' : 'public';
  const has_access = options?.hasAccess ?? access_mode === 'public';

  const sessions = Array.isArray(raw.course_sessions)
    ? raw.course_sessions
        .map((s: any) => normalizeSession(s, has_access))
        .sort((a: CourseSession, b: CourseSession) => a.session_number - b.session_number)
    : [];

  return {
    id: raw.id,
    slug: raw.slug,
    title: raw.title,
    short_title: raw.short_title,
    partner: raw.partner ?? null,
    kind: raw.kind ?? 'Mini-course',
    status: (raw.status as CourseStatus) ?? 'upcoming',
    access_mode,
    has_access,
    description: raw.description ?? '',
    audience: raw.audience ?? '',
    format: raw.format ?? '',
    when_label: raw.when_label ?? '',
    ran_label: raw.ran_label ?? '',
    cover_image: raw.cover_image ?? null,
    cover_alt: raw.cover_alt ?? null,
    slides_url: has_access ? resolveProtectedSlidesUrl(raw) : null,
    announcement_url: raw.announcement_url ?? null,
    announcement_title: raw.announcement_title ?? null,
    created_at: raw.created_at,
    updated_at: raw.updated_at,
    sessions,
  };
}

const COURSE_WITH_RESOURCES_SELECT =
  'id, slug, title, short_title, partner, kind, status, access_mode, description, audience, format, when_label, ran_label, cover_image, cover_alt, slides_url, announcement_url, announcement_title, created_at, updated_at, course_protected_resources(slides_url), course_sessions(id, course_id, session_number, title, goal, topics, session_date, pillar, tools, topic_groups, materials)';

const COURSE_METADATA_SELECT =
  'id, slug, title, short_title, partner, kind, status, access_mode, description, audience, format, when_label, ran_label, cover_image, cover_alt, slides_url, announcement_url, announcement_title, created_at, updated_at';

export interface ViewerContext {
  userId: string | null;
  email: string | null;
  isAdmin: boolean;
}

export const getCurrentCourseViewer = cache(async (): Promise<ViewerContext> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { userId: null, email: null, isAdmin: false };
  }

  const dbClient = hasSupabaseAdminEnv() ? createAdminClient() : supabase;
  const { data: profile } = (await dbClient
    .from('users')
    .select('role, email')
    .eq('id', user.id)
    .maybeSingle()) as { data: { role?: string; email?: string | null } | null };

  const rawEmail = user.email ?? profile?.email ?? '';
  const email = rawEmail ? normalizeCourseEmail(rawEmail) : null;

  return {
    userId: user.id,
    email,
    isAdmin: profile?.role === 'admin',
  };
});

async function loadAuthorizedCourseIds(courseIds: string[], viewer: ViewerContext): Promise<Set<string>> {
  const authorized = new Set<string>();
  if (courseIds.length === 0 || !viewer.userId) return authorized;
  if (viewer.isAdmin) {
    courseIds.forEach((id) => authorized.add(id));
    return authorized;
  }
  if (!viewer.email) return authorized;

  if (hasSupabaseAdminEnv()) {
    const admin = createAdminClient();
    const { data } = await (admin as any)
      .from('course_authorized_users')
      .select('course_id')
      .in('course_id', courseIds)
      .eq('email', viewer.email);

    for (const row of (data ?? []) as { course_id: string }[]) {
      authorized.add(row.course_id);
    }
    return authorized;
  }

  // Fallback when service role key is not configured: verify per-course via SECURITY DEFINER RPC
  const supabase = await createClient();
  const checks = await Promise.all(
    courseIds.map(async (id) => {
      const { data } = await (supabase as any).rpc('has_course_access', { p_course_id: id });
      return data === true ? id : null;
    })
  );
  for (const id of checks) {
    if (id) authorized.add(id);
  }
  return authorized;
}

const COURSE_LEGACY_SELECT =
  'id, slug, title, short_title, partner, kind, status, description, audience, format, when_label, ran_label, cover_image, cover_alt, slides_url, announcement_url, announcement_title, created_at, updated_at, course_sessions(id, course_id, session_number, title, goal, topics, session_date, pillar, tools, topic_groups, materials)';

function isMissingMigrationSchemaError(error: any): boolean {
  const code = String(error?.code ?? '');
  const msg = String(error?.message ?? '');
  return (
    code === '42703' ||
    code === 'PGRST200' ||
    msg.includes('access_mode') ||
    msg.includes('course_protected_resources')
  );
}

async function fetchCoursesWithFallback(slug?: string): Promise<Course[]> {
  const viewer = await getCurrentCourseViewer();

  if (hasSupabaseAdminEnv()) {
    const admin = createAdminClient();
    let query = (admin as any)
      .from('courses')
      .select(COURSE_WITH_RESOURCES_SELECT)
      .is('deleted_at', null);

    if (slug) {
      query = query.eq('slug', slug);
    } else {
      query = query.order('created_at', { ascending: false });
    }

    let { data, error } = await query;
    if (error && isMissingMigrationSchemaError(error)) {
      let legacyQuery = (admin as any)
        .from('courses')
        .select(COURSE_LEGACY_SELECT)
        .is('deleted_at', null);
      legacyQuery = slug
        ? legacyQuery.eq('slug', slug)
        : legacyQuery.order('created_at', { ascending: false });
      const legacyRes = await legacyQuery;
      data = legacyRes.data;
      error = legacyRes.error;
    }

    if (error || !data) return [];

    const rows = data as any[];
    const restrictedIds = rows
      .filter((r) => r.access_mode === 'restricted')
      .map((r) => r.id as string);
    const authorizedIds = await loadAuthorizedCourseIds(restrictedIds, viewer);

    return rows.map((raw) => {
      const isPublic = raw.access_mode !== 'restricted';
      const hasAccess = isPublic || viewer.isAdmin || authorizedIds.has(raw.id);
      return normalizeCourse(raw, { hasAccess });
    });
  }

  // Fallback when service role key is absent: rely on RLS + get_course_sessions_toc RPC
  const supabase = await createClient();
  let metaQuery = (supabase as any)
    .from('courses')
    .select(COURSE_METADATA_SELECT)
    .is('deleted_at', null);

  if (slug) {
    metaQuery = metaQuery.eq('slug', slug);
  } else {
    metaQuery = metaQuery.order('created_at', { ascending: false });
  }

  let { data: courseRows, error: metaError } = await metaQuery;
  if (metaError && isMissingMigrationSchemaError(metaError)) {
    const legacySelect = COURSE_METADATA_SELECT.replace(', access_mode', '');
    let legacyMetaQuery = (supabase as any)
      .from('courses')
      .select(legacySelect)
      .is('deleted_at', null);
    legacyMetaQuery = slug
      ? legacyMetaQuery.eq('slug', slug)
      : legacyMetaQuery.order('created_at', { ascending: false });
    const legacyRes = await legacyMetaQuery;
    courseRows = legacyRes.data;
    metaError = legacyRes.error;
  }
  if (metaError || !courseRows || courseRows.length === 0) return [];

  const rows = courseRows as any[];
  const courseIds = rows.map((r) => r.id as string);
  const restrictedIds = rows.filter((r) => r.access_mode === 'restricted').map((r) => r.id as string);
  const authorizedIds = await loadAuthorizedCourseIds(restrictedIds, viewer);

  const authorizedCourseIds = rows
    .filter((r) => r.access_mode !== 'restricted' || viewer.isAdmin || authorizedIds.has(r.id))
    .map((r) => r.id as string);

  const tocPromise = (supabase as any).rpc('get_course_sessions_toc', {
    p_course_id: slug ? rows[0].id : null,
  });

  const sessionsPromise =
    authorizedCourseIds.length > 0
      ? (supabase as any)
          .from('course_sessions')
          .select('id, course_id, session_number, title, goal, topics, session_date, pillar, tools, topic_groups, materials')
          .in('course_id', authorizedCourseIds)
      : Promise.resolve({ data: [] });

  const protectedPromise =
    authorizedCourseIds.length > 0
      ? (supabase as any)
          .from('course_protected_resources')
          .select('course_id, slides_url')
          .in('course_id', authorizedCourseIds)
      : Promise.resolve({ data: [] });

  const [tocRes, sessionsRes, protectedRes] = await Promise.all([
    tocPromise,
    sessionsPromise,
    protectedPromise,
  ]);

  const tocByCourse = new Map<string, any[]>();
  for (const row of (tocRes?.data ?? []) as any[]) {
    if (!courseIds.includes(row.course_id)) continue;
    const arr = tocByCourse.get(row.course_id) ?? [];
    arr.push(row);
    tocByCourse.set(row.course_id, arr);
  }

  const sessionsByCourse = new Map<string, any[]>();
  for (const row of (sessionsRes?.data ?? []) as any[]) {
    const arr = sessionsByCourse.get(row.course_id) ?? [];
    arr.push(row);
    sessionsByCourse.set(row.course_id, arr);
  }

  const protectedByCourse = new Map<string, string | null>();
  for (const row of (protectedRes?.data ?? []) as any[]) {
    protectedByCourse.set(row.course_id, row.slides_url ?? null);
  }

  return rows.map((raw) => {
    const hasAccess = raw.access_mode !== 'restricted' || viewer.isAdmin || authorizedIds.has(raw.id);
    const fullSessions = hasAccess ? sessionsByCourse.get(raw.id) : undefined;
    const tocSessions = tocByCourse.get(raw.id) ?? [];
    const slidesUrl = hasAccess ? protectedByCourse.get(raw.id) ?? raw.slides_url ?? null : null;

    return normalizeCourse(
      {
        ...raw,
        slides_url: slidesUrl,
        course_sessions: fullSessions && fullSessions.length > 0 ? fullSessions : tocSessions,
      },
      { hasAccess }
    );
  });
}

/**
 * All non-deleted courses with viewer-scoped authorization.
 * Restricted courses have all material URLs and `slides_url` stripped server-side
 * unless the signed-in viewer is authorized or an admin.
 */
export const getCourses = cache(async (): Promise<Course[]> => {
  return fetchCoursesWithFallback();
});

/**
 * Single course by slug with viewer-scoped authorization (deduplicated per request).
 * Never exposes restricted URLs to unauthorized viewers.
 */
export const getCourseBySlug = cache(async (slug: string): Promise<Course | null> => {
  const list = await fetchCoursesWithFallback(slug);
  return list[0] ?? null;
});

/** Admin-only course loader including authorized user emails. */
export async function getAdminCourses(): Promise<AdminCourse[]> {
  const viewer = await getCurrentCourseViewer();
  if (!viewer.userId || !viewer.isAdmin) return [];

  const supabase = await createClient();
  let { data, error } = await (supabase as any)
    .from('courses')
    .select(`${COURSE_WITH_RESOURCES_SELECT}, course_authorized_users(email)`)
    .is('deleted_at', null)
    .order('created_at', { ascending: false });

  if (error && isMissingMigrationSchemaError(error)) {
    const legacyRes = await (supabase as any)
      .from('courses')
      .select(COURSE_LEGACY_SELECT)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });
    data = legacyRes.data;
  }

  return ((data ?? []) as any[]).map((raw) => {
    const course = normalizeCourse(raw, { hasAccess: true });
    const authorized_emails = Array.isArray(raw.course_authorized_users)
      ? raw.course_authorized_users
          .map((u: any) => (typeof u?.email === 'string' ? normalizeCourseEmail(u.email) : ''))
          .filter(Boolean)
          .sort()
      : [];
    return { ...course, authorized_emails };
  });
}

export async function getAdminCourseById(id: string): Promise<AdminCourse | null> {
  const viewer = await getCurrentCourseViewer();
  if (!viewer.userId || !viewer.isAdmin) return null;

  const supabase = await createClient();
  let { data, error } = await (supabase as any)
    .from('courses')
    .select(`${COURSE_WITH_RESOURCES_SELECT}, course_authorized_users(email)`)
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle();

  if (error && isMissingMigrationSchemaError(error)) {
    const legacyRes = await (supabase as any)
      .from('courses')
      .select(COURSE_LEGACY_SELECT)
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();
    data = legacyRes.data;
  }

  if (!data) return null;

  const course = normalizeCourse(data, { hasAccess: true });
  const authorized_emails = Array.isArray((data as any).course_authorized_users)
    ? (data as any).course_authorized_users
        .map((u: any) => (typeof u?.email === 'string' ? normalizeCourseEmail(u.email) : ''))
        .filter(Boolean)
        .sort()
    : [];

  return { ...course, authorized_emails };
}
