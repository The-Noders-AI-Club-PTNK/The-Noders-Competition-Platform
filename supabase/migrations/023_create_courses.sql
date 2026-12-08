-- ============================================================================
-- COURSES & COURSE SESSIONS - TABLES, STORAGE BUCKET, RLS & SEED
-- ============================================================================
-- Description: Create courses and course_sessions tables with indexes,
--              updated_at triggers, RLS policies, course-covers storage bucket,
--              and seed the existing ds-and-ai-01 mini-course.
-- ============================================================================

-- ============================================================================
-- TABLE: courses
-- ============================================================================

CREATE TABLE IF NOT EXISTS courses (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug               TEXT NOT NULL,
  title              TEXT NOT NULL,
  short_title        TEXT NOT NULL,
  partner            TEXT,
  kind               TEXT NOT NULL DEFAULT 'Mini-course',
  status             TEXT NOT NULL DEFAULT 'upcoming'
                       CHECK (status IN ('upcoming', 'open', 'ended')),
  description        TEXT NOT NULL,
  audience           TEXT NOT NULL,
  format             TEXT NOT NULL,
  when_label         TEXT NOT NULL,
  ran_label          TEXT NOT NULL,
  cover_image        TEXT,
  cover_alt          TEXT,
  slides_url         TEXT,
  announcement_url   TEXT,
  announcement_title TEXT,
  created_by         UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at         TIMESTAMPTZ DEFAULT NOW(),
  updated_at         TIMESTAMPTZ DEFAULT NOW(),
  deleted_at         TIMESTAMPTZ
);

-- Partial unique index so soft-deleted courses do not lock slugs permanently
CREATE UNIQUE INDEX IF NOT EXISTS idx_courses_slug_active
  ON courses(slug)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_courses_deleted    ON courses(deleted_at);
CREATE INDEX IF NOT EXISTS idx_courses_status     ON courses(status);
CREATE INDEX IF NOT EXISTS idx_courses_created_by ON courses(created_by);

CREATE TRIGGER update_courses_updated_at
  BEFORE UPDATE ON courses
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- ============================================================================
-- TABLE: course_sessions
-- ============================================================================

CREATE TABLE IF NOT EXISTS course_sessions (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id      UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  session_number INTEGER NOT NULL CHECK (session_number > 0),
  title          TEXT NOT NULL,
  goal           TEXT NOT NULL,
  topics         JSONB NOT NULL DEFAULT '[]'::jsonb,
  session_date   TEXT NOT NULL,
  pillar         TEXT NOT NULL,
  tools          TEXT NOT NULL,
  topic_groups   JSONB NOT NULL DEFAULT '[]'::jsonb,
  materials      JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at     TIMESTAMPTZ DEFAULT NOW(),
  updated_at     TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (course_id, session_number)
);

CREATE INDEX IF NOT EXISTS idx_course_sessions_course
  ON course_sessions(course_id, session_number);

CREATE TRIGGER update_course_sessions_updated_at
  BEFORE UPDATE ON course_sessions
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- ============================================================================
-- ENABLE ROW LEVEL SECURITY
-- ============================================================================

ALTER TABLE courses         ENABLE ROW LEVEL SECURITY;
ALTER TABLE course_sessions ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- RLS POLICIES: courses
-- ============================================================================

CREATE POLICY "Anyone can view courses"
ON courses FOR SELECT
USING (deleted_at IS NULL);

CREATE POLICY "Admins can view soft-deleted courses"
ON courses FOR SELECT
USING (
  EXISTS (SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'admin')
);

CREATE POLICY "Admins can insert courses"
ON courses FOR INSERT
WITH CHECK (
  EXISTS (SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'admin')
);

CREATE POLICY "Admins can update courses"
ON courses FOR UPDATE
USING (
  EXISTS (SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'admin')
);

CREATE POLICY "Admins can delete courses"
ON courses FOR DELETE
USING (
  EXISTS (SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'admin')
);

-- ============================================================================
-- RLS POLICIES: course_sessions
-- ============================================================================

CREATE POLICY "Anyone can view course sessions"
ON course_sessions FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM courses
    WHERE courses.id = course_sessions.course_id
      AND courses.deleted_at IS NULL
  )
);

CREATE POLICY "Admins can manage course sessions"
ON course_sessions FOR ALL
USING (
  EXISTS (SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'admin')
)
WITH CHECK (
  EXISTS (SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'admin')
);

-- ============================================================================
-- STORAGE BUCKET: course-covers (public read, admin write)
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'course-covers',
  'course-covers',
  true,
  5242880, -- 5MB
  ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Public can view course covers" ON storage.objects;
DROP POLICY IF EXISTS "Admins can upload course covers" ON storage.objects;
DROP POLICY IF EXISTS "Admins can update course covers" ON storage.objects;
DROP POLICY IF EXISTS "Admins can delete course covers" ON storage.objects;

CREATE POLICY "Public can view course covers"
ON storage.objects FOR SELECT
USING (bucket_id = 'course-covers');

CREATE POLICY "Admins can upload course covers"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'course-covers'
  AND EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin')
);

CREATE POLICY "Admins can update course covers"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'course-covers'
  AND EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin')
)
WITH CHECK (
  bucket_id = 'course-covers'
  AND EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin')
);

CREATE POLICY "Admins can delete course covers"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'course-covers'
  AND EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin')
);

-- ============================================================================
-- SEED: Existing static mini-course (ds-and-ai-01) from The-Noders-PTNK
-- ============================================================================

DO $$
DECLARE
  v_course_id UUID;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM courses WHERE slug = 'ds-and-ai-01' AND deleted_at IS NULL) THEN
    INSERT INTO courses (
      slug,
      title,
      short_title,
      partner,
      kind,
      status,
      description,
      audience,
      format,
      when_label,
      ran_label,
      cover_image,
      cover_alt,
      slides_url,
      announcement_url,
      announcement_title
    ) VALUES (
      'ds-and-ai-01',
      'Introduction to Data Science and Artificial Intelligence',
      'Intro to Data Science & AI',
      'PRISEE',
      'Mini-course',
      'ended',
      'A first look at the three pillars of data — tables, images and text — and the workflow that turns each into a working model.',
      'Grades 10–11',
      '4 × 90 min',
      'April 2026',
      '5 – 15 Apr 2026',
      'https://qaiziusbqefdgnebbocm.supabase.co/storage/v1/object/public/images/e72a4551-46a2-40c3-a9b9-ac91540e5003/1776147889640-bs2qgkwanb4.png',
      'Session 1 title slide: Data Science thinking and the big picture',
      'https://www.canva.com/design/DAG6aB5X6q0/9rrWO6b8nUd1G_NSfJvOrA/view',
      'https://www.thenodersptnk.com/posts/prisee-x-the-noders-data-science-and-artificial-intelligence-course-for-beginners',
      'PRISEE × The Noders: Intro to Data Science & AI course for beginners'
    )
    RETURNING id INTO v_course_id;

    INSERT INTO course_sessions (
      course_id, session_number, title, goal, topics, session_date, pillar, tools, topic_groups, materials
    ) VALUES
    (
      v_course_id,
      1,
      'Data Science thinking & the standard workflow',
      'The big picture, and how professionals actually work with data.',
      '["Data science vs analytics","the 3 pillars","collect → clean → model → visualise","case study: IELTS scores"]'::jsonb,
      'Sun 5 Apr',
      'Foundations',
      'Thinking & workflow',
      '[{"title":"Overview","items":["What data science is, and how it differs from analytics","The 3 pillars: tables, vision, NLP"]},{"title":"Standard workflow","items":["Collection & pre-processing","Modelling & visualisation"]},{"title":"Case study","items":["Analysing IELTS scores"]}]'::jsonb,
      '{"slides":"https://www.canva.com/design/DAG6aB5X6q0/9rrWO6b8nUd1G_NSfJvOrA/view","video":"https://www.youtube.com/watch?v=vGEgixKR8lA","notes":"https://docs.google.com/document/d/e/2PACX-1vSkZwunwjs_JaDrjxMIAKNRTq-unp00QmxSDL6_e6aeiQJppYmVmKdo48udm4KYGehPcRW7ZcDaGAVd/pub"}'::jsonb
    ),
    (
      v_course_id,
      2,
      'Processing & visualising tabular data',
      'Get comfortable with the everyday tools for data in tables.',
      '["SQL queries","cleaning with Pandas","charts that answer a question"]'::jsonb,
      'Wed 8 Apr',
      'Tables',
      'SQL · Pandas · Matplotlib',
      '[{"title":"The tool kit","items":["SQL to pull data out of a database","Pandas to process it","Matplotlib to chart it"]},{"title":"Hands-on","items":["Basic SQL queries","Cleaning data with Pandas","Charts that answer a question"]}]'::jsonb,
      '{"slides":"https://www.canva.com/design/DAG5xorKDtg/I5_Ma3gPGtLuC4CXcnyWrw/view","video":"https://www.youtube.com/watch?v=81h3Bysu6oc","notes":"https://docs.google.com/document/d/e/2PACX-1vSKQSyxomwwYJQ4XooC-cBqGKJsaFwOzTtVRwBQPDIt6osNxrzj_LJDd9Sj8mnbD_3RqPxE6oG8Gdau/pub","notebook":"https://colab.research.google.com/drive/1An4g-yczGnwz75e0B7Akpezzz8G1XrGX?usp=sharing"}'::jsonb
    ),
    (
      v_course_id,
      3,
      'Computer vision & first machine learning',
      'Treat images as numbers, then teach a model to classify them.',
      '["pixel matrices","resize & grayscale","KNN","intro to CNNs","handwritten digits"]'::jsonb,
      'Sun 12 Apr',
      'Images',
      'KNN · CNN',
      '[{"title":"Image fundamentals","items":["Images as pixel matrices","Pre-processing: resize, grayscale"]},{"title":"Algorithms","items":["KNN and how it classifies","An introduction to CNNs and deep learning"]},{"title":"Practice","items":["Handwritten digit recognition"]}]'::jsonb,
      '{"slides":"https://www.canva.com/design/DAG6gEMB0TM/jGfQyCUd3g1brWst6WF_9w/view","video":"https://www.youtube.com/watch?v=jSQLXLTBEhE","notes":"https://docs.google.com/document/d/e/2PACX-1vSA4oO7kdPIkTDd5OUd0bMxwBMkqLhU27y5eR9iz2ymTjPUQRCvDpQ6DTGO4Xl_fK1IcyV6ZVlkfgAW/pub","notebook":"https://colab.research.google.com/drive/1lD1AMTLALgHB4AQ8DjQ94N3iBSpeACoO?usp=sharing"}'::jsonb
    ),
    (
      v_course_id,
      4,
      'Language processing & evaluating models',
      'Turn text into features, and choose the right way to judge a model.',
      '["tokenisation","BoW, TF-IDF, embeddings","accuracy vs F1","choosing a metric"]'::jsonb,
      'Wed 15 Apr',
      'Text',
      'TF-IDF · embeddings · F1',
      '[{"title":"NLP fundamentals","items":["Text cleaning & tokenisation","BoW, TF-IDF and word embeddings"]},{"title":"Evaluating models","items":["Key metrics: accuracy, F1 and more","Choosing a metric for the context"]}]'::jsonb,
      '{"slides":"https://www.canva.com/design/DAG8VnHsx_8/99IxQ-xH48xY4hfG9USddg/view","video":"https://www.youtube.com/watch?v=TvU_e2Kvp_Y","notes":"https://docs.google.com/document/d/e/2PACX-1vScKMjc_YQMo-s-3-8wdkhTGyg8-0yN4ti52thiyH3EQ1B6sb6FP4pGI8kMI4iY2Q5jmsB6qjFxK56U/pub","notebook":"https://colab.research.google.com/drive/1zKTsGbxZC97R6mrROg6V4F5hZKPDGmW6?usp=sharing"}'::jsonb
    );
  END IF;
END $$;

-- ============================================================================
-- END OF MIGRATION 023
-- ============================================================================
