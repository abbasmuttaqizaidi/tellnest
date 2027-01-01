import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { distributeTotalAcrossChapters } from '../src/lib/adminMetricDistributor.ts'

const rootDir = process.cwd()

test('distributeTotalAcrossChapters: distributes 5000 strictly within 400-1800 across 6 chapters', () => {
  for (let run = 0; run < 100; run++) {
    const res = distributeTotalAcrossChapters({
      chapterCount: 6,
      targetTotal: 5000,
      minPerChapter: 400,
      maxPerChapter: 1800,
    })
    assert.equal(res.ok, true)
    assert.equal(res.values.length, 6)
    assert.equal(
      res.values.reduce((a, b) => a + b, 0),
      5000
    )
    assert.equal(res.total, 5000)
    for (const v of res.values) {
      assert.ok(Number.isInteger(v))
      assert.ok(v >= 400, `Expected ${v} >= 400`)
      assert.ok(v <= 1800, `Expected ${v} <= 1800`)
    }
  }
})

test('distributeTotalAcrossChapters: produces genuinely random distinct values (not uniform/same)', () => {
  const spreads = []
  for (let run = 0; run < 50; run++) {
    const res = distributeTotalAcrossChapters({
      chapterCount: 6,
      targetTotal: 5000,
      minPerChapter: 400,
      maxPerChapter: 1800,
    })
    assert.equal(res.ok, true)
    assert.equal(new Set(res.values).size, 6, `Expected 6 distinct chapter values, got ${JSON.stringify(res.values)}`)
    spreads.push(res.max - res.min)
  }

  const avgSpread = spreads.reduce((a, b) => a + b, 0) / spreads.length
  assert.ok(avgSpread > 350, `Expected wide random spread (>350), got avg spread ${avgSpread.toFixed(1)}`)

  // Small range too (e.g. likes: total 100 across 5 chapters, range 5-40)
  const likesRes = distributeTotalAcrossChapters({
    chapterCount: 5,
    targetTotal: 100,
    minPerChapter: 5,
    maxPerChapter: 40,
  })
  assert.equal(likesRes.ok, true)
  assert.equal(likesRes.total, 100)
  assert.equal(new Set(likesRes.values).size, 5, `Expected distinct likes across chapters, got ${JSON.stringify(likesRes.values)}`)
})

test('distributeTotalAcrossChapters: handles exact boundary and single-chapter edge cases', () => {
  const exactMin = distributeTotalAcrossChapters({
    chapterCount: 5,
    targetTotal: 2000,
    minPerChapter: 400,
    maxPerChapter: 1000,
  })
  assert.equal(exactMin.ok, true)
  assert.deepEqual(exactMin.values, [400, 400, 400, 400, 400])

  const exactMax = distributeTotalAcrossChapters({
    chapterCount: 3,
    targetTotal: 5400,
    minPerChapter: 100,
    maxPerChapter: 1800,
  })
  assert.equal(exactMax.ok, true)
  assert.deepEqual(exactMax.values, [1800, 1800, 1800])

  const single = distributeTotalAcrossChapters({
    chapterCount: 1,
    targetTotal: 750,
    minPerChapter: 400,
    maxPerChapter: 1800,
  })
  assert.equal(single.ok, true)
  assert.deepEqual(single.values, [750])

  const zero = distributeTotalAcrossChapters({
    chapterCount: 4,
    targetTotal: 0,
    minPerChapter: 0,
    maxPerChapter: 500,
  })
  assert.equal(zero.ok, true)
  assert.deepEqual(zero.values, [0, 0, 0, 0])
})

test('distributeTotalAcrossChapters: rejects invalid and infeasible totals without exceeding range', () => {
  const tooLow = distributeTotalAcrossChapters({
    chapterCount: 5,
    targetTotal: 1500,
    minPerChapter: 400,
    maxPerChapter: 1800,
  })
  assert.equal(tooLow.ok, false)
  assert.equal(tooLow.minPossible, 2000)

  const tooHigh = distributeTotalAcrossChapters({
    chapterCount: 2,
    targetTotal: 5000,
    minPerChapter: 400,
    maxPerChapter: 1800,
  })
  assert.equal(tooHigh.ok, false)
  assert.equal(tooHigh.maxPossible, 3600)

  const badRange = distributeTotalAcrossChapters({
    chapterCount: 3,
    targetTotal: 1000,
    minPerChapter: 500,
    maxPerChapter: 200,
  })
  assert.equal(badRange.ok, false)

  const noChapters = distributeTotalAcrossChapters({
    chapterCount: 0,
    targetTotal: 100,
    minPerChapter: 0,
    maxPerChapter: 100,
  })
  assert.equal(noChapters.ok, false)
})

test('Security Audit: views/likes editing and auto-distribution are strictly admin-only', () => {
  const adminTs = fs.readFileSync(path.join(rootDir, 'src/server/admin.ts'), 'utf8')
  const viewsModal = fs.readFileSync(path.join(rootDir, 'src/components/ViewsBreakdownModal.tsx'), 'utf8')
  const heartsModal = fs.readFileSync(path.join(rootDir, 'src/components/HeartsBreakdownModal.tsx'), 'utf8')
  const distPanel = fs.readFileSync(
    path.join(rootDir, 'src/components/admin/AdminMetricDistributePanel.tsx'),
    'utf8'
  )
  const readRoute = fs.readFileSync(path.join(rootDir, 'src/routes/read.$workId.$chapterId.tsx'), 'utf8')
  const workRoute = fs.readFileSync(path.join(rootDir, 'src/routes/works.$workId.tsx'), 'utf8')

  // All 4 server endpoints require valid HMAC admin token
  for (const fnName of [
    'adminAdjustViewsServerFn',
    'adminBatchSaveViewsServerFn',
    'adminAdjustHeartsServerFn',
    'adminBatchSaveHeartsServerFn',
  ]) {
    const startIdx = adminTs.indexOf(`export const ${fnName}`)
    assert.ok(startIdx > -1, `${fnName} must exist`)
    const slice = adminTs.slice(startIdx, startIdx + 900)
    assert.ok(slice.includes('isValidAdminToken(adminToken)'), `${fnName} must verify isValidAdminToken`)
  }

  // Both modals default allowAdminAdjust to false and gate editor/distribution behind canAdminAdjust
  assert.ok(viewsModal.includes('allowAdminAdjust = false'))
  assert.ok(viewsModal.includes('const canAdminAdjust = Boolean(allowAdminAdjust && adminToken)'))
  assert.ok(viewsModal.includes('canAdminAdjust && (localWork.chapters || []).length > 0'))

  assert.ok(heartsModal.includes('allowAdminAdjust = false'))
  assert.ok(heartsModal.includes('const canAdminAdjust = Boolean(allowAdminAdjust && adminToken)'))
  assert.ok(heartsModal.includes('canAdminAdjust && chaptersList.length > 0'))

  // Public reader route is strictly read-only
  assert.ok(readRoute.includes('<ViewsBreakdownModal'))
  assert.ok(readRoute.includes('allowAdminAdjust={false}'))

  // Public work route only mounts HeartsBreakdownModal inside admin-gated modal flag with adminToken
  const heartsIdx = workRoute.indexOf('<HeartsBreakdownModal')
  assert.ok(heartsIdx > -1)
  const workContext = workRoute.slice(heartsIdx - 120, heartsIdx + 240)
  assert.ok(workContext.includes('showAdminHeartsModal'))
  assert.ok(workContext.includes('adminToken={adminToken}'))

  // No Sparkles icon used
  assert.equal(heartsModal.includes('Sparkles'), false)
  assert.equal(viewsModal.includes('Sparkles'), false)
  assert.equal(distPanel.includes('Sparkles'), false)
})
