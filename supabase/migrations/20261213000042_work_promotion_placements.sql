-- ==============================================================================
-- HatchPen Migration 42: Home Section Promotion Placements (Trending / Bingeable / Featured)
-- ==============================================================================

ALTER TABLE public.work_promotions
  ADD COLUMN IF NOT EXISTS placement TEXT NOT NULL DEFAULT 'trending';

DO $$ BEGIN
  ALTER TABLE public.work_promotions
    DROP CONSTRAINT IF EXISTS work_promotions_placement_check;
  ALTER TABLE public.work_promotions
    ADD CONSTRAINT work_promotions_placement_check
    CHECK (placement IN ('trending', 'bingeable', 'featured'));
EXCEPTION WHEN OTHERS THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS idx_work_promotions_placement_active
  ON public.work_promotions (placement, status, ends_at DESC);
