-- ==============================================================================
-- Migration 40: Accurate Work & Chapter Publish and Editorial Edit Tracking
-- Ensures view/impression/heart/save counter increments do NOT overwrite
-- editorial last_edited_at or last_activity_at timestamps.
-- ==============================================================================

-- 1. Add dedicated editorial tracking columns to works and chapters
ALTER TABLE public.works
  ADD COLUMN IF NOT EXISTS last_edited_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_edit_summary TEXT;

ALTER TABLE public.chapters
  ADD COLUMN IF NOT EXISTS last_edited_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_works_last_edited_at
  ON public.works(last_edited_at DESC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_works_published_at
  ON public.works(published_at DESC NULLS LAST);

-- 2. Backfill historical rows safely
UPDATE public.chapters
SET last_edited_at = COALESCE(updated_at, published_at, created_at)
WHERE last_edited_at IS NULL;

UPDATE public.works
SET last_edited_at = COALESCE(last_activity_at, last_published_at, published_at, created_at)
WHERE last_edited_at IS NULL;

-- 3. Trigger function on chapters (BEFORE INSERT OR UPDATE):
-- Stamps chapters.last_edited_at only when editorial columns change
-- (ignoring view_count, like_count, updated_at, last_edited_at).
CREATE OR REPLACE FUNCTION public.track_chapter_editorial_edit()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.last_edited_at := COALESCE(NEW.last_edited_at, NEW.created_at, NOW());
    RETURN NEW;
  END IF;

  IF (to_jsonb(NEW) - ARRAY['view_count', 'like_count', 'updated_at', 'last_edited_at'])
     IS DISTINCT FROM
     (to_jsonb(OLD) - ARRAY['view_count', 'like_count', 'updated_at', 'last_edited_at']) THEN
    NEW.last_edited_at := NOW();
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_chapters_track_editorial_edit ON public.chapters;
CREATE TRIGGER trg_chapters_track_editorial_edit
  BEFORE INSERT OR UPDATE ON public.chapters
  FOR EACH ROW
  EXECUTE FUNCTION public.track_chapter_editorial_edit();

-- 4. Trigger function on works (BEFORE INSERT OR UPDATE):
-- Stamps works.last_edited_at only when editorial/metadata columns change
-- (ignoring counter columns & admin pin/collection/activity fields).
CREATE OR REPLACE FUNCTION public.track_work_editorial_edit()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.last_edited_at := COALESCE(NEW.last_edited_at, NEW.created_at, NOW());
    RETURN NEW;
  END IF;

  IF (to_jsonb(NEW) - ARRAY[
        'view_count',
        'impression_count',
        'like_count',
        'save_count',
        'comment_count',
        'trending_marked_by_admin',
        'updated_at',
        'last_edited_at',
        'last_edit_summary',
        'last_activity_at',
        'last_activity_type',
        'last_activity_detail'
      ])
     IS DISTINCT FROM
     (to_jsonb(OLD) - ARRAY[
        'view_count',
        'impression_count',
        'like_count',
        'save_count',
        'comment_count',
        'trending_marked_by_admin',
        'updated_at',
        'last_edited_at',
        'last_edit_summary',
        'last_activity_at',
        'last_activity_type',
        'last_activity_detail'
      ]) THEN
    NEW.last_edited_at := COALESCE(NEW.last_edited_at, NOW());
    IF NEW.last_edited_at IS NOT DISTINCT FROM OLD.last_edited_at THEN
      NEW.last_edited_at := NOW();
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_works_track_editorial_edit ON public.works;
CREATE TRIGGER trg_works_track_editorial_edit
  BEFORE INSERT OR UPDATE ON public.works
  FOR EACH ROW
  EXECUTE FUNCTION public.track_work_editorial_edit();

-- 5. Harden bubble_up_chapter_activity() so counter-only updates
-- (e.g. increment_chapter_view, update_chapter_like_count) do NOT pollute
-- works.last_activity_at or works.last_edited_at.
CREATE OR REPLACE FUNCTION public.bubble_up_chapter_activity()
RETURNS TRIGGER AS $$
DECLARE
  v_act_number INTEGER := NULL;
  v_act_title TEXT := NULL;
  v_activity_type work_activity_type;
  v_edit_ts TIMESTAMPTZ := COALESCE(NEW.last_edited_at, NOW());
  v_action_label TEXT := 'updated';
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (to_jsonb(NEW) - ARRAY['view_count', 'like_count', 'updated_at', 'last_edited_at'])
       IS NOT DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['view_count', 'like_count', 'updated_at', 'last_edited_at']) THEN
      RETURN NEW;
    END IF;
  END IF;

  IF NEW.act_id IS NOT NULL THEN
    SELECT act_number, title INTO v_act_number, v_act_title
    FROM public.acts
    WHERE id = NEW.act_id;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'published' THEN
      v_activity_type := 'chapter_published';
      v_action_label := 'published';
    ELSE
      v_activity_type := 'chapter_drafted';
      v_action_label := 'drafted';
    END IF;
  ELSE
    IF OLD.status <> 'published' AND NEW.status = 'published' THEN
      v_activity_type := 'chapter_published';
      v_action_label := 'published';
    ELSE
      v_activity_type := 'chapter_updated';
      v_action_label := 'edited';
    END IF;
  END IF;

  UPDATE public.works
  SET
    last_activity_at = v_edit_ts,
    last_edited_at = v_edit_ts,
    last_edit_summary = format('Chapter %s: %s (%s)', NEW.chapter_number, left(coalesce(NEW.title, 'Untitled'), 80), v_action_label),
    last_activity_type = v_activity_type,
    last_activity_detail = jsonb_build_object(
      'chapter_id', NEW.id,
      'chapter_number', NEW.chapter_number,
      'chapter_title', NEW.title,
      'chapter_status', NEW.status,
      'act_id', NEW.act_id,
      'act_number', v_act_number,
      'act_title', v_act_title,
      'updated_at', v_edit_ts
    )
  WHERE id = NEW.work_id;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_chapters_bubble_up_activity ON public.chapters;
CREATE TRIGGER trg_chapters_bubble_up_activity
  AFTER INSERT OR UPDATE ON public.chapters
  FOR EACH ROW
  EXECUTE FUNCTION public.bubble_up_chapter_activity();

-- 6. Harden bubble_up_act_activity() so act changes also advance works.last_edited_at
CREATE OR REPLACE FUNCTION public.bubble_up_act_activity()
RETURNS TRIGGER AS $$
DECLARE
  v_activity_type work_activity_type;
  v_edit_ts TIMESTAMPTZ := COALESCE(NEW.updated_at, NOW());
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (to_jsonb(NEW) - ARRAY['updated_at']) IS NOT DISTINCT FROM (to_jsonb(OLD) - ARRAY['updated_at']) THEN
      RETURN NEW;
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_activity_type := 'act_created';
  ELSE
    v_activity_type := 'act_updated';
  END IF;

  UPDATE public.works
  SET
    last_activity_at = v_edit_ts,
    last_edited_at = v_edit_ts,
    last_edit_summary = format('Act %s: %s (%s)', NEW.act_number, left(coalesce(NEW.title, 'Act'), 80), CASE WHEN TG_OP = 'INSERT' THEN 'added' ELSE 'edited' END),
    last_activity_type = v_activity_type,
    last_activity_detail = jsonb_build_object(
      'act_id', NEW.id,
      'act_number', NEW.act_number,
      'act_title', NEW.title,
      'act_status', NEW.status,
      'updated_at', v_edit_ts
    )
  WHERE id = NEW.work_id;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_acts_bubble_up_activity ON public.acts;
CREATE TRIGGER trg_acts_bubble_up_activity
  AFTER INSERT OR UPDATE ON public.acts
  FOR EACH ROW
  EXECUTE FUNCTION public.bubble_up_act_activity();
