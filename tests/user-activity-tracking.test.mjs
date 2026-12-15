import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { executeRecordUserPresence } from '../src/server/authors.ts'
import { computeUserActivitySummary } from '../src/server/admin.ts'

test('Presence Heartbeat Security & DB Error Handling: requires matching Clerk session and surfaces Supabase errors', async () => {
  const unauthRes = await executeRecordUserPresence('user_123', {
    getAuthState: async () => ({ userId: null }),
  })
  assert.equal(unauthRes.success, false)
  assert.equal(unauthRes.unauthorized, true)

  const spoofRes = await executeRecordUserPresence('user_other', {
    getAuthState: async () => ({ userId: 'user_real' }),
  })
  assert.equal(spoofRes.success, false)
  assert.equal(spoofRes.unauthorized, true)

  const rateMap = new Map()
  const dbFailRes = await executeRecordUserPresence('user_real', {
    getAuthState: async () => ({ userId: 'user_real' }),
    rateLimitMap: rateMap,
    now: () => 1_700_000_000_000,
    createAdminClient: () => ({
      from: () => ({
        update: () => ({
          eq: async () => ({ error: { message: 'column profiles.last_seen_at does not exist' } }),
        }),
      }),
    }),
  })
  assert.equal(dbFailRes.success, false)
  assert.match(dbFailRes.error || '', /last_seen_at/i)
  assert.equal(rateMap.has('user_real'), false, 'Failed DB write must NOT consume 60s throttle slot')

  let updatedPayload = null
  const okRes = await executeRecordUserPresence('user_real', {
    getAuthState: async () => ({ userId: 'user_real' }),
    rateLimitMap: rateMap,
    now: () => 1_700_000_000_000,
    createAdminClient: () => ({
      from: () => ({
        update: (vals) => {
          updatedPayload = vals
          return {
            eq: async () => ({ error: null }),
          }
        },
      }),
    }),
  })
  assert.equal(okRes.success, true)
  assert.ok(updatedPayload?.last_seen_at)

  const throttledRes = await executeRecordUserPresence('user_real', {
    getAuthState: async () => ({ userId: 'user_real' }),
    rateLimitMap: rateMap,
    now: () => 1_700_000_030_000, // 30s later
  })
  assert.equal(throttledRes.success, true)
  assert.equal(throttledRes.throttled, true)
})

test('computeUserActivitySummary: picks latest across Clerk last_active_at, sign-in, heartbeat, reading, and work edits while isolating mocks', () => {
  const nowMs = Date.UTC(2026, 11, 15, 10, 0, 0)

  // Signed in 20 days ago, but active via Clerk session 2 minutes ago -> MUST be online!
  const activeViaSession = computeUserActivitySummary({
    clerkLastSignInAt: nowMs - 20 * 24 * 60 * 60 * 1000,
    clerkLastActiveAt: nowMs - 2 * 60 * 1000,
    nowMs,
  })
  assert.equal(activeViaSession.activeStatus, 'online')
  assert.equal(activeViaSession.lastSignInAt, new Date(nowMs - 20 * 24 * 60 * 60 * 1000).toISOString())
  assert.equal(activeViaSession.lastSeenAt, new Date(nowMs - 2 * 60 * 1000).toISOString())

  // Edited a chapter 3 hours ago -> today
  const editedToday = computeUserActivitySummary({
    clerkLastSignInAt: nowMs - 14 * 24 * 60 * 60 * 1000,
    workTimestamps: [new Date(nowMs - 3 * 60 * 60 * 1000).toISOString()],
    nowMs,
  })
  assert.equal(editedToday.activeStatus, 'today')

  // Read a book 4 days ago -> this_week
  const readThisWeek = computeUserActivitySummary({
    readingTimestamps: [new Date(nowMs - 4 * 24 * 60 * 60 * 1000).toISOString()],
    nowMs,
  })
  assert.equal(readThisWeek.activeStatus, 'this_week')

  // No recent signals -> dormant
  const dormantUser = computeUserActivitySummary({
    clerkLastSignInAt: nowMs - 10 * 24 * 60 * 60 * 1000,
    nowMs,
  })
  assert.equal(dormantUser.activeStatus, 'dormant')

  // Mock persona with recent work must STILL stay dormant
  const mockPersona = computeUserActivitySummary({
    profileLastSeenAt: new Date(nowMs).toISOString(),
    isMock: true,
    nowMs,
  })
  assert.equal(mockPersona.activeStatus, 'dormant')
})

test('Activity Tracking Migration & Wiring Invariants: DEFAULT NULL migration, Clerk pagination, and Admin UI Last Login display', () => {
  const migSql = fs.readFileSync(
    path.resolve('supabase/migrations/20261215000046_user_last_seen_at.sql'),
    'utf8'
  )
  assert.ok(migSql.includes('DEFAULT NULL'), 'profiles.last_seen_at migration must default to NULL so dormant rows are never faked as online')

  const adminTs = fs.readFileSync(path.resolve('src/server/admin.ts'), 'utf8')
  assert.ok(adminTs.includes('offset=${offset}'), 'Admin Clerk user sync must paginate beyond first 100 users')
  assert.ok(adminTs.includes('last_active_at'), 'Admin user activity calculation must include Clerk last_active_at')

  const usersUi = fs.readFileSync(path.resolve('src/components/admin/AdminUsersSection.tsx'), 'utf8')
  assert.ok(usersUi.includes('lastSignInAt'), 'AdminUsersSection must render explicit Last Login timestamp')
})
