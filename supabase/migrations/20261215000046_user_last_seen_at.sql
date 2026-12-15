-- ==============================================================================
-- HatchPen Migration 46: User Last Seen Presence Column (No Fake NOW Backfill)
-- Adds `profiles.last_seen_at` defaulting to NULL so historical/mock accounts
-- are never falsely marked as "Online Now", while real sessions record presence.
-- ==============================================================================

ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_last_seen_at
  ON public.profiles(last_seen_at DESC NULLS LAST);
