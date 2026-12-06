-- HatchPen-native Company Article Studio sub-user memberships.
-- Users who sign up directly from /company/<slug> (or /company/<slug>/login)
-- are primary HatchPen users (`profiles`) and recorded here as `sub_user`
-- members for that specific approved company studio.

CREATE TABLE IF NOT EXISTS public.company_studio_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_request_id uuid NOT NULL REFERENCES public.company_access_requests(id) ON DELETE CASCADE,
  company_slug text NOT NULL,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  clerk_user_id text NOT NULL,
  role text NOT NULL DEFAULT 'sub_user' CHECK (role IN ('sub_user')),
  signup_origin_path text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_company_studio_member_company_user UNIQUE (company_request_id, clerk_user_id)
);

CREATE INDEX IF NOT EXISTS idx_company_studio_members_clerk_user_id
  ON public.company_studio_members (clerk_user_id);

CREATE INDEX IF NOT EXISTS idx_company_studio_members_company_slug
  ON public.company_studio_members (company_slug);

CREATE INDEX IF NOT EXISTS idx_company_studio_members_profile_id
  ON public.company_studio_members (profile_id);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'set_updated_at'
  ) THEN
    DROP TRIGGER IF EXISTS trg_company_studio_members_updated_at ON public.company_studio_members;
    CREATE TRIGGER trg_company_studio_members_updated_at
      BEFORE UPDATE ON public.company_studio_members
      FOR EACH ROW
      EXECUTE FUNCTION public.set_updated_at();
  END IF;
END $$;

ALTER TABLE public.company_studio_members ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public.company_studio_members FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public.company_studio_members FROM authenticated;
  END IF;
END $$;
