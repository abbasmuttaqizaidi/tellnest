-- ==============================================================================
-- HatchPen Migration 47: Story Boost Funnel Events (Modal Open & Boost Click)
-- Tracks minimal 2-level boost intent (User + Story Name) while skipping
-- stories that already have an active paid promotion.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.work_promotion_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    funnel_session_id UUID NOT NULL,
    event_type TEXT NOT NULL CHECK (event_type IN ('modal_opened', 'boost_clicked')),
    work_id UUID NULL REFERENCES public.works(id) ON DELETE SET NULL,
    work_title TEXT NOT NULL,
    author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    clerk_user_id TEXT NOT NULL,
    is_test_mode BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (funnel_session_id, event_type)
);

CREATE INDEX IF NOT EXISTS idx_promo_events_mode_created
    ON public.work_promotion_events (is_test_mode, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_promo_events_author_work
    ON public.work_promotion_events (author_id, work_id, created_at DESC);

ALTER TABLE public.work_promotion_events ENABLE ROW LEVEL SECURITY;
