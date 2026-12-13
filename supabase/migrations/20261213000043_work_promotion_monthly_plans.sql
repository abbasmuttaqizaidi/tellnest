-- ==============================================================================
-- HatchPen Migration 43: Expand work_promotions duration_days for Monthly Plans
-- ==============================================================================

DO $$ BEGIN
  ALTER TABLE public.work_promotions
    DROP CONSTRAINT IF EXISTS work_promotions_duration_days_check;
  ALTER TABLE public.work_promotions
    ADD CONSTRAINT work_promotions_duration_days_check
    CHECK (duration_days BETWEEN 1 AND 365);
EXCEPTION WHEN OTHERS THEN NULL; END $$;
