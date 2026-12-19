import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { executeGetWriterWorks } from '../src/server/writer.ts'

// ==============================================================================
// HatchPen Unique Story Impressions Test Suite
// ==============================================================================

test('Unique Story Impressions: Schema enforces 1 impression per viewer per work', async () => {
  const db = new PGlite()

  // 1. Create works table
  await db.query(`
    CREATE TABLE works (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      title TEXT NOT NULL,
      impression_count BIGINT NOT NULL DEFAULT 0
    );
  `)

  // 2. Create unique_impressions table
  await db.exec(`
    CREATE TABLE unique_impressions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      viewer_key TEXT NOT NULL,
      work_id UUID NOT NULL REFERENCES works(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE UNIQUE INDEX uq_unique_impressions_viewer_work 
      ON unique_impressions(viewer_key, work_id);
  `)

  // 3. Insert a test story
  const workRes = await db.query(`
    INSERT INTO works (title) VALUES ('The Cold Perimeter') RETURNING id;
  `)
  const workId = workRes.rows[0].id

  // 4. User visits on Laptop (viewerKey = u-user123)
  const laptopViewer = 'u-user123'
  let isNewImpressionLaptop = false

  try {
    await db.query(`
      INSERT INTO unique_impressions (viewer_key, work_id) 
      VALUES ($1, $2);
    `, [laptopViewer, workId])
    isNewImpressionLaptop = true
    await db.query(`
      UPDATE works SET impression_count = impression_count + 1 WHERE id = $1;
    `, [workId])
  } catch (err) {
    if (err.code === '23505') isNewImpressionLaptop = false
  }

  assert.equal(isNewImpressionLaptop, true, 'First visit on laptop must increment impression')

  // Check count in DB
  const countAfterLaptop = await db.query(`SELECT impression_count FROM works WHERE id = $1;`, [workId])
  assert.equal(Number(countAfterLaptop.rows[0].impression_count), 1, 'Impression count should be 1')

  // 5. Same User visits on Mobile (same viewerKey = u-user123)
  const mobileViewer = 'u-user123' // Same user logged in on mobile
  let isNewImpressionMobile = false

  try {
    await db.query(`
      INSERT INTO unique_impressions (viewer_key, work_id) 
      VALUES ($1, $2);
    `, [mobileViewer, workId])
    isNewImpressionMobile = true
    await db.query(`
      UPDATE works SET impression_count = impression_count + 1 WHERE id = $1;
    `, [workId])
  } catch (err) {
    // Unique violation caught
    if (err.code === '23505' || String(err).includes('unique constraint') || String(err).includes('duplicate key')) {
      isNewImpressionMobile = false
    }
  }

  assert.equal(isNewImpressionMobile, false, 'Second visit from mobile by same user must be blocked by duplicate key')

  // Check count in DB - MUST STILL BE 1
  const countAfterMobile = await db.query(`SELECT impression_count FROM works WHERE id = $1;`, [workId])
  assert.equal(Number(countAfterMobile.rows[0].impression_count), 1, 'Impression count must NOT increase on mobile visit')

  // 6. User reloads laptop page 10 times
  for (let i = 0; i < 10; i++) {
    try {
      await db.query(`
        INSERT INTO unique_impressions (viewer_key, work_id) 
        VALUES ($1, $2);
      `, [laptopViewer, workId])
      await db.query(`
        UPDATE works SET impression_count = impression_count + 1 WHERE id = $1;
      `, [workId])
    } catch {}
  }

  const countAfterReloads = await db.query(`SELECT impression_count FROM works WHERE id = $1;`, [workId])
  assert.equal(Number(countAfterReloads.rows[0].impression_count), 1, 'Impression count must NOT increase on repeated reloads')

  // 7. A Different User visits (viewerKey = u-user456)
  const secondUser = 'u-user456'
  await db.query(`
    INSERT INTO unique_impressions (viewer_key, work_id) 
    VALUES ($1, $2);
  `, [secondUser, workId])
  await db.query(`
    UPDATE works SET impression_count = impression_count + 1 WHERE id = $1;
  `, [workId])

  const countAfterSecondUser = await db.query(`SELECT impression_count FROM works WHERE id = $1;`, [workId])
  assert.equal(Number(countAfterSecondUser.rows[0].impression_count), 2, 'Impression count must increase to 2 for distinct user')
})

test('Writer Studio Metrics: executeGetWriterWorks exposes impressionCount, likeCount, and totalReads for every novel', async () => {
  const mockAdmin = {
    from: (table) => {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: 'prof-1', clerk_user_id: 'user_test_metrics', username: 'writer1', display_name: 'Writer 1' },
                error: null,
              }),
            }),
          }),
        }
      }
      if (table === 'works') {
        return {
          select: () => ({
            eq: () => ({
              order: async () => ({
                data: [
                  {
                    id: 'work-metrics-1',
                    title: 'Midnight Ledger',
                    slug: 'midnight-ledger',
                    description: 'Test synopsis',
                    cover_image_path: null,
                    status: 'ongoing',
                    visibility: 'public',
                    publication_status: 'published',
                    published_at: new Date().toISOString(),
                    chapter_count: 2,
                    word_count: 1500,
                    view_count: 342,
                    impression_count: 1280,
                    save_count: 19,
                    like_count: 47,
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                    last_activity_at: new Date().toISOString(),
                    category: { id: 'cat-1', name: 'Novels', slug: 'novels' },
                    chapters: [{ id: 'ch-1', chapter_number: 1, title: 'Ch 1', status: 'published', updated_at: new Date().toISOString() }],
                  },
                ],
                error: null,
              }),
            }),
          }),
        }
      }
      return {
        select: () => ({
          in: () => ({
            eq: async () => ({ data: [], error: null }),
          }),
          eq: () => ({
            in: async () => ({ data: [], error: null }),
          }),
        }),
      }
    },
  }

  const res = await executeGetWriterWorks('user_test_metrics', { createAdminClient: () => mockAdmin })
  assert.equal(res.works.length, 1)
  assert.equal(res.works[0].impressionCount, 1280)
  assert.equal(res.works[0].likeCount, 47)
  assert.equal(res.works[0].totalReads, '342')
})

test('Novel Metrics UI: Impressions, Likes, and Views are rendered across Writer Studio, Manage, Analytics, and Folio pages', () => {
  const writeIndexSrc = fs.readFileSync(path.resolve('src/routes/write.index.tsx'), 'utf8')
  assert.ok(
    writeIndexSrc.includes('impressions') && writeIndexSrc.includes('likes') && writeIndexSrc.includes('views'),
    '/write cards must display impressions, likes, and views'
  )

  const manageSrc = fs.readFileSync(path.resolve('src/routes/write.manage.$workId.tsx'), 'utf8')
  assert.ok(
    manageSrc.includes('liveMetrics.impressionCount') &&
      manageSrc.includes('liveMetrics.likeCount') &&
      manageSrc.includes('liveMetrics.totalReads'),
    '/write/manage must display live impressions, likes, and views'
  )

  const analyticsSrc = fs.readFileSync(path.resolve('src/routes/write.analytics.$workId.tsx'), 'utf8')
  assert.ok(
    analyticsSrc.includes('Total Views') &&
      analyticsSrc.includes('Story Impressions') &&
      analyticsSrc.includes('Total Likes'),
    '/write/analytics must display Total Views, Story Impressions, and Total Likes'
  )

  const folioSrc = fs.readFileSync(path.resolve('src/routes/works.$workId.tsx'), 'utf8')
  assert.ok(
    folioSrc.includes('workImpressionCount') &&
      folioSrc.includes('workHeartCount') &&
      folioSrc.includes('work.totalReads'),
    '/works/$workId must display live views, likes, and author impressions'
  )
})

test('Story Metrics Guide SEO Page: Route, FAQPage Schema, Sitemap, Robots, and Footer Links', () => {
  const guideSrc = fs.readFileSync(path.resolve('src/routes/story-metrics-guide.tsx'), 'utf8')
  assert.ok(
    guideSrc.includes("createFileRoute('/story-metrics-guide')") &&
      guideSrc.includes('canonicalUrl: \'https://hatchpen.com/story-metrics-guide\'') &&
      guideSrc.includes("'@type': 'FAQPage'") &&
      guideSrc.includes("'@type': 'Article'") &&
      !guideSrc.includes('noindex: true'),
    'story-metrics-guide must be indexable with canonical URL, Article schema, and FAQPage schema'
  )
  assert.ok(
    guideSrc.includes('What Is the Difference Between Likes, Views, Impressions, and Saves on HatchPen Stories') &&
      guideSrc.includes('Library Saves'),
    'story-metrics-guide must include clear search-intent H1 heading and Library Saves explanation'
  )

  const sitemapSrc = fs.readFileSync(path.resolve('src/server/sitemap.ts'), 'utf8')
  assert.ok(sitemapSrc.includes('/story-metrics-guide'), 'sitemap.ts must include /story-metrics-guide')

  const robotsTxt = fs.readFileSync(path.resolve('public/robots.txt'), 'utf8')
  assert.ok(robotsTxt.includes('Allow: /story-metrics-guide'), 'robots.txt must allow /story-metrics-guide')

  const footerSrc = fs.readFileSync(path.resolve('src/components/Footer.tsx'), 'utf8')
  assert.ok(footerSrc.includes('to="/story-metrics-guide"'), 'Footer must link to /story-metrics-guide')
})
