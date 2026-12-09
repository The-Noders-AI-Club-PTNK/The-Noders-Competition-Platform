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

export interface AvailableCourseMaterials {
  slides: boolean;
  video: boolean;
  notes: boolean;
  notebook: boolean;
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
  available_materials: AvailableCourseMaterials;
}

export type CourseStatus = 'upcoming' | 'open' | 'ended';
export type CourseAccessMode = 'public' | 'restricted';

export interface Course {
  id: string;
  slug: string;
  title: string;
  short_title: string;
  partner: string | null;
  kind: string;
  status: CourseStatus;
  access_mode: CourseAccessMode;
  has_access: boolean;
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

export interface AdminCourse extends Course {
  authorized_emails: string[];
}

export const COURSE_TAG = 'courses';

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
