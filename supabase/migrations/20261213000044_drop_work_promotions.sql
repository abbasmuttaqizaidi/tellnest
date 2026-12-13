-- ==============================================================================
-- HatchPen Migration 44: Drop work_promotions backend/DB tables & RPCs
-- ==============================================================================

DROP FUNCTION IF EXISTS public.increment_promotion_metric(UUID, TEXT);
DROP TABLE IF EXISTS public.work_promotions CASCADE;
