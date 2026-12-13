-- ==============================================================================
-- HatchPen Migration 41: Instagram-Style Story Promotion / Boost System
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.work_promotions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    work_id UUID NOT NULL REFERENCES public.works(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    tier_id TEXT NOT NULL CHECK (tier_id IN ('spark', 'spotlight', 'headliner')),
    duration_days INTEGER NOT NULL CHECK (duration_days BETWEEN 1 AND 30),
    budget_inr INTEGER NOT NULL CHECK (budget_inr >= 99),
    estimated_impressions_min INTEGER NOT NULL CHECK (estimated_impressions_min > 0),
    estimated_impressions_max INTEGER NOT NULL CHECK (estimated_impressions_max >= estimated_impressions_min),
    goal TEXT NOT NULL DEFAULT 'more_readers' CHECK (goal IN ('more_readers', 'more_likes', 'contest_votes')),
    target_note TEXT NULL,
    contact_handle TEXT NULL,
    status TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review', 'active', 'paused', 'completed', 'rejected')),
    starts_at TIMESTAMPTZ NULL,
    ends_at TIMESTAMPTZ NULL,
    promoted_impressions_delivered BIGINT NOT NULL DEFAULT 0,
    promoted_clicks BIGINT NOT NULL DEFAULT 0,
    admin_notes TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_work_promotions_status_window
    ON public.work_promotions (status, ends_at DESC);

CREATE INDEX IF NOT EXISTS idx_work_promotions_work
    ON public.work_promotions (work_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_work_promotions_author
    ON public.work_promotions (author_id, created_at DESC);

ALTER TABLE public.work_promotions ENABLE ROW LEVEL SECURITY;

-- Atomic metric increment RPCs (non-blocking if missing in local/test DB)
CREATE OR REPLACE FUNCTION public.increment_promotion_metric(
    p_promotion_id UUID,
    p_metric TEXT
)
RETURNS VOID AS $$
BEGIN
    IF p_metric = 'impression' THEN
        UPDATE public.work_promotions
        SET promoted_impressions_delivered = promoted_impressions_delivered + 1,
            updated_at = NOW()
        WHERE id = p_promotion_id AND status = 'active';
    ELSIF p_metric = 'click' THEN
        UPDATE public.work_promotions
        SET promoted_clicks = promoted_clicks + 1,
            updated_at = NOW()
        WHERE id = p_promotion_id AND status = 'active';
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
