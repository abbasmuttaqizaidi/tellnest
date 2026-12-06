-- ==============================================================================
-- HatchPen Migration 38: Company Access Requests (Settings -> Admin Approval)
-- Users sign in on HatchPen, request a company URL in Settings, and only after
-- HatchPen Admin approval does that company URL become accessible to that user.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.company_access_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    clerk_user_id TEXT NOT NULL,
    company_name TEXT NOT NULL,
    company_slug TEXT NOT NULL,
    note TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    admin_note TEXT,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_company_access_profile UNIQUE (profile_id),
    CONSTRAINT valid_company_access_slug CHECK (company_slug ~ '^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$')
);

CREATE INDEX IF NOT EXISTS idx_company_access_clerk_user ON public.company_access_requests(clerk_user_id);
CREATE INDEX IF NOT EXISTS idx_company_access_status ON public.company_access_requests(status);
CREATE UNIQUE INDEX IF NOT EXISTS uq_company_access_approved_slug
    ON public.company_access_requests (company_slug)
    WHERE status = 'approved';

CREATE OR REPLACE FUNCTION public.company_access_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_company_access_requests_updated_at ON public.company_access_requests;
CREATE TRIGGER trg_company_access_requests_updated_at
BEFORE UPDATE ON public.company_access_requests
FOR EACH ROW EXECUTE FUNCTION public.company_access_set_updated_at();

ALTER TABLE public.company_access_requests ENABLE ROW LEVEL SECURITY;
