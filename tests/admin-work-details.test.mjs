import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import {
  maskUpiId,
  deriveEditSummary,
  isAdminAuthoredEdit,
  resolvePublishAndEditDates,
  computeWorkReconciliations,
  formatAdminDateTime,
} from '../src/lib/adminWorkHelpers.ts'

const REPO_ROOT = process.cwd()

test('adminWorkHelpers: maskUpiId masks handle while preserving domain/shape', () => {
  assert.equal(maskUpiId('abbaszaidi@okicici'), 'ab***@okicici')
  assert.equal(maskUpiId('a@ybl'), 'a***@ybl')
  assert.equal(maskUpiId('  '), null)
  assert.equal(maskUpiId(null), null)
  assert.equal(maskUpiId('9876543210'), '98***10')
})

test('adminWorkHelpers: resolvePublishAndEditDates separates draft vs published & edit summary', () => {
  const draft = resolvePublishAndEditDates({
    created_at: '2026-12-01T10:00:00.000Z',
    published_at: null,
    last_published_at: null,
    visibility: 'draft',
    publication_status: 'draft',
    last_edited_at: '2026-12-05T14:30:00.000Z',
    last_edit_summary: 'Chapter 1: Opening (drafted)',
  })

  assert.equal(draft.isPublished, false)
  assert.equal(draft.publishedAt, null)
  assert.equal(draft.lastPublishedAt, null)
  assert.equal(draft.lastEditedAt, '2026-12-05T14:30:00.000Z')
  assert.equal(draft.lastEditSummary, 'Chapter 1: Opening (drafted)')

  const fallbackSummary = deriveEditSummary('chapter_updated', {
    chapter_number: 4,
    chapter_title: 'Glass Corridor',
  })
  assert.equal(fallbackSummary, 'Chapter 4: Glass Corridor (edited)')

  const pub = resolvePublishAndEditDates({
    created_at: '2026-12-01T10:00:00.000Z',
    published_at: '2026-12-02T09:00:00.000Z',
    last_published_at: '2026-12-10T18:00:00.000Z',
    last_activity_at: '2026-12-11T12:00:00.000Z',
    last_activity_type: 'work_metadata_updated',
    last_activity_detail: { summaryText: 'Synopsis updated' },
  })
  assert.equal(pub.isPublished, true)
  assert.equal(pub.publishedAt, '2026-12-02T09:00:00.000Z')
  assert.equal(pub.lastPublishedAt, '2026-12-10T18:00:00.000Z')
  assert.equal(pub.lastEditedAt, '2026-12-11T12:00:00.000Z')
  assert.equal(pub.lastEditSummary, 'Synopsis updated')
  assert.notEqual(formatAdminDateTime(pub.publishedAt), 'Not set')
  assert.equal(formatAdminDateTime(null), 'Not set')
})

test('adminWorkHelpers: computeWorkReconciliations flags counter vs table deltas accurately', () => {
  const rows = computeWorkReconciliations({
    storedViews: 250,
    uniqueViewsTableCount: 200,
    storedImpressions: 1000,
    uniqueImpressionsTableCount: 1000,
    storedLikes: 45,
    backingLikesCount: 40,
    storedSaves: 12,
    bookmarksTableCount: 12,
    storedComments: 3,
    commentsTableCount: null,
  })

  const byKey = Object.fromEntries(rows.map((r) => [r.key, r]))
  assert.equal(byKey.views.delta, 50)
  assert.equal(byKey.views.hasDiscrepancy, true)
  assert.equal(byKey.impressions.delta, 0)
  assert.equal(byKey.impressions.hasDiscrepancy, false)
  assert.equal(byKey.hearts.delta, 5)
  assert.equal(byKey.hearts.hasDiscrepancy, true)
  assert.equal(byKey.saves.hasDiscrepancy, false)
  assert.equal(byKey.comments.delta, null)
  assert.equal(byKey.comments.hasDiscrepancy, false)
})

test('Migration 20261213000040: counter updates do NOT overwrite last_edited_at, editorial edits DO', async () => {
  const db = new PGlite()
  const migrationSql = fs.readFileSync(
    path.join(REPO_ROOT, 'supabase/migrations/20261213000040_work_publish_and_edit_tracking.sql'),
    'utf-8'
  )

  // Setup minimal schema matching works, acts, chapters, and work_activity_type enum
  await db.exec(`
    CREATE TYPE work_activity_type AS ENUM (
      'work_created',
      'work_metadata_updated',
      'act_created',
      'act_updated',
      'chapter_drafted',
      'chapter_updated',
      'chapter_published'
    );

    CREATE TABLE public.works (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      title TEXT NOT NULL,
      slug TEXT NOT NULL,
      description TEXT,
      cover_image_path TEXT,
      category_id UUID,
      status TEXT NOT NULL DEFAULT 'ongoing',
      visibility TEXT NOT NULL DEFAULT 'draft',
      publication_status TEXT NOT NULL DEFAULT 'draft',
      is_indexable BOOLEAN NOT NULL DEFAULT true,
      language TEXT NOT NULL DEFAULT 'en',
      content_rating TEXT NOT NULL DEFAULT 'general',
      content_warning_required BOOLEAN NOT NULL DEFAULT false,
      content_warning_text TEXT,
      curated_collections TEXT[] DEFAULT ARRAY[]::TEXT[],
      author_id UUID,
      word_count INTEGER NOT NULL DEFAULT 0,
      chapter_count INTEGER NOT NULL DEFAULT 0,
      view_count BIGINT NOT NULL DEFAULT 0,
      impression_count BIGINT NOT NULL DEFAULT 0,
      like_count BIGINT NOT NULL DEFAULT 0,
      save_count BIGINT NOT NULL DEFAULT 0,
      comment_count BIGINT NOT NULL DEFAULT 0,
      trending_marked_by_admin BOOLEAN NOT NULL DEFAULT false,
      published_at TIMESTAMPTZ,
      last_published_at TIMESTAMPTZ,
      last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_activity_type work_activity_type NOT NULL DEFAULT 'work_created',
      last_activity_detail JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE public.acts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      work_id UUID NOT NULL REFERENCES public.works(id) ON DELETE CASCADE,
      act_number INTEGER NOT NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'published',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE public.chapters (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      work_id UUID NOT NULL REFERENCES public.works(id) ON DELETE CASCADE,
      act_id UUID REFERENCES public.acts(id) ON DELETE SET NULL,
      chapter_number INTEGER NOT NULL,
      title TEXT NOT NULL,
      slug TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      excerpt TEXT,
      word_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'draft',
      is_indexable BOOLEAN NOT NULL DEFAULT true,
      view_count BIGINT NOT NULL DEFAULT 0,
      like_count BIGINT NOT NULL DEFAULT 0,
      published_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `)

  // Execute migration 40 directly in PGlite
  await db.exec(migrationSql)

  // Insert test work and backdated editorial timestamp
  const baselineIso = '2026-12-01T10:00:00.000Z'
  const wRes = await db.query(
    `INSERT INTO public.works (title, slug, created_at, updated_at, last_activity_at)
     VALUES ('Winter Ledger', 'winter-ledger', $1, $1, $1)
     RETURNING id`,
    [baselineIso]
  )
  const workId = wRes.rows[0].id
  await db.query(`UPDATE public.works SET last_edited_at = $1, last_activity_at = $1 WHERE id = $2`, [
    baselineIso,
    workId,
  ])

  const chRes = await db.query(
    `INSERT INTO public.chapters (work_id, chapter_number, title, slug, content, created_at, updated_at, last_edited_at)
     VALUES ($1, 1, 'Prologue', 'prologue', 'Initial text', $2, $2, $2)
     RETURNING id`,
    [workId, baselineIso]
  )
  const chapterId = chRes.rows[0].id

  // Reset baseline after chapter insert so we can observe counter updates cleanly
  await db.query(
    `UPDATE public.works SET last_edited_at = $1, last_activity_at = $1, last_edit_summary = 'Initial' WHERE id = $2`,
    [baselineIso, workId]
  )

  // 1. Simulate counter-only updates (admin impressions adjust, views, hearts, saves)
  await db.query(`UPDATE public.works SET impression_count = 5000, view_count = 320, like_count = 19, save_count = 8 WHERE id = $1`, [
    workId,
  ])
  await db.query(`UPDATE public.chapters SET view_count = 150, like_count = 12 WHERE id = $1`, [
    chapterId,
  ])

  const afterCounters = await db.query(
    `SELECT last_edited_at, last_edit_summary, impression_count FROM public.works WHERE id = $1`,
    [workId]
  )
  assert.equal(Number(afterCounters.rows[0].impression_count), 5000)
  assert.equal(
    new Date(afterCounters.rows[0].last_edited_at).toISOString(),
    baselineIso,
    'Counter updates must NOT advance works.last_edited_at'
  )
  assert.equal(afterCounters.rows[0].last_edit_summary, 'Initial')

  // 2. Simulate an actual chapter content edit
  await db.query(
    `UPDATE public.chapters SET content = 'Updated prose paragraph', word_count = 3 WHERE id = $1`,
    [chapterId]
  )

  const afterChapterEdit = await db.query(
    `SELECT last_edited_at, last_edit_summary FROM public.works WHERE id = $1`,
    [workId]
  )
  assert.ok(
    new Date(afterChapterEdit.rows[0].last_edited_at).getTime() > new Date(baselineIso).getTime(),
    'Real chapter content edit must advance works.last_edited_at'
  )
  assert.ok(
    String(afterChapterEdit.rows[0].last_edit_summary).includes('Chapter 1: Prologue (edited)'),
    'Bubble-up trigger must set descriptive last_edit_summary'
  )

  // 3. Simulate an editorial title edit on work after resetting last_edited_at
  await db.query(`UPDATE public.works SET last_edited_at = $1 WHERE id = $2`, [baselineIso, workId])
  await db.query(`UPDATE public.works SET title = 'Winter Ledger (Revised)' WHERE id = $1`, [workId])
  const afterTitleEdit = await db.query(`SELECT last_edited_at FROM public.works WHERE id = $1`, [
    workId,
  ])
  assert.ok(
    new Date(afterTitleEdit.rows[0].last_edited_at).getTime() > new Date(baselineIso).getTime(),
    'Editorial work title update must advance works.last_edited_at'
  )
})

test('Admin server functions & UI wiring: full details, impressions adjust, and publish/edit columns', async () => {
  const adminTs = fs.readFileSync(path.join(REPO_ROOT, 'src/server/admin.ts'), 'utf-8')
  const adminPanelTsx = fs.readFileSync(path.join(REPO_ROOT, 'src/routes/secret-adminpanel.tsx'), 'utf-8')
  const adminWorksSectionTsx = fs.readFileSync(path.join(REPO_ROOT, 'src/components/admin/AdminWorksSection.tsx'), 'utf-8')
  const editorTsx = fs.readFileSync(path.join(REPO_ROOT, 'src/routes/admin-work-editor.$workId.tsx'), 'utf-8')
  const modalTsx = fs.readFileSync(path.join(REPO_ROOT, 'src/components/AdminWorkDetailsModal.tsx'), 'utf-8')
  const imprModalTsx = fs.readFileSync(path.join(REPO_ROOT, 'src/components/ImpressionsAdjustmentModal.tsx'), 'utf-8')

  assert.match(adminTs, /export const getAdminWorkFullDetailsServerFn/)
  assert.match(adminTs, /export const getAdminWorkImpressionsServerFn/)
  assert.match(adminTs, /export const adminUpdateWorkImpressionsServerFn/)

  assert.match(adminWorksSectionTsx, /Published \/ Last Edit/)
  assert.match(adminPanelTsx, /AdminWorkDetailsModal/)
  assert.match(adminPanelTsx, /ImpressionsAdjustmentModal/)

  assert.match(editorTsx, /System Details & Audit/)
  assert.match(editorTsx, /Adjust Impressions/)
  assert.match(editorTsx, /ImpressionsAdjustmentModal/)

  assert.match(modalTsx, /Preview Text/)
  assert.match(modalTsx, /First Published/)
  assert.match(modalTsx, /Last Editorial Edit/)

  assert.match(imprModalTsx, /adminUpdateWorkImpressionsServerFn/)
  assert.match(imprModalTsx, /getAdminWorkImpressionsServerFn/)
})

test('Work Status Sync & Caching: client cache helper and server cache invalidation wiring', async () => {
  const {
    getCachedClientStory,
    setCachedClientStory,
    clearClientStoryCache,
  } = await import('../src/lib/storyClientCache.ts')

  clearClientStoryCache()
  setCachedClientStory(['work-1', 'test-book-nmnp9'], {
    work: { id: 'work-1', slug: 'test-book-nmnp9', publicationStatus: 'published' },
  })
  assert.equal(getCachedClientStory('test-book-nmnp9')?.work?.publicationStatus, 'published')
  assert.equal(getCachedClientStory('work-1')?.work?.slug, 'test-book-nmnp9')

  clearClientStoryCache('work-1')
  assert.equal(getCachedClientStory('test-book-nmnp9'), null)
  assert.equal(getCachedClientStory('work-1'), null)

  const worksTs = fs.readFileSync(path.join(REPO_ROOT, 'src/server/works.ts'), 'utf-8')
  const writerTs = fs.readFileSync(path.join(REPO_ROOT, 'src/server/writer.ts'), 'utf-8')
  const contestsTs = fs.readFileSync(path.join(REPO_ROOT, 'src/server/contests.ts'), 'utf-8')
  const adminTs = fs.readFileSync(path.join(REPO_ROOT, 'src/server/admin.ts'), 'utf-8')

  assert.match(worksTs, /export function invalidateAllWorkCaches/)
  assert.match(worksTs, /trendingWorksCache\.clear\(\)/)
  assert.match(worksTs, /bingeableWorksCache\.clear\(\)/)
  assert.match(writerTs, /w\.publication_status === 'published' && \(w\.visibility === 'public' \|\| w\.visibility === 'unlisted'\)/)
  assert.match(writerTs, /clearPlatformWorksCache\(\)/)
  assert.match(contestsTs, /isActiveContestParticipantEntry/)
  assert.match(contestsTs, /String\(work\.publication_status \|\| ''\)\.toLowerCase\(\) === 'published'/)
  assert.match(contestsTs, /export function clearContestCaches/)
  assert.match(adminTs, /invalidateAllWorkCaches/)
})

test('Admin edits never appear in Last Edit: helpers filter historical admin summaries and server restores snapshots', async () => {
  assert.equal(isAdminAuthoredEdit({ summaryText: 'Manuscript details updated by administrator' }, null), true)
  assert.equal(isAdminAuthoredEdit({ summaryText: 'Chapter "Ch 1" removed by admin' }, null), true)
  assert.equal(isAdminAuthoredEdit({ summaryText: 'Cover image updated by administrator' }, null), true)
  assert.equal(isAdminAuthoredEdit({ action: 'work_reassigned' }, null), true)
  assert.equal(isAdminAuthoredEdit({ summaryText: 'Manuscript details updated by author' }, null), false)
  assert.equal(isAdminAuthoredEdit(null, 'Chapter 1: Prologue (edited)'), false)

  const hiddenHistorical = resolvePublishAndEditDates({
    created_at: '2026-12-01T10:00:00.000Z',
    published_at: '2026-12-02T10:00:00.000Z',
    visibility: 'public',
    publication_status: 'published',
    last_activity_at: '2026-12-20T12:44:26.500Z',
    last_activity_type: 'work_metadata_updated',
    last_activity_detail: { summaryText: 'Manuscript details updated by administrator' },
  })
  assert.equal(hiddenHistorical.lastEditedAt, null)
  assert.equal(hiddenHistorical.lastEditSummary, null)

  const authorEdit = resolvePublishAndEditDates({
    created_at: '2026-12-01T10:00:00.000Z',
    published_at: '2026-12-02T10:00:00.000Z',
    visibility: 'public',
    publication_status: 'published',
    last_activity_at: '2026-12-30T13:05:12.758Z',
    last_activity_type: 'work_metadata_updated',
    last_activity_detail: { summaryText: 'Manuscript details updated by author' },
  })
  assert.equal(authorEdit.lastEditedAt, '2026-12-30T13:05:12.758Z')
  assert.equal(authorEdit.lastEditSummary, 'Manuscript details updated by author')

  const { executeAdminUpdateWorkCover, generateAdminToken } = await import('../src/server/admin.ts')
  const { token } = generateAdminToken()
  const preEdit = {
    last_activity_at: '2026-12-10T09:00:00.000Z',
    last_activity_type: 'chapter_updated',
    last_activity_detail: { chapter_number: 2, chapter_title: 'The Letter' },
    last_edited_at: '2026-12-10T09:00:00.000Z',
    last_edit_summary: 'Chapter 2: The Letter (edited)',
  }
  const updateCalls = []
  const mockAdmin = {
    from(table) {
      assert.equal(table, 'works')
      return {
        select() { return this },
        eq() { return this },
        maybeSingle: async () => ({ data: { id: '11111111-1111-1111-1111-111111111111', slug: 's', ...preEdit }, error: null }),
        update(payload) {
          updateCalls.push(payload)
          return {
            eq() {
              return {
                select() {
                  return {
                    maybeSingle: async () => ({
                      data: { id: '11111111-1111-1111-1111-111111111111', slug: 's', cover_image_path: payload.cover_image_path },
                      error: null,
                    }),
                  }
                },
                then(resolve) {
                  return resolve({ error: null })
                },
              }
            },
          }
        },
      }
    },
  }

  await executeAdminUpdateWorkCover(
    { adminToken: token, workId: '11111111-1111-1111-1111-111111111111', coverImageUrl: 'https://cdn.example.com/new.webp' },
    mockAdmin
  )
  assert.equal(updateCalls.length, 2)
  assert.deepEqual(updateCalls[0], { cover_image_path: 'https://cdn.example.com/new.webp' })
  assert.deepEqual(updateCalls[1], {
    last_activity_at: preEdit.last_activity_at,
    last_activity_type: preEdit.last_activity_type,
    last_activity_detail: preEdit.last_activity_detail,
    last_edited_at: preEdit.last_edited_at,
    last_edit_summary: preEdit.last_edit_summary,
  })

  // Opening story editor must NOT fall back to work.updatedAt for "Last Edit:"
  const editorSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/routes/admin-work-editor.$workId.tsx'), 'utf-8')
  assert.equal(editorSrc.includes('formatAdminDateTime((work as any).updatedAt)'), false)
  assert.equal(editorSrc.includes('fullCh?.lastEditedAt ?? (ch as any).updatedAt'), false)

  // executeGetAdminWorkFullDetails must also suppress admin-authored lastActivity*
  const adminSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/server/admin.ts'), 'utf-8')
  assert.match(adminSrc, /lastActivityAt: isAdminAuthoredEdit\(activityDetailObj/)
})
