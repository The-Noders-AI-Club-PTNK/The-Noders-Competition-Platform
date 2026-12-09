-- ============================================================================
-- 025: COURSE-LEVEL ACCESS RESTRICTIONS & AUTHORIZED USERS
-- ============================================================================
-- Adds:
-- 1. `courses.access_mode` ('public' | 'restricted', default 'public').
-- 2. `course_authorized_users` table storing normalized emails granted access
--    to restricted courses (works before or after account registration).
-- 3. `course_protected_resources` table isolating `slides_url` behind RLS so
--    unauthorized users cannot read restricted course links via REST API.
-- 4. `has_course_access(course_id)` SECURITY DEFINER helper checking public
--    access, admin role, or case-insensitive verified user email membership.
-- 5. Hardened RLS on `course_sessions`, `course_protected_resources`, and
--    `course_authorized_users`.
-- 6. `get_course_sessions_toc(p_course_id)` SECURITY DEFINER RPC exposing only
--    non-sensitive Table of Contents metadata and boolean material flags.
-- ============================================================================

-- ============================================================================
-- 1. ADD access_mode TO courses
-- ============================================================================

ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS access_mode TEXT NOT NULL DEFAULT 'public'
  CHECK (access_mode IN ('public', 'restricted'));

CREATE INDEX IF NOT EXISTS idx_courses_access_mode
  ON public.courses(access_mode);

-- ============================================================================
-- 2. TABLE: course_authorized_users
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.course_authorized_users (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id  UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  email      TEXT NOT NULL CHECK (email = LOWER(TRIM(email)) AND email <> ''),
  added_by   UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_course_authorized_users_course_email
  ON public.course_authorized_users (course_id, LOWER(email));

CREATE INDEX IF NOT EXISTS idx_course_authorized_users_email_lower
  ON public.course_authorized_users (LOWER(email));

CREATE OR REPLACE FUNCTION public.normalize_course_authorized_email()
RETURNS TRIGGER AS $$
BEGIN
  NEW.email := LOWER(TRIM(COALESCE(NEW.email, '')));
  IF NEW.email = '' THEN
    RAISE EXCEPTION 'Authorized user email cannot be empty';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS normalize_course_authorized_users_email ON public.course_authorized_users;
CREATE TRIGGER normalize_course_authorized_users_email
  BEFORE INSERT OR UPDATE OF email ON public.course_authorized_users
  FOR EACH ROW
  EXECUTE FUNCTION public.normalize_course_authorized_email();

DROP TRIGGER IF EXISTS update_course_authorized_users_updated_at ON public.course_authorized_users;
CREATE TRIGGER update_course_authorized_users_updated_at
  BEFORE UPDATE ON public.course_authorized_users
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================================================
-- 3. TABLE: course_protected_resources (isolates slides_url behind RLS)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.course_protected_resources (
  course_id  UUID PRIMARY KEY REFERENCES public.courses(id) ON DELETE CASCADE,
  slides_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

DROP TRIGGER IF EXISTS update_course_protected_resources_updated_at ON public.course_protected_resources;
CREATE TRIGGER update_course_protected_resources_updated_at
  BEFORE UPDATE ON public.course_protected_resources
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Backfill any existing slides_url values into course_protected_resources
INSERT INTO public.course_protected_resources (course_id, slides_url)
SELECT id, slides_url
FROM public.courses
WHERE slides_url IS NOT NULL AND TRIM(slides_url) <> ''
ON CONFLICT (course_id) DO UPDATE
SET slides_url = COALESCE(NULLIF(TRIM(EXCLUDED.slides_url), ''), public.course_protected_resources.slides_url);

-- Ensure restricted courses never keep slides_url in the public-readable courses table
CREATE OR REPLACE FUNCTION public.sanitize_restricted_course_columns()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.access_mode = 'restricted' THEN
    NEW.slides_url := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS sanitize_restricted_course_columns_trigger ON public.courses;
CREATE TRIGGER sanitize_restricted_course_columns_trigger
  BEFORE INSERT OR UPDATE OF access_mode, slides_url ON public.courses
  FOR EACH ROW
  EXECUTE FUNCTION public.sanitize_restricted_course_columns();

-- Clear slides_url on any already-restricted courses just in case
UPDATE public.courses
SET slides_url = NULL
WHERE access_mode = 'restricted' AND slides_url IS NOT NULL;

-- ============================================================================
-- 4. HELPER FUNCTION: public.has_course_access(UUID)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.has_course_access(p_course_id UUID)
RETURNS BOOLEAN AS $$
DECLARE
  v_access_mode TEXT;
  v_user_email  TEXT;
BEGIN
  SELECT access_mode INTO v_access_mode
  FROM public.courses
  WHERE id = p_course_id
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  IF v_access_mode = 'public' THEN
    RETURN TRUE;
  END IF;

  IF auth.uid() IS NULL THEN
    RETURN FALSE;
  END IF;

  -- Admins always have access
  IF EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = auth.uid()
      AND u.role = 'admin'
  ) THEN
    RETURN TRUE;
  END IF;

  -- Match authenticated user's verified auth email case-insensitively
  SELECT LOWER(TRIM(au.email)) INTO v_user_email
  FROM auth.users au
  WHERE au.id = auth.uid();

  IF v_user_email IS NULL OR v_user_email = '' THEN
    RETURN FALSE;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.course_authorized_users cau
    WHERE cau.course_id = p_course_id
      AND LOWER(TRIM(cau.email)) = v_user_email
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, auth;

REVOKE ALL ON FUNCTION public.has_course_access(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_course_access(UUID) TO anon, authenticated;

-- ============================================================================
-- 5. SAFE TABLE-OF-CONTENTS RPC (ZERO MATERIAL URLs EXPOSED)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_course_sessions_toc(p_course_id UUID DEFAULT NULL)
RETURNS TABLE (
  id             UUID,
  course_id      UUID,
  session_number INTEGER,
  title          TEXT,
  goal           TEXT,
  topics         JSONB,
  session_date   TEXT,
  pillar         TEXT,
  tools          TEXT,
  topic_groups   JSONB,
  has_slides     BOOLEAN,
  has_video      BOOLEAN,
  has_notes      BOOLEAN,
  has_notebook   BOOLEAN
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    cs.id,
    cs.course_id,
    cs.session_number,
    cs.title,
    cs.goal,
    cs.topics,
    cs.session_date,
    cs.pillar,
    cs.tools,
    cs.topic_groups,
    COALESCE(NULLIF(TRIM(cs.materials->>'slides'), '') IS NOT NULL, FALSE)   AS has_slides,
    COALESCE(NULLIF(TRIM(cs.materials->>'video'), '') IS NOT NULL, FALSE)    AS has_video,
    COALESCE(NULLIF(TRIM(cs.materials->>'notes'), '') IS NOT NULL, FALSE)    AS has_notes,
    COALESCE(NULLIF(TRIM(cs.materials->>'notebook'), '') IS NOT NULL, FALSE) AS has_notebook
  FROM public.course_sessions cs
  JOIN public.courses c ON c.id = cs.course_id
  WHERE c.deleted_at IS NULL
    AND (p_course_id IS NULL OR cs.course_id = p_course_id)
  ORDER BY cs.course_id, cs.session_number ASC;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.get_course_sessions_toc(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_course_sessions_toc(UUID) TO anon, authenticated;

-- ============================================================================
-- 6. ROW LEVEL SECURITY POLICIES
-- ============================================================================

ALTER TABLE public.course_authorized_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_protected_resources ENABLE ROW LEVEL SECURITY;

-- course_authorized_users: Admin-only access so users cannot enumerate authorized emails
DROP POLICY IF EXISTS "Admins can manage course authorized users" ON public.course_authorized_users;
CREATE POLICY "Admins can manage course authorized users"
ON public.course_authorized_users
FOR ALL
TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.users WHERE users.id = auth.uid() AND users.role = 'admin')
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.users WHERE users.id = auth.uid() AND users.role = 'admin')
);

-- course_protected_resources: Authorized readers + Admin write
DROP POLICY IF EXISTS "Authorized users can view course protected resources" ON public.course_protected_resources;
CREATE POLICY "Authorized users can view course protected resources"
ON public.course_protected_resources
FOR SELECT
USING (public.has_course_access(course_id));

DROP POLICY IF EXISTS "Admins can manage course protected resources" ON public.course_protected_resources;
CREATE POLICY "Admins can manage course protected resources"
ON public.course_protected_resources
FOR ALL
TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.users WHERE users.id = auth.uid() AND users.role = 'admin')
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.users WHERE users.id = auth.uid() AND users.role = 'admin')
);

-- course_sessions: Replace public SELECT policy with course-access-gated SELECT
DROP POLICY IF EXISTS "Anyone can view course sessions" ON public.course_sessions;
DROP POLICY IF EXISTS "Authorized users can view course sessions" ON public.course_sessions;
CREATE POLICY "Authorized users can view course sessions"
ON public.course_sessions
FOR SELECT
USING (public.has_course_access(course_sessions.course_id));

-- ============================================================================
-- END OF MIGRATION 025
-- ============================================================================
