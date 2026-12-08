-- ============================================================================
-- 024: HARDEN SUBMISSIONS, QUOTAS, RLS POLICIES & SCORING TRIGGERS
-- ============================================================================
-- Fixes:
-- 1. Restore team member SELECT access on `submissions` (pending/invalid rows).
-- 2. Prevent direct client INSERT score spoofing and expired-contest inserts.
-- 3. Prevent registration inserts after competition has ended.
-- 4. Unify daily quota triggers to Vietnam midnight (Asia/Ho_Chi_Minh, UTC+7),
--    count valid+pending under advisory locks, and enforce practice quotas.
-- 5. Serialize `is_best_score` trigger updates under advisory locks.
-- 6. Widen `score` column to NUMERIC(18, 6) to avoid regression overflow.
-- 7. Count only valid solvers in `practice_problem_submission_counts`.
-- 8. Enforce bucket size/MIME limits on `submissions` and `answer-keys`.
-- ============================================================================

-- ============================================================================
-- 1. HELPER FUNCTIONS
-- ============================================================================

-- Return midnight of the current Vietnam day (UTC+7) as TIMESTAMPTZ
CREATE OR REPLACE FUNCTION public.vn_day_start_utc()
RETURNS TIMESTAMPTZ AS $$
  SELECT ((NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh';
$$ LANGUAGE sql STABLE;

-- Harden get_competition_phase to handle soft-deleted or missing competitions
CREATE OR REPLACE FUNCTION public.get_competition_phase(comp_id UUID)
RETURNS TEXT AS $$
DECLARE
  comp competitions%ROWTYPE;
  now_time TIMESTAMPTZ := NOW();
BEGIN
  SELECT * INTO comp
  FROM public.competitions
  WHERE id = comp_id AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RETURN 'ended';
  END IF;

  IF now_time < comp.registration_start THEN
    RETURN 'upcoming';
  ELSIF now_time >= comp.registration_start AND now_time < comp.registration_end THEN
    RETURN 'registration';
  ELSIF now_time >= comp.public_test_start AND now_time < comp.public_test_end THEN
    RETURN 'public_test';
  ELSIF comp.competition_type = '4-phase'
    AND comp.private_test_start IS NOT NULL
    AND comp.private_test_end IS NOT NULL
    AND now_time >= comp.private_test_start
    AND now_time < comp.private_test_end THEN
    RETURN 'private_test';
  ELSE
    RETURN 'ended';
  END IF;
END;
$$ LANGUAGE plpgsql STABLE;

-- ============================================================================
-- 2. WIDEN SCORE COLUMNS (PREVENT REGRESSION OVERFLOW)
-- ============================================================================

-- Drop triggers referencing `score` before altering column type; recreated in Section 5.
DROP TRIGGER IF EXISTS trigger_update_best_score ON public.submissions;
DROP TRIGGER IF EXISTS trigger_update_practice_best_score ON public.practice_submissions;

ALTER TABLE public.submissions
  ALTER COLUMN score TYPE NUMERIC(18, 6);

ALTER TABLE public.practice_submissions
  ALTER COLUMN score TYPE NUMERIC(18, 6);

-- ============================================================================
-- 3. FIX & HARDEN RLS POLICIES
-- ============================================================================

-- 3a. Submissions SELECT: restore team member visibility for pending/invalid rows
DROP POLICY IF EXISTS "Public can view submissions for leaderboard" ON public.submissions;
DROP POLICY IF EXISTS "Users can view own submissions" ON public.submissions;

CREATE POLICY "Public can view submissions for leaderboard"
ON public.submissions
FOR SELECT
USING (
  (auth.uid() = user_id)
  OR (
    team_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE tm.team_id = submissions.team_id
        AND tm.user_id = auth.uid()
    )
  )
  OR (validation_status = 'valid')
);

-- 3b. Submissions INSERT: enforce pending status, null score, active phase, and matching phase
DROP POLICY IF EXISTS "Approved users can submit" ON public.submissions;

CREATE POLICY "Approved users can submit"
ON public.submissions
FOR INSERT
TO authenticated
WITH CHECK (
  submitted_by = auth.uid()
  AND validation_status = 'pending'
  AND score IS NULL
  AND is_best_score = FALSE
  AND processed_at IS NULL
  AND (
    (phase = 'public' AND public.get_competition_phase(competition_id) = 'public_test')
    OR
    (phase = 'private' AND public.get_competition_phase(competition_id) = 'private_test')
  )
  AND (
    (
      submissions.user_id = auth.uid()
      AND submissions.team_id IS NULL
      AND EXISTS (
        SELECT 1 FROM public.registrations r
        WHERE r.user_id = auth.uid()
          AND r.competition_id = submissions.competition_id
          AND r.status = 'approved'
      )
    )
    OR
    (
      submissions.user_id IS NULL
      AND submissions.team_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.team_members tm
        JOIN public.registrations r
          ON r.team_id = tm.team_id
         AND r.competition_id = submissions.competition_id
        WHERE tm.user_id = auth.uid()
          AND tm.team_id = submissions.team_id
          AND r.status = 'approved'
      )
    )
  )
);

-- 3c. Practice submissions INSERT: enforce pending status, null score, and non-deleted problem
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
  AND EXISTS (
    SELECT 1 FROM public.practice_problems p
    WHERE p.id = practice_submissions.problem_id
      AND p.deleted_at IS NULL
  )
);

-- 3d. Registrations INSERT: enforce pending status and non-ended competition
DROP POLICY IF EXISTS "Users can create registrations" ON public.registrations;

CREATE POLICY "Users can create registrations"
ON public.registrations
FOR INSERT
TO authenticated
WITH CHECK (
  status = 'pending'
  AND public.get_competition_phase(competition_id) != 'ended'
  AND (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.teams t
      WHERE t.id = team_id AND t.leader_id = auth.uid()
    )
  )
);

-- ============================================================================
-- 4. QUOTA ENFORCEMENT TRIGGERS (VN MIDNIGHT + ADVISORY LOCKS)
-- ============================================================================

DROP TRIGGER IF EXISTS trigger_check_quota ON public.submissions;
DROP TRIGGER IF EXISTS trigger_enforce_competition_quota ON public.submissions;
DROP TRIGGER IF EXISTS trigger_enforce_practice_quota ON public.practice_submissions;
DROP FUNCTION IF EXISTS public.check_submission_quota();
DROP FUNCTION IF EXISTS public.validate_submission_limits();

CREATE OR REPLACE FUNCTION public.enforce_competition_submission_quota()
RETURNS TRIGGER AS $$
DECLARE
  comp RECORD;
  daily_count INTEGER;
  total_count INTEGER;
  day_start TIMESTAMPTZ := public.vn_day_start_utc();
  lock_key TEXT;
BEGIN
  -- On UPDATE, only re-check if an invalid row is being transitioned back to pending/valid.
  -- Rows transitioning pending -> valid were already counted at INSERT time.
  IF TG_OP = 'UPDATE' THEN
    IF NOT (NEW.validation_status IN ('valid', 'pending') AND OLD.validation_status = 'invalid') THEN
      RETURN NEW;
    END IF;
  ELSIF NEW.validation_status NOT IN ('valid', 'pending') THEN
    RETURN NEW;
  END IF;

  lock_key := 'comp_quota:' || NEW.competition_id::text || ':' || COALESCE(NEW.user_id::text, NEW.team_id::text);
  PERFORM pg_advisory_xact_lock(hashtext(lock_key));

  SELECT daily_submission_limit, total_submission_limit
  INTO comp
  FROM public.competitions
  WHERE id = NEW.competition_id AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Competition not found';
  END IF;

  IF NEW.user_id IS NOT NULL THEN
    SELECT COUNT(*) INTO daily_count
    FROM public.submissions
    WHERE competition_id = NEW.competition_id
      AND user_id = NEW.user_id
      AND id != NEW.id
      AND validation_status IN ('valid', 'pending')
      AND submitted_at >= day_start;

    SELECT COUNT(*) INTO total_count
    FROM public.submissions
    WHERE competition_id = NEW.competition_id
      AND user_id = NEW.user_id
      AND id != NEW.id
      AND validation_status IN ('valid', 'pending');
  ELSE
    SELECT COUNT(*) INTO daily_count
    FROM public.submissions
    WHERE competition_id = NEW.competition_id
      AND team_id = NEW.team_id
      AND id != NEW.id
      AND validation_status IN ('valid', 'pending')
      AND submitted_at >= day_start;

    SELECT COUNT(*) INTO total_count
    FROM public.submissions
    WHERE competition_id = NEW.competition_id
      AND team_id = NEW.team_id
      AND id != NEW.id
      AND validation_status IN ('valid', 'pending');
  END IF;

  IF daily_count >= comp.daily_submission_limit THEN
    RAISE EXCEPTION 'Daily submission limit (%) exceeded', comp.daily_submission_limit;
  END IF;

  IF comp.total_submission_limit > 0 AND total_count >= comp.total_submission_limit THEN
    RAISE EXCEPTION 'Total submission limit (%) exceeded', comp.total_submission_limit;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_enforce_competition_quota
  BEFORE INSERT OR UPDATE OF validation_status ON public.submissions
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_competition_submission_quota();

CREATE OR REPLACE FUNCTION public.enforce_practice_submission_quota()
RETURNS TRIGGER AS $$
DECLARE
  prob RECORD;
  daily_count INTEGER;
  total_count INTEGER;
  day_start TIMESTAMPTZ := public.vn_day_start_utc();
  lock_key TEXT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NOT (NEW.validation_status IN ('valid', 'pending') AND OLD.validation_status = 'invalid') THEN
      RETURN NEW;
    END IF;
  ELSIF NEW.validation_status NOT IN ('valid', 'pending') THEN
    RETURN NEW;
  END IF;

  lock_key := 'practice_quota:' || NEW.problem_id::text || ':' || NEW.user_id::text;
  PERFORM pg_advisory_xact_lock(hashtext(lock_key));

  SELECT daily_submission_limit, total_submission_limit
  INTO prob
  FROM public.practice_problems
  WHERE id = NEW.problem_id AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Practice problem not found';
  END IF;

  SELECT COUNT(*) INTO daily_count
  FROM public.practice_submissions
  WHERE problem_id = NEW.problem_id
    AND user_id = NEW.user_id
    AND id != NEW.id
    AND validation_status IN ('valid', 'pending')
    AND submitted_at >= day_start;

  IF daily_count >= prob.daily_submission_limit THEN
    RAISE EXCEPTION 'Daily submission limit (%) exceeded', prob.daily_submission_limit;
  END IF;

  IF prob.total_submission_limit > 0 THEN
    SELECT COUNT(*) INTO total_count
    FROM public.practice_submissions
    WHERE problem_id = NEW.problem_id
      AND user_id = NEW.user_id
      AND id != NEW.id
      AND validation_status IN ('valid', 'pending');

    IF total_count >= prob.total_submission_limit THEN
      RAISE EXCEPTION 'Total submission limit (%) exceeded', prob.total_submission_limit;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_enforce_practice_quota
  BEFORE INSERT OR UPDATE OF validation_status ON public.practice_submissions
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_practice_submission_quota();

-- ============================================================================
-- 5. SERIALIZE BEST-SCORE TRIGGERS WITH ADVISORY LOCKS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.update_best_score()
RETURNS TRIGGER AS $$
DECLARE
  comp_metric TEXT;
  is_higher_better BOOLEAN;
  best_submission_id UUID;
  lock_key TEXT;
BEGIN
  lock_key := 'comp_best:' || NEW.competition_id::text || ':' || NEW.phase || ':' || COALESCE(NEW.user_id::text, NEW.team_id::text);
  PERFORM pg_advisory_xact_lock(hashtext(lock_key));

  SELECT scoring_metric INTO comp_metric
  FROM public.competitions
  WHERE id = NEW.competition_id;

  is_higher_better := CASE
    WHEN comp_metric IN ('f1_score', 'accuracy', 'precision', 'recall') THEN TRUE
    WHEN comp_metric IN ('mae', 'rmse') THEN FALSE
    ELSE TRUE
  END;

  IF NEW.user_id IS NOT NULL THEN
    UPDATE public.submissions
    SET is_best_score = FALSE
    WHERE competition_id = NEW.competition_id
      AND phase = NEW.phase
      AND user_id = NEW.user_id
      AND is_best_score = TRUE;

    IF is_higher_better THEN
      SELECT id INTO best_submission_id
      FROM public.submissions
      WHERE competition_id = NEW.competition_id
        AND phase = NEW.phase
        AND user_id = NEW.user_id
        AND validation_status = 'valid'
        AND score IS NOT NULL
      ORDER BY score DESC NULLS LAST, submitted_at ASC
      LIMIT 1;
    ELSE
      SELECT id INTO best_submission_id
      FROM public.submissions
      WHERE competition_id = NEW.competition_id
        AND phase = NEW.phase
        AND user_id = NEW.user_id
        AND validation_status = 'valid'
        AND score IS NOT NULL
      ORDER BY score ASC NULLS LAST, submitted_at ASC
      LIMIT 1;
    END IF;
  ELSE
    UPDATE public.submissions
    SET is_best_score = FALSE
    WHERE competition_id = NEW.competition_id
      AND phase = NEW.phase
      AND team_id = NEW.team_id
      AND is_best_score = TRUE;

    IF is_higher_better THEN
      SELECT id INTO best_submission_id
      FROM public.submissions
      WHERE competition_id = NEW.competition_id
        AND phase = NEW.phase
        AND team_id = NEW.team_id
        AND validation_status = 'valid'
        AND score IS NOT NULL
      ORDER BY score DESC NULLS LAST, submitted_at ASC
      LIMIT 1;
    ELSE
      SELECT id INTO best_submission_id
      FROM public.submissions
      WHERE competition_id = NEW.competition_id
        AND phase = NEW.phase
        AND team_id = NEW.team_id
        AND validation_status = 'valid'
        AND score IS NOT NULL
      ORDER BY score ASC NULLS LAST, submitted_at ASC
      LIMIT 1;
    END IF;
  END IF;

  IF best_submission_id IS NOT NULL THEN
    UPDATE public.submissions
    SET is_best_score = TRUE
    WHERE id = best_submission_id;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION public.update_practice_best_score()
RETURNS TRIGGER AS $$
DECLARE
  prob_metric TEXT;
  is_higher_better BOOLEAN;
  best_submission_id UUID;
  lock_key TEXT;
BEGIN
  lock_key := 'practice_best:' || NEW.problem_id::text || ':' || NEW.user_id::text;
  PERFORM pg_advisory_xact_lock(hashtext(lock_key));

  SELECT scoring_metric INTO prob_metric
  FROM public.practice_problems
  WHERE id = NEW.problem_id;

  is_higher_better := CASE
    WHEN prob_metric IN ('f1_score', 'accuracy', 'precision', 'recall') THEN TRUE
    WHEN prob_metric IN ('mae', 'rmse') THEN FALSE
    ELSE TRUE
  END;

  UPDATE public.practice_submissions
  SET is_best_score = FALSE
  WHERE problem_id = NEW.problem_id
    AND user_id = NEW.user_id
    AND is_best_score = TRUE;

  IF is_higher_better THEN
    SELECT id INTO best_submission_id
    FROM public.practice_submissions
    WHERE problem_id = NEW.problem_id
      AND user_id = NEW.user_id
      AND validation_status = 'valid'
      AND score IS NOT NULL
    ORDER BY score DESC NULLS LAST, submitted_at ASC
    LIMIT 1;
  ELSE
    SELECT id INTO best_submission_id
    FROM public.practice_submissions
    WHERE problem_id = NEW.problem_id
      AND user_id = NEW.user_id
      AND validation_status = 'valid'
      AND score IS NOT NULL
    ORDER BY score ASC NULLS LAST, submitted_at ASC
    LIMIT 1;
  END IF;

  IF best_submission_id IS NOT NULL THEN
    UPDATE public.practice_submissions
    SET is_best_score = TRUE
    WHERE id = best_submission_id;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_best_score
  AFTER INSERT OR UPDATE OF score ON public.submissions
  FOR EACH ROW
  WHEN (NEW.validation_status = 'valid')
  EXECUTE FUNCTION public.update_best_score();

CREATE TRIGGER trigger_update_practice_best_score
  AFTER INSERT OR UPDATE OF score ON public.practice_submissions
  FOR EACH ROW
  WHEN (NEW.validation_status = 'valid')
  EXECUTE FUNCTION public.update_practice_best_score();

-- ============================================================================
-- 6. FIX PRACTICE COUNTS VIEW (COUNT VALID SOLVERS FOR PARTICIPANT_COUNT)
-- ============================================================================

CREATE OR REPLACE VIEW public.practice_problem_submission_counts AS
SELECT
  problem_id,
  COUNT(DISTINCT user_id) FILTER (WHERE validation_status = 'valid') AS participant_count,
  COUNT(*) FILTER (WHERE validation_status = 'valid')                AS valid_submission_count,
  COUNT(*)                                                           AS total_submission_count
FROM public.practice_submissions
GROUP BY problem_id;

GRANT SELECT ON public.practice_problem_submission_counts TO authenticated, anon;

-- ============================================================================
-- 7. ENFORCE STORAGE BUCKET SIZE & MIME LIMITS
-- ============================================================================

UPDATE storage.buckets
SET
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['text/csv']
WHERE id IN ('submissions', 'answer-keys');

-- ============================================================================
-- END OF MIGRATION 024
-- ============================================================================
