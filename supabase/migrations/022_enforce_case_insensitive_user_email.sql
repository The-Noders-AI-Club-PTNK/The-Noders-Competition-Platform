-- ============================================================================
-- Enforce case-insensitive email uniqueness on public.users
-- ============================================================================
-- Auth emails in auth.users are case-insensitive; normalize public.users.email
-- on insert and add a case-insensitive unique index so concurrent or
-- mixed-case registrations cannot create duplicate profile rows.
-- ============================================================================

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
  ON public.users (LOWER(email));

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.users (id, email, role, full_name)
  VALUES (
    NEW.id,
    LOWER(TRIM(NEW.email)),
    'user',
    COALESCE(NEW.raw_user_meta_data->>'full_name', '')
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
