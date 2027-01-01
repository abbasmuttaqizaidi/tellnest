-- Migration 50: Track previous month contest winner metadata & 10th-of-next-month banner visibility
ALTER TABLE contests
  ADD COLUMN IF NOT EXISTS winner_month TEXT NULL,
  ADD COLUMN IF NOT EXISTS winner_visible_until TIMESTAMPTZ NULL;

-- Backfill existing contest rows that already have a declared winner_work_id
UPDATE contests
SET
  winner_month = CASE
    WHEN EXTRACT(DAY FROM COALESCE(updated_at, NOW()) AT TIME ZONE 'UTC') <= 10
      AND DATE_TRUNC('month', COALESCE(start_date, NOW()) AT TIME ZONE 'UTC') = DATE_TRUNC('month', NOW() AT TIME ZONE 'UTC')
    THEN TO_CHAR((DATE_TRUNC('month', NOW() AT TIME ZONE 'UTC') - INTERVAL '1 month'), 'YYYY-MM')
    ELSE TO_CHAR(COALESCE(end_date, start_date, NOW()) AT TIME ZONE 'UTC', 'YYYY-MM')
  END,
  winner_visible_until = CASE
    WHEN EXTRACT(DAY FROM COALESCE(updated_at, NOW()) AT TIME ZONE 'UTC') <= 10
      AND DATE_TRUNC('month', COALESCE(start_date, NOW()) AT TIME ZONE 'UTC') = DATE_TRUNC('month', NOW() AT TIME ZONE 'UTC')
    THEN (DATE_TRUNC('month', NOW() AT TIME ZONE 'UTC') + INTERVAL '9 days 23 hours 59 minutes 59 seconds')
    ELSE (DATE_TRUNC('month', COALESCE(end_date, start_date, NOW()) AT TIME ZONE 'UTC') + INTERVAL '1 month' + INTERVAL '9 days 23 hours 59 minutes 59 seconds')
  END
WHERE winner_work_id IS NOT NULL
  AND (winner_month IS NULL OR winner_visible_until IS NULL);
