-- ==============================================================================
-- HatchPen Migration: First-Time Free Story Boost Requests & Admin Approval
-- Extends work_promotion_orders cleanly as the single source of truth.
-- ==============================================================================

ALTER TABLE public.work_promotion_orders
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ NULL;

ALTER TABLE public.work_promotion_orders
  DROP CONSTRAINT IF EXISTS work_promotion_orders_amount_paise_check;
ALTER TABLE public.work_promotion_orders
  ADD CONSTRAINT work_promotion_orders_amount_paise_check
  CHECK (amount_paise IN (0, 29900, 49900, 89900));

ALTER TABLE public.work_promotion_orders
  DROP CONSTRAINT IF EXISTS work_promotion_orders_status_check;
ALTER TABLE public.work_promotion_orders
  ADD CONSTRAINT work_promotion_orders_status_check
  CHECK (status IN ('created', 'pending_approval', 'paid', 'failed', 'expired', 'cancelled', 'rejected'));

ALTER TABLE public.work_promotion_orders
  DROP CONSTRAINT IF EXISTS work_promotion_orders_activated_via_check;
ALTER TABLE public.work_promotion_orders
  ADD CONSTRAINT work_promotion_orders_activated_via_check
  CHECK (activated_via IS NULL OR activated_via IN ('checkout_verify', 'webhook', 'admin_free_approval'));
