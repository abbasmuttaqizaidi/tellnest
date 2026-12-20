-- ==============================================================================
-- HatchPen Migration 48: Friday Weekly Digest Run Tracking (Idempotency)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS friday_digest_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  week_key TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'completed', 'failed')),
  recipient_count INTEGER NOT NULL DEFAULT 0,
  sent_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  new_voices_count INTEGER NOT NULL DEFAULT 0,
  trending_count INTEGER NOT NULL DEFAULT 0,
  bingeable_count INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_friday_digest_runs_week_key ON friday_digest_runs(week_key);

ALTER TABLE friday_digest_runs ENABLE ROW LEVEL SECURITY;
