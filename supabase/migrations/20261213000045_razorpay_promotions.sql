-- ==============================================================================
-- HatchPen Migration 45: Razorpay Paid Home Promotion Orders
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.work_promotion_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    work_id UUID NULL REFERENCES public.works(id) ON DELETE SET NULL,
    work_title TEXT NOT NULL,
    author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    placement TEXT NOT NULL CHECK (placement IN ('trending', 'bingeable', 'featured')),
    amount_paise INTEGER NOT NULL CHECK (amount_paise IN (29900, 49900, 89900)),
    currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
    duration_days INTEGER NOT NULL DEFAULT 30 CHECK (duration_days = 30),
    razorpay_order_id TEXT UNIQUE NOT NULL,
    razorpay_payment_id TEXT UNIQUE NULL,
    razorpay_signature TEXT NULL,
    is_test_mode BOOLEAN NOT NULL DEFAULT true,
    status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'paid', 'failed', 'expired', 'cancelled')),
    starts_at TIMESTAMPTZ NULL,
    ends_at TIMESTAMPTZ NULL,
    activated_via TEXT NULL CHECK (activated_via IS NULL OR activated_via IN ('checkout_verify', 'webhook')),
    failure_reason TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_promo_orders_active_feed
    ON public.work_promotion_orders (placement, status, is_test_mode, ends_at DESC);

CREATE INDEX IF NOT EXISTS idx_promo_orders_work_status
    ON public.work_promotion_orders (work_id, status, ends_at DESC);

CREATE INDEX IF NOT EXISTS idx_promo_orders_author
    ON public.work_promotion_orders (author_id, created_at DESC);

ALTER TABLE public.work_promotion_orders ENABLE ROW LEVEL SECURITY;
