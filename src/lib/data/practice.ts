import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createPublicClient } from '@/lib/supabase/public';
import { createClient } from '@/lib/supabase/server';
import { higherIsBetter } from '@/lib/leaderboard';
import { domainFromTags, type Domain } from '@/lib/ui/phase';

export interface PracticeTagLite {
  id: string;
  name: string;
  slug: string;
}

export interface PracticeCourseLite {
  id: string;
  title: string;
  slug: string;
}

export interface PracticeSummary {
  id: string;
  title: string;
  description: string;
  scoring_metric: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced' | null;
  daily_submission_limit: number;
  created_at: string;
  tags: PracticeTagLite[];
  domain: Domain;
  solvers: number;
  validSubmissions: number;
  topScore: number | null;
  topHolder: string | null;
  yourBest: number | null;
  yourRank: number | null;
  /** Set when the problem belongs to a course. */
  course: PracticeCourseLite | null;
  sessionNumber: number | null;
  courseOnly: boolean;
}

export const PRACTICE_TAG = 'practice';

const SUMMARY_COLUMNS =
  'id, title, description, scoring_metric, difficulty, daily_submission_limit, created_at, course_id, session_number, visibility, courses(short_title, slug), practice_problem_tags(practice_tags(id, name, slug))';
const PROBLEM_COLUMNS =
  'id, title, description, problem_statement, scoring_metric, dataset_url, sample_submission_url, daily_submission_limit, total_submission_limit, max_file_size_mb, difficulty, course_id, session_number, visibility, courses(short_title, slug), practice_problem_tags(practice_tags(id, name, slug))';

/** The course a problem row belongs to, from its joined `courses` row. */
export function practiceCourse(row: any): PracticeCourseLite | null {
  const c = Array.isArray(row?.courses) ? row.courses[0] : row?.courses;
  return row?.course_id && c ? { id: row.course_id, title: c.short_title, slug: c.slug } : null;
}

// Public practice data (same for every visitor), cached for 60s; the viewer's
// own standing is derived from it per request. Course-only problems must never
// go through this shared cache.
const practiceRaw = unstable_cache(
  async () => {
    const supabase = createPublicClient();
    const [{ data: problems }, { data: counts }, { data: best }] = await Promise.all([
    supabase
      .from('practice_problems')
      .select(SUMMARY_COLUMNS)
      .is('deleted_at', null)
      .eq('visibility', 'public')
      .order('created_at', { ascending: false }),
    supabase.from('practice_problem_submission_counts').select('problem_id, participant_count, valid_submission_count'),
    supabase
      .from('practice_submissions')
      .select('problem_id, user_id, score, submitted_at, users(full_name)')
      .eq('is_best_score', true)
      .eq('validation_status', 'valid')
      .not('score', 'is', null),
    ]);
    return { problems: problems ?? [], counts: counts ?? [], best: best ?? [] };
  },
  ['practice-summaries-v2'],
  { revalidate: 60, tags: [PRACTICE_TAG] }
);

/** Every public practice problem, with board stats and (optionally) the viewer's standing. */
export async function getPracticeSummaries(_supabase?: SupabaseClient, userId?: string | null): Promise<PracticeSummary[]> {
  return summarize(await practiceRaw(), userId);
}

/**
 * Course-only problems the current viewer may open (RLS decides), read with
 * their own session on every request.
 */
export async function getCourseOnlySummaries(userId?: string | null, courseId?: string): Promise<PracticeSummary[]> {
  const supabase = (await createClient()) as any;
  let query = supabase.from('practice_problems').select(SUMMARY_COLUMNS).is('deleted_at', null).eq('visibility', 'course');
  if (courseId) query = query.eq('course_id', courseId);
  const { data: problems } = await query.order('created_at', { ascending: false });
  if (!problems?.length) return [];

  const ids = problems.map((p: any) => p.id);
  const [{ data: counts }, { data: best }] = await Promise.all([
    supabase.from('practice_problem_submission_counts').select('problem_id, participant_count, valid_submission_count').in('problem_id', ids),
    supabase
      .from('practice_submissions')
      .select('problem_id, user_id, score, submitted_at, users(full_name)')
      .in('problem_id', ids)
      .eq('is_best_score', true)
      .eq('validation_status', 'valid')
      .not('score', 'is', null),
  ]);
  return summarize({ problems, counts: counts ?? [], best: best ?? [] }, userId);
}

/** Homework of one course the viewer may open, by session, then oldest first. */
export async function getCourseHomework(courseId: string, userId?: string | null): Promise<PracticeSummary[]> {
  const [open, priv] = await Promise.all([getPracticeSummaries(undefined, userId), getCourseOnlySummaries(userId, courseId)]);
  return [...open.filter((p) => p.course?.id === courseId), ...priv].sort(
    (a, b) => (a.sessionNumber ?? Infinity) - (b.sessionNumber ?? Infinity) || a.created_at.localeCompare(b.created_at)
  );
}

function summarize({ problems, counts, best }: { problems: any[]; counts: any[]; best: any[] }, userId?: string | null): PracticeSummary[] {
  const countMap = new Map<string, { participant_count: number; valid_submission_count: number }>();
  for (const c of (counts ?? []) as { problem_id: string; participant_count: number; valid_submission_count: number }[]) {
    countMap.set(c.problem_id, c);
  }

  type BestRow = { problem_id: string; user_id: string; score: number; submitted_at: string; users: { full_name: string | null } | { full_name: string | null }[] | null };
  const byProblem = new Map<string, BestRow[]>();
  for (const r of (best ?? []) as BestRow[]) {
    const arr = byProblem.get(r.problem_id) ?? [];
    arr.push(r);
    byProblem.set(r.problem_id, arr);
  }

  return ((problems ?? []) as any[]).map((p) => {
    const tags: PracticeTagLite[] = (p.practice_problem_tags ?? []).map((pt: any) => pt.practice_tags).filter(Boolean);
    const entries = (byProblem.get(p.id) ?? []).slice();
    const hib = higherIsBetter(p.scoring_metric);
    entries.sort((a, b) => (a.score === b.score ? a.submitted_at.localeCompare(b.submitted_at) : hib ? b.score - a.score : a.score - b.score));
    const top = entries[0];
    const holder = top ? (Array.isArray(top.users) ? top.users[0]?.full_name : top.users?.full_name) ?? null : null;
    const yourIdx = userId ? entries.findIndex((e) => e.user_id === userId) : -1;
    const c = countMap.get(p.id);

    return {
      id: p.id,
      title: p.title,
      description: p.description ?? '',
      scoring_metric: p.scoring_metric,
      difficulty: p.difficulty,
      daily_submission_limit: p.daily_submission_limit,
      created_at: p.created_at,
      tags,
      domain: domainFromTags(tags),
      solvers: c?.participant_count ?? entries.length,
      validSubmissions: c?.valid_submission_count ?? 0,
      topScore: top?.score ?? null,
      topHolder: holder,
      yourBest: yourIdx >= 0 ? entries[yourIdx].score : null,
      yourRank: yourIdx >= 0 ? yourIdx + 1 : null,
      course: practiceCourse(p),
      sessionNumber: p.session_number ?? null,
      courseOnly: p.visibility === 'course',
    };
  });
}

/**
 * One practice problem by id, shared by generateMetadata and the page. Public
 * problems are cached; a course-only one is read with the viewer's session.
 */
export const getPracticeProblem = cache(async (id: string): Promise<Record<string, any> | null> => {
  const open = await getPublicProblem(id);
  if (open) return open;
  const { data } = await ((await createClient()) as any)
    .from('practice_problems')
    .select(PROBLEM_COLUMNS)
    .eq('id', id)
    .eq('visibility', 'course')
    .is('deleted_at', null)
    .maybeSingle();
  return data ?? null;
});

const getPublicProblem = (id: string) =>
  unstable_cache(
    async () => {
      const { data } = await createPublicClient()
        .from('practice_problems')
        .select(PROBLEM_COLUMNS)
        .eq('id', id)
        .eq('visibility', 'public')
        .is('deleted_at', null)
        .maybeSingle();
      return data as Record<string, any> | null;
    },
    ['practice-by-id-v2', id],
    { revalidate: 60, tags: [PRACTICE_TAG] }
  )();

async function readBoard(supabase: any, id: string, higherBetter: boolean) {
  const [{ data }, { data: counts }] = await Promise.all([
    supabase
      .from('practice_submissions')
      .select('user_id, score, submitted_at, users(full_name)')
      .eq('problem_id', id)
      .eq('is_best_score', true)
      .eq('validation_status', 'valid')
      .not('score', 'is', null)
      .order('score', { ascending: !higherBetter })
      .order('submitted_at', { ascending: true })
      .limit(100),
    supabase.from('practice_problem_submission_counts').select('participant_count, valid_submission_count').eq('problem_id', id).maybeSingle(),
  ]);
  return { rows: (data ?? []) as any[], counts: counts as { participant_count: number; valid_submission_count: number } | null };
}

/**
 * Top-100 board (best valid score per person) and counts for one problem.
 * Cached for 60s, except for course-only problems.
 */
export async function getPracticeBoard(id: string, higherBetter: boolean, courseOnly = false) {
  if (courseOnly) return readBoard(await createClient(), id, higherBetter);
  return unstable_cache(() => readBoard(createPublicClient(), id, higherBetter), ['practice-board-v1', id, String(higherBetter)], {
    revalidate: 60,
    tags: [PRACTICE_TAG],
  })();
}
