-- ============================================================================
-- 026: COURSE HOMEWORK (PRACTICE PROBLEMS ATTACHED TO A COURSE)
-- ============================================================================
-- A homework is a practice problem with a course attached:
--   course_id      - the course it belongs to (NULL = general practice)
--   session_number - the session it belongs to (NULL = whole course).
--                    Not a FK to course_sessions.id: saving a course deletes
--                    and re-inserts its sessions, so those ids change.
--   visibility     - 'public': everyone; 'course': only people with course access
-- After the course, switching visibility to 'public' opens the problem to
-- everyone and keeps its link, submissions and leaderboard.
-- ============================================================================

-- ============================================================================
-- 1. COLUMNS
-- ============================================================================

ALTER TABLE public.practice_problems
  ADD COLUMN IF NOT EXISTS course_id UUID REFERENCES public.courses(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS session_number INTEGER,
  ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'public';

ALTER TABLE public.practice_problems DROP CONSTRAINT IF EXISTS practice_problems_visibility_check;
ALTER TABLE public.practice_problems ADD CONSTRAINT practice_problems_visibility_check
  CHECK (visibility = 'public' OR (visibility = 'course' AND course_id IS NOT NULL));

ALTER TABLE public.practice_problems DROP CONSTRAINT IF EXISTS practice_problems_session_check;
ALTER TABLE public.practice_problems ADD CONSTRAINT practice_problems_session_check
  CHECK (session_number IS NULL OR (session_number > 0 AND course_id IS NOT NULL));

CREATE INDEX IF NOT EXISTS idx_practice_problems_course
  ON public.practice_problems(course_id, session_number);

-- ============================================================================
-- 2. ACCESS HELPER
-- ============================================================================

CREATE OR REPLACE FUNCTION public.can_view_practice_problem(p_problem_id UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.practice_problems p
    WHERE p.id = p_problem_id
      AND p.deleted_at IS NULL
      AND (p.visibility = 'public' OR public.has_course_access(p.course_id))
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.can_view_practice_problem(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_view_practice_problem(UUID) TO anon, authenticated, service_role;

-- ============================================================================
-- 3. POLICIES
-- ============================================================================

DROP POLICY IF EXISTS "Anyone can view practice problems" ON public.practice_problems;
CREATE POLICY "Anyone can view practice problems"
ON public.practice_problems FOR SELECT
USING (
  deleted_at IS NULL
  AND (visibility = 'public' OR public.has_course_access(course_id))
);

DROP POLICY IF EXISTS "Anyone can view practice problem tags" ON public.practice_problem_tags;
CREATE POLICY "Anyone can view practice problem tags"
ON public.practice_problem_tags FOR SELECT
USING (public.can_view_practice_problem(problem_id));

DROP POLICY IF EXISTS "Public can view practice leaderboard" ON public.practice_submissions;
CREATE POLICY "Public can view practice leaderboard"
ON public.practice_submissions FOR SELECT
USING (is_best_score = TRUE AND public.can_view_practice_problem(problem_id));

-- Same checks as migration 024, plus access to the problem
DROP POLICY IF EXISTS "Authenticated users can submit to practice" ON public.practice_submissions;
CREATE POLICY "Authenticated users can submit to practice"
ON public.practice_submissions
FOR INSERT
TO authenticated
WITH CHECK (
  user_id = auth.uid()
  AND validation_status = 'pending'
  AND score IS NULL
  AND is_best_score = FALSE
  AND processed_at IS NULL
  AND public.can_view_practice_problem(problem_id)
);

-- ============================================================================
-- 4. COUNTS VIEW (runs as its owner, so it needs the access check itself)
-- ============================================================================

CREATE OR REPLACE VIEW public.practice_problem_submission_counts AS
SELECT
  problem_id,
  COUNT(DISTINCT user_id) FILTER (WHERE validation_status = 'valid') AS participant_count,
  COUNT(*) FILTER (WHERE validation_status = 'valid')                AS valid_submission_count,
  COUNT(*)                                                           AS total_submission_count
FROM public.practice_submissions
WHERE public.can_view_practice_problem(problem_id)
GROUP BY problem_id;

GRANT SELECT ON public.practice_problem_submission_counts TO authenticated, anon;

-- ============================================================================
-- END OF MIGRATION 026
-- ============================================================================
