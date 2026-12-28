-- ==============================================================================
-- HatchPen Migration 49: Broad Search Trigram Indexes, Denormalized search_text,
-- Maintenance Triggers, and Single-Roundtrip RPC
-- ==============================================================================

-- 1. Ensure pg_trgm is available (idempotent; also enabled in Migration 18)
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- 2. Trigram GIN indexes on taxonomy & public author profile fields
CREATE INDEX IF NOT EXISTS idx_tags_name_trgm ON tags USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_tags_slug_trgm ON tags USING gin (slug gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_genres_name_trgm ON genres USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_genres_slug_trgm ON genres USING gin (slug gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_categories_name_trgm ON categories USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_categories_slug_trgm ON categories USING gin (slug gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_profiles_display_name_trgm ON profiles USING gin (display_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_profiles_username_trgm ON profiles USING gin (username gin_trgm_ops);

-- 3. Partial index for fast public + published view_count ordering
CREATE INDEX IF NOT EXISTS idx_works_public_published_views
  ON works (view_count DESC)
  WHERE visibility = 'public' AND publication_status = 'published';

-- 4. Denormalized works.search_text for single-index GIN scanning across all broad fields
ALTER TABLE works
  ADD COLUMN IF NOT EXISTS search_text TEXT NOT NULL DEFAULT '';

CREATE OR REPLACE FUNCTION build_work_search_text(
  p_work_id UUID,
  p_title TEXT,
  p_description TEXT,
  p_author_id UUID,
  p_category_id UUID
)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT trim(
    regexp_replace(
      concat_ws(
        ' ',
        coalesce(p_title, ''),
        coalesce(p_description, ''),
        (
          SELECT CASE WHEN p.is_public = true THEN concat_ws(' ', p.display_name, p.username) ELSE '' END
          FROM profiles p
          WHERE p.id = p_author_id
        ),
        (
          SELECT concat_ws(' ', c.name, replace(coalesce(c.slug, ''), '-', ' '))
          FROM categories c
          WHERE c.id = p_category_id
        ),
        (
          SELECT string_agg(concat_ws(' ', g.name, replace(coalesce(g.slug, ''), '-', ' ')), ' ')
          FROM work_genres wg
          JOIN genres g ON g.id = wg.genre_id
          WHERE wg.work_id = p_work_id
        ),
        (
          SELECT string_agg(concat_ws(' ', t.name, replace(coalesce(t.slug, ''), '-', ' ')), ' ')
          FROM work_tags wt
          JOIN tags t ON t.id = wt.tag_id
          WHERE wt.work_id = p_work_id
        )
      ),
      '\s+',
      ' ',
      'g'
    )
  );
$$;

CREATE OR REPLACE FUNCTION refresh_work_search_text(p_work_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_work_id IS NULL THEN
    RETURN;
  END IF;

  UPDATE works w
  SET search_text = build_work_search_text(w.id, w.title, w.description, w.author_id, w.category_id)
  WHERE w.id = p_work_id;
END;
$$;

-- Trigger 1: Keep search_text current whenever core work fields change
CREATE OR REPLACE FUNCTION trg_works_sync_search_text()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.search_text := build_work_search_text(NEW.id, NEW.title, NEW.description, NEW.author_id, NEW.category_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_works_search_text ON works;
CREATE TRIGGER trg_works_search_text
BEFORE INSERT OR UPDATE OF title, description, author_id, category_id ON works
FOR EACH ROW EXECUTE FUNCTION trg_works_sync_search_text();

-- Trigger 2 & 3: Sync when work_tags or work_genres change
CREATE OR REPLACE FUNCTION trg_work_junction_sync_search_text()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM refresh_work_search_text(COALESCE(NEW.work_id, OLD.work_id));
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_work_tags_search_text ON work_tags;
CREATE TRIGGER trg_work_tags_search_text
AFTER INSERT OR DELETE ON work_tags
FOR EACH ROW EXECUTE FUNCTION trg_work_junction_sync_search_text();

DROP TRIGGER IF EXISTS trg_work_genres_search_text ON work_genres;
CREATE TRIGGER trg_work_genres_search_text
AFTER INSERT OR DELETE ON work_genres
FOR EACH ROW EXECUTE FUNCTION trg_work_junction_sync_search_text();

-- Trigger 4: Sync when author profile display_name / username / visibility changes
CREATE OR REPLACE FUNCTION trg_profiles_sync_works_search_text()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE works w
  SET search_text = build_work_search_text(w.id, w.title, w.description, w.author_id, w.category_id)
  WHERE w.author_id = NEW.id;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_search_text ON profiles;
CREATE TRIGGER trg_profiles_search_text
AFTER UPDATE OF display_name, username, is_public ON profiles
FOR EACH ROW
WHEN (
  OLD.display_name IS DISTINCT FROM NEW.display_name
  OR OLD.username IS DISTINCT FROM NEW.username
  OR OLD.is_public IS DISTINCT FROM NEW.is_public
)
EXECUTE FUNCTION trg_profiles_sync_works_search_text();

-- Trigger 5, 6, 7: Sync if a tag, genre, or category name/slug is renamed
CREATE OR REPLACE FUNCTION trg_tags_sync_works_search_text()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE works w
  SET search_text = build_work_search_text(w.id, w.title, w.description, w.author_id, w.category_id)
  FROM work_tags wt
  WHERE wt.work_id = w.id AND wt.tag_id = NEW.id;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_tags_search_text ON tags;
CREATE TRIGGER trg_tags_search_text
AFTER UPDATE OF name, slug ON tags
FOR EACH ROW
WHEN (OLD.name IS DISTINCT FROM NEW.name OR OLD.slug IS DISTINCT FROM NEW.slug)
EXECUTE FUNCTION trg_tags_sync_works_search_text();

CREATE OR REPLACE FUNCTION trg_genres_sync_works_search_text()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE works w
  SET search_text = build_work_search_text(w.id, w.title, w.description, w.author_id, w.category_id)
  FROM work_genres wg
  WHERE wg.work_id = w.id AND wg.genre_id = NEW.id;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_genres_search_text ON genres;
CREATE TRIGGER trg_genres_search_text
AFTER UPDATE OF name, slug ON genres
FOR EACH ROW
WHEN (OLD.name IS DISTINCT FROM NEW.name OR OLD.slug IS DISTINCT FROM NEW.slug)
EXECUTE FUNCTION trg_genres_sync_works_search_text();

CREATE OR REPLACE FUNCTION trg_categories_sync_works_search_text()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE works w
  SET search_text = build_work_search_text(w.id, w.title, w.description, w.author_id, w.category_id)
  WHERE w.category_id = NEW.id;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_categories_search_text ON categories;
CREATE TRIGGER trg_categories_search_text
AFTER UPDATE OF name, slug ON categories
FOR EACH ROW
WHEN (OLD.name IS DISTINCT FROM NEW.name OR OLD.slug IS DISTINCT FROM NEW.slug)
EXECUTE FUNCTION trg_categories_sync_works_search_text();

-- Backfill existing works
UPDATE works w
SET search_text = build_work_search_text(w.id, w.title, w.description, w.author_id, w.category_id);

-- Single GIN trigram index over denormalized search_text
CREATE INDEX IF NOT EXISTS idx_works_search_text_trgm ON works USING gin (search_text gin_trgm_ops);

-- 5. Single-roundtrip broad search RPC using denormalized search_text + weighted field ranking
CREATE OR REPLACE FUNCTION search_works_broad(
  p_query TEXT DEFAULT '',
  p_genre_slugs TEXT[] DEFAULT NULL,
  p_limit INT DEFAULT 20,
  p_offset INT DEFAULT 0
)
RETURNS TABLE (
  id UUID,
  title TEXT,
  slug TEXT,
  description TEXT,
  cover_image_path TEXT,
  status TEXT,
  word_count INTEGER,
  reading_time_minutes INTEGER,
  view_count BIGINT,
  like_count BIGINT,
  created_at TIMESTAMPTZ,
  author JSONB,
  category JSONB,
  genres JSONB,
  tags JSONB,
  relevance_score INTEGER
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT := trim(regexp_replace(coalesce(p_query, ''), '["''“”]', '', 'g'));
  v_clean_norm TEXT := lower(trim(regexp_replace(v_clean, '\s+', ' ', 'g')));
  v_stripped TEXT := trim(regexp_replace(v_clean, '^#+', ''));
  v_term TEXT := coalesce(nullif(v_stripped, ''), v_clean);
  v_term_space TEXT := trim(regexp_replace(v_term, '[-_]+', ' ', 'g'));
  v_lower TEXT := lower(v_clean);
  v_slug_term TEXT := regexp_replace(lower(v_term), '\s+', '-', 'g');
  v_exact_word_only BOOLEAN := (length(v_term) >= 2 AND length(v_term) <= 3);
  v_safe_word TEXT := trim(regexp_replace(v_term, '[^[:alnum:]]', '', 'g'));
  v_word_regex TEXT := CASE
    WHEN v_exact_word_only AND length(v_safe_word) >= 2 THEN '(^|[^[:alnum:]])' || v_safe_word || '([^[:alnum:]]|$)'
    ELSE NULL
  END;
  v_alt_term TEXT := NULL;
  v_is_brand BOOLEAN := (
    v_lower = 'hatchpen'
    OR v_lower = 'hatch pen'
    OR v_lower LIKE 'hatchpen%'
    OR v_lower LIKE 'hatch pen%'
  );
  v_tok1 TEXT := NULL;
  v_tok2 TEXT := NULL;
  v_tok1_regex TEXT := NULL;
  v_tok2_regex TEXT := NULL;
  v_tokens TEXT[];
  v_limit INT := LEAST(GREATEST(coalesce(p_limit, 20), 1), 51);
  v_offset INT := GREATEST(coalesce(p_offset, 0), 0);
BEGIN
  IF v_lower LIKE '%parameter%' THEN
    v_alt_term := regexp_replace(v_term, 'parameter', 'perimeter', 'gi');
  ELSIF v_lower LIKE '%perimeter%' THEN
    v_alt_term := regexp_replace(v_term, 'perimeter', 'parameter', 'gi');
  END IF;

  IF length(v_term_space) >= 2 THEN
    SELECT array_agg(t) INTO v_tokens
    FROM (
      SELECT tok AS t
      FROM unnest(regexp_split_to_array(v_term_space, '\s+')) AS tok
      WHERE length(tok) >= 2
      LIMIT 4
    ) sub;

    IF array_length(v_tokens, 1) >= 2 THEN
      v_tok1 := v_tokens[1];
      v_tok2 := v_tokens[2];
      IF length(v_tok1) <= 3 THEN
        v_tok1_regex := '(^|[^[:alnum:]])' || regexp_replace(v_tok1, '[^[:alnum:]]', '', 'g') || '([^[:alnum:]]|$)';
      END IF;
      IF length(v_tok2) <= 3 THEN
        v_tok2_regex := '(^|[^[:alnum:]])' || regexp_replace(v_tok2, '[^[:alnum:]]', '', 'g') || '([^[:alnum:]]|$)';
      END IF;
    END IF;
  END IF;

  RETURN QUERY
  WITH candidate_works AS (
    SELECT
      w.id,
      w.title,
      w.slug,
      w.description,
      w.cover_image_path,
      w.status::TEXT AS status,
      w.word_count,
      w.reading_time_minutes,
      w.view_count,
      w.like_count,
      w.created_at,
      w.author_id,
      p.username AS author_username,
      p.display_name AS author_display_name,
      p.avatar_path AS author_avatar_path,
      p.bio AS author_bio,
      p.is_public AS author_is_public,
      c.id AS cat_id,
      c.name AS cat_name,
      c.slug AS cat_slug,
      (
        CASE
          WHEN length(v_term) < 2 THEN 0
          WHEN v_exact_word_only AND v_word_regex IS NOT NULL THEN
            (CASE WHEN lower(trim(regexp_replace(w.title, '\s+', ' ', 'g'))) = v_clean_norm THEN 200 ELSE 0 END)
            + (CASE WHEN w.title ILIKE ('%' || v_term || '%') AND w.title ~* v_word_regex
              THEN 100 + (CASE WHEN lower(w.title) LIKE (lower(v_term) || '%') THEN 20 ELSE 0 END)
              ELSE 0 END)
            + (CASE WHEN p.is_public = true AND (
              (p.display_name ILIKE ('%' || v_term || '%') AND p.display_name ~* v_word_regex)
              OR (p.username ILIKE ('%' || v_term || '%') AND p.username ~* v_word_regex)
            ) THEN 70 ELSE 0 END)
            + (CASE WHEN EXISTS (
              SELECT 1 FROM work_tags wt
              JOIN tags t ON t.id = wt.tag_id
              WHERE wt.work_id = w.id
                AND (
                  (t.name ILIKE ('%' || v_term || '%') AND t.name ~* v_word_regex)
                  OR (t.slug ILIKE ('%' || v_slug_term || '%') AND t.slug ~* v_word_regex)
                )
            ) THEN 60 ELSE 0 END)
            + (CASE WHEN EXISTS (
              SELECT 1 FROM work_genres wg
              JOIN genres g ON g.id = wg.genre_id
              WHERE wg.work_id = w.id
                AND (
                  (g.name ILIKE ('%' || v_term || '%') AND g.name ~* v_word_regex)
                  OR (g.slug ILIKE ('%' || v_slug_term || '%') AND g.slug ~* v_word_regex)
                )
            ) THEN 50 ELSE 0 END)
            + (CASE WHEN c.id IS NOT NULL AND (
              (c.name ILIKE ('%' || v_term || '%') AND c.name ~* v_word_regex)
              OR (c.slug ILIKE ('%' || v_slug_term || '%') AND c.slug ~* v_word_regex)
            ) THEN 35 ELSE 0 END)
            + (CASE WHEN coalesce(w.description, '') ILIKE ('%' || v_term || '%')
              AND coalesce(w.description, '') ~* v_word_regex
              THEN 20 ELSE 0 END)
          ELSE
            (CASE WHEN lower(trim(regexp_replace(w.title, '\s+', ' ', 'g'))) = v_clean_norm THEN 200 ELSE 0 END)
            + (CASE WHEN v_is_brand AND (
              lower(w.title) LIKE '%season we fell%'
              OR lower(w.title) LIKE '%pleasure after dark%'
              OR lower(w.title) LIKE '%apartment 407%'
            ) THEN 120 ELSE 0 END)
            + (CASE WHEN w.title ILIKE ('%' || v_term || '%')
              OR w.title ILIKE ('%' || v_term_space || '%')
              OR (v_alt_term IS NOT NULL AND w.title ILIKE ('%' || v_alt_term || '%'))
              THEN 100 + (CASE WHEN lower(w.title) LIKE (lower(v_term) || '%') THEN 20 ELSE 0 END)
              ELSE 0 END)
            + (CASE WHEN p.is_public = true AND (
              p.display_name ILIKE ('%' || v_term || '%')
              OR p.username ILIKE ('%' || v_term || '%')
            ) THEN 70 ELSE 0 END)
            + (CASE WHEN EXISTS (
              SELECT 1 FROM work_tags wt
              JOIN tags t ON t.id = wt.tag_id
              WHERE wt.work_id = w.id
                AND (
                  t.name ILIKE ('%' || v_term || '%')
                  OR t.name ILIKE ('%' || v_term_space || '%')
                  OR t.slug ILIKE ('%' || v_slug_term || '%')
                )
            ) THEN 60 ELSE 0 END)
            + (CASE WHEN EXISTS (
              SELECT 1 FROM work_genres wg
              JOIN genres g ON g.id = wg.genre_id
              WHERE wg.work_id = w.id
                AND (
                  g.name ILIKE ('%' || v_term || '%')
                  OR g.name ILIKE ('%' || v_term_space || '%')
                  OR g.slug ILIKE ('%' || v_slug_term || '%')
                )
            ) THEN 50 ELSE 0 END)
            + (CASE WHEN c.id IS NOT NULL AND (
              c.name ILIKE ('%' || v_term || '%')
              OR c.name ILIKE ('%' || v_term_space || '%')
              OR c.slug ILIKE ('%' || v_slug_term || '%')
            ) THEN 35 ELSE 0 END)
            + (CASE WHEN coalesce(w.description, '') ILIKE ('%' || v_term || '%')
              OR (v_alt_term IS NOT NULL AND coalesce(w.description, '') ILIKE ('%' || v_alt_term || '%'))
              THEN 20 ELSE 0 END)
        END
      )::INTEGER AS base_score
    FROM works w
    LEFT JOIN profiles p ON p.id = w.author_id
    LEFT JOIN categories c ON c.id = w.category_id
    WHERE w.visibility = 'public'
      AND w.publication_status = 'published'
      AND (
        length(v_term) < 2
        OR lower(trim(regexp_replace(w.title, '\s+', ' ', 'g'))) = v_clean_norm
        OR (
          coalesce(trim(w.cover_image_path), '') <> ''
          AND w.cover_image_path NOT ILIKE '%default-book-cover%'
          AND coalesce(array_length(regexp_split_to_array(nullif(trim(coalesce(w.description, '')), ''), '\s+'), 1), 0) >= 50
          AND w.category_id IS NOT NULL
          AND c.id IS NOT NULL
          AND trim(coalesce(c.name, '')) <> ''
          AND EXISTS (SELECT 1 FROM work_genres wg_h WHERE wg_h.work_id = w.id)
          AND EXISTS (SELECT 1 FROM work_tags wt_h WHERE wt_h.work_id = w.id)
        )
      )
      AND (
        p_genre_slugs IS NULL
        OR cardinality(p_genre_slugs) = 0
        OR EXISTS (
          SELECT 1 FROM work_genres wg_filter
          JOIN genres g_filter ON g_filter.id = wg_filter.genre_id
          WHERE wg_filter.work_id = w.id
            AND g_filter.slug = ANY(p_genre_slugs)
        )
      )
      AND (
        length(v_term) < 2
        OR (
          v_exact_word_only AND v_word_regex IS NOT NULL
          AND w.search_text ILIKE ('%' || v_term || '%')
          AND w.search_text ~* v_word_regex
        )
        OR (
          NOT v_exact_word_only AND (
            w.search_text ILIKE ('%' || v_term || '%')
            OR w.search_text ILIKE ('%' || v_term_space || '%')
            OR (v_alt_term IS NOT NULL AND w.search_text ILIKE ('%' || v_alt_term || '%'))
            OR (v_is_brand AND (
              lower(w.title) LIKE '%season we fell%'
              OR lower(w.title) LIKE '%pleasure after dark%'
              OR lower(w.title) LIKE '%apartment 407%'
            ))
            OR (
              v_tok1 IS NOT NULL AND v_tok2 IS NOT NULL
              AND w.search_text ILIKE ('%' || v_tok1 || '%')
              AND (v_tok1_regex IS NULL OR w.search_text ~* v_tok1_regex)
              AND w.search_text ILIKE ('%' || v_tok2 || '%')
              AND (v_tok2_regex IS NULL OR w.search_text ~* v_tok2_regex)
            )
          )
        )
      )
  ),
  ranked AS (
    SELECT
      cw.*,
      CASE
        WHEN length(v_term) < 2 THEN 0
        WHEN cw.base_score > 0 THEN cw.base_score
        ELSE 15
      END AS final_score
    FROM candidate_works cw
  ),
  paged AS (
    SELECT *
    FROM ranked
    ORDER BY final_score DESC, view_count DESC NULLS LAST
    LIMIT v_limit
    OFFSET v_offset
  )
  SELECT
    pg.id,
    pg.title,
    pg.slug,
    pg.description,
    pg.cover_image_path,
    pg.status,
    pg.word_count,
    pg.reading_time_minutes,
    pg.view_count,
    pg.like_count,
    pg.created_at,
    jsonb_build_object(
      'id', coalesce(pg.author_id::TEXT, 'author-unknown'),
      'name', coalesce(pg.author_display_name, pg.author_username, 'Hatchpen Author'),
      'handle', coalesce(pg.author_username, 'author'),
      'avatar', coalesce(pg.author_avatar_path, 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80'),
      'bio', coalesce(pg.author_bio, '')
    ) AS author,
    jsonb_build_object(
      'id', pg.cat_id,
      'name', coalesce(pg.cat_name, 'Novels'),
      'slug', coalesce(pg.cat_slug, 'novels')
    ) AS category,
    coalesce(
      (
        SELECT jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'slug', g.slug))
        FROM work_genres wg
        JOIN genres g ON g.id = wg.genre_id
        WHERE wg.work_id = pg.id
      ),
      '[]'::jsonb
    ) AS genres,
    coalesce(
      (
        SELECT jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'slug', t.slug))
        FROM work_tags wt
        JOIN tags t ON t.id = wt.tag_id
        WHERE wt.work_id = pg.id
      ),
      '[]'::jsonb
    ) AS tags,
    pg.final_score AS relevance_score
  FROM paged pg
  ORDER BY pg.final_score DESC, pg.view_count DESC NULLS LAST;
END;
$$;
