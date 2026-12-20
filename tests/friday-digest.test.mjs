import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  buildUnsubscribeUrl,
  createUnsubscribeToken,
  verifyUnsubscribeToken,
} from '../src/lib/email/unsubscribeToken.ts'
import {
  FRIDAY_DIGEST_SENDER_EMAIL,
  FRIDAY_DIGEST_SUBJECT,
  buildFridayDigestEmail,
} from '../src/lib/email/fridayDigestTemplate.ts'
import {
  executeFridayDigestDispatch,
  executeUnsubscribeWeeklyDigest,
  fetchFridayDigestStories,
  fetchRealDigestRecipients,
  getFridayDigestAdminReport,
  getIstDateMeta,
  resolveFridayDigestFromSender,
  sendFridayDigestTestEmail,
} from '../src/server/fridayDigest.ts'
import { executeGetAdminFridayDigestReport } from '../src/server/admin.ts'
import { handleFridayDigestRequest } from '../src/server/cron-friday-digest-handler.ts'
import { handleEmailUnsubscribeRequest } from '../src/server/email-unsubscribe-handler.ts'

function createSampleStories(prefix, count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `${prefix}-${i + 1}`,
    slug: `${prefix}-story-${i + 1}`,
    title: `${prefix} Title ${i + 1}`,
    author: { name: `Author ${i + 1}`, createdAt: new Date().toISOString() },
    genre: i === 0 ? 'Mystery' : 'Literary Fiction',
    chaptersCount: i + 1,
    publishedChaptersCount: i + 1,
    visibility: 'Public',
    status: 'Ongoing',
    publishedAt: new Date().toISOString(),
    synopsis: `Synopsis for ${prefix} ${i + 1}`,
    cover: `https://res.cloudinary.com/demo/image/upload/${prefix}-${i + 1}.webp`,
  }))
}

test('Friday Digest Cron Auth: fail-closed on GET, missing credentials, and forged QStash signatures', async () => {
  const prevSecret = process.env.CRON_SECRET
  const prevQstashKey = process.env.QSTASH_CURRENT_SIGNING_KEY
  process.env.CRON_SECRET = 'test-friday-secret-xyz'
  process.env.QSTASH_CURRENT_SIGNING_KEY = 'sig_test_key_123'

  try {
    const getRes = await handleFridayDigestRequest(
      new Request('https://hatchpen.com/api/cron/friday-digest', { method: 'GET' })
    )
    assert.equal(getRes.status, 405)

    const unauthRes = await handleFridayDigestRequest(
      new Request('https://hatchpen.com/api/cron/friday-digest', { method: 'POST' })
    )
    assert.equal(unauthRes.status, 401)

    // Forged QStash signature MUST fail closed even when Bearer CRON_SECRET header is also supplied
    const forgedRes = await handleFridayDigestRequest(
      new Request('https://hatchpen.com/api/cron/friday-digest', {
        method: 'POST',
        headers: {
          'upstash-signature': 'forged.jwt.signature',
          authorization: 'Bearer test-friday-secret-xyz',
        },
      })
    )
    assert.equal(forgedRes.status, 401)

    // Valid Bearer CRON_SECRET works when upstash-signature is absent
    const okRes = await handleFridayDigestRequest(
      new Request('https://hatchpen.com/api/cron/friday-digest', {
        method: 'POST',
        headers: {
          authorization: 'Bearer test-friday-secret-xyz',
        },
      }),
      {
        dispatch: async () => ({
          success: true,
          weekKey: '2026-12-25',
          dateLabel: 'Dec 25, 2026',
          counts: { newVoices: 5, trending: 5, bingeable: 5, recipients: 10, sent: 10, failed: 0 },
        }),
      }
    )
    assert.equal(okRes.status, 200)
    const body = await okRes.json()
    assert.equal(body.authMethod, 'shared-secret')
    assert.equal(body.counts.sent, 10)
  } finally {
    process.env.CRON_SECRET = prevSecret
    process.env.QSTASH_CURRENT_SIGNING_KEY = prevQstashKey
  }
})

test('Unsubscribe Token & Endpoint: verifies HMAC tokens, rejects tampered tokens, and opts users out', async () => {
  const token = createUnsubscribeToken({
    clerkUserId: 'user_real_1',
    email: 'reader@example.com',
  })
  const verified = verifyUnsubscribeToken(token)
  assert.ok(verified)
  assert.equal(verified.clerkUserId, 'user_real_1')
  assert.equal(verified.email, 'reader@example.com')

  assert.equal(verifyUnsubscribeToken(`${token}tampered`), null)
  assert.equal(verifyUnsubscribeToken('invalid-token'), null)

  let updatedProfilePrefs = null
  let upsertedUserPref = null

  const mockAdmin = {
    from: (table) => {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: 'prof-1', preferences: { notifications: { inApp: true, emailDigest: true } } },
                error: null,
              }),
            }),
          }),
          update: (payload) => {
            updatedProfilePrefs = payload
            return { eq: async () => ({ error: null }) }
          },
        }
      }
      if (table === 'user_preferences') {
        return {
          upsert: async (payload) => {
            upsertedUserPref = payload
            return { error: null }
          },
        }
      }
      throw new Error(`Unexpected table: ${table}`)
    },
  }

  const unsubResult = await executeUnsubscribeWeeklyDigest({
    token,
    adminClient: mockAdmin,
  })
  assert.equal(unsubResult.success, true)
  assert.equal(updatedProfilePrefs.preferences.weeklyDigestOptOut, true)
  assert.equal(updatedProfilePrefs.preferences.notifications.emailDigest, false)
  assert.equal(upsertedUserPref.email_notifications_enabled, false)

  const getOk = await handleEmailUnsubscribeRequest(
    new Request(`https://hatchpen.com/api/email/unsubscribe?token=${encodeURIComponent(token)}`),
    { unsubscribeFn: async () => ({ success: true, email: 'reader@example.com' }) }
  )
  assert.equal(getOk.status, 200)
  const html = await getOk.text()
  assert.ok(html.includes('Unsubscribed from Friday Digest'))
  assert.ok(html.includes('reader@example.com'))

  const getBad = await handleEmailUnsubscribeRequest(
    new Request('https://hatchpen.com/api/email/unsubscribe?token=bad'),
    { unsubscribeFn: async () => ({ success: false, error: 'Invalid link' }) }
  )
  assert.equal(getBad.status, 400)
})

test('Real Recipient Filtering: includes only active non-mock users who have not opted out', async () => {
  const mockClerkUsers = [
    {
      id: 'user_active_real',
      first_name: 'Aarav',
      last_name: 'Mehta',
      banned: false,
      primary_email_address_id: 'em_1',
      email_addresses: [{ id: 'em_1', email_address: 'aarav@example.com' }],
    },
    {
      id: 'user_mock_persona',
      first_name: 'Mock',
      last_name: 'Persona',
      banned: false,
      email_addresses: [{ id: 'em_2', email_address: 'mock@example.com' }],
    },
    {
      id: 'user_opted_out_table',
      first_name: 'Neha',
      banned: false,
      email_addresses: [{ id: 'em_3', email_address: 'neha@example.com' }],
    },
    {
      id: 'user_opted_out_json',
      first_name: 'Rohan',
      banned: false,
      email_addresses: [{ id: 'em_4', email_address: 'rohan@example.com' }],
    },
    {
      id: 'user_banned',
      first_name: 'Banned',
      banned: true,
      email_addresses: [{ id: 'em_5', email_address: 'banned@example.com' }],
    },
    {
      id: 'user_suspended_profile',
      first_name: 'Suspended',
      banned: false,
      email_addresses: [{ id: 'em_6', email_address: 'suspended@example.com' }],
    },
  ]

  const mockAdmin = {
    from: (table) => {
      if (table === 'profiles') {
        return {
          select: async () => ({
            data: [
              { id: 'p1', clerk_user_id: 'user_active_real', display_name: 'Aarav Mehta', is_mock: false, account_status: 'active', preferences: {} },
              { id: 'p2', clerk_user_id: 'user_mock_persona', display_name: 'Mock', is_mock: true, account_status: 'active', preferences: {} },
              { id: 'p3', clerk_user_id: 'user_opted_out_table', display_name: 'Neha', is_mock: false, account_status: 'active', preferences: {} },
              { id: 'p4', clerk_user_id: 'user_opted_out_json', display_name: 'Rohan', is_mock: false, account_status: 'active', preferences: { weeklyDigestOptOut: true } },
              { id: 'p6', clerk_user_id: 'user_suspended_profile', display_name: 'Suspended', is_mock: false, account_status: 'suspended', preferences: {} },
            ],
            error: null,
          }),
        }
      }
      if (table === 'user_preferences') {
        return {
          select: async () => ({
            data: [{ user_id: 'p3', email_notifications_enabled: false }],
            error: null,
          }),
        }
      }
      throw new Error(`Unexpected table: ${table}`)
    },
  }

  const recipients = await fetchRealDigestRecipients({
    admin: mockAdmin,
    clerkSecretKey: 'sk_test_mock',
    fetchImpl: async () =>
      new Response(JSON.stringify(mockClerkUsers), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
  })

  assert.equal(recipients.length, 1)
  assert.equal(recipients[0].clerkUserId, 'user_active_real')
  assert.equal(recipients[0].email, 'aarav@example.com')
})

test('Friday Digest Stories & Template: caps 5 stories per section, excludes religious works, renders unsubscribe link', async () => {
  const newVoicesWithExtra = [
    ...createSampleStories('nv', 6),
    { ...createSampleStories('rel', 1)[0], genre: 'Religion & Spirituality' },
  ]
  const trendingWithExtra = createSampleStories('tr', 7)
  const bingeableWithExtra = createSampleStories('bg', 8)

  const sections = await fetchFridayDigestStories({}, {
    getNewVoicesStories: async () => newVoicesWithExtra,
    getTrendingStories: async () => trendingWithExtra,
    getBingeableStories: async () => bingeableWithExtra,
  })

  assert.equal(sections.newVoices.length, 5)
  assert.equal(sections.trending.length, 5)
  assert.equal(sections.bingeable.length, 5)
  assert.equal(
    sections.newVoices.some((s) => String(s.genre).toLowerCase().includes('religion')),
    false
  )

  const unsubUrl = buildUnsubscribeUrl('https://hatchpen.com', 'tok_abc')
  const built = buildFridayDigestEmail({
    recipientName: 'Aarav',
    unsubscribeUrl: unsubUrl,
    dateLabel: 'Dec 25, 2026',
    sections,
  })

  assert.equal(built.subject, 'We saved something for your weekend')
  assert.equal(FRIDAY_DIGEST_SUBJECT, 'We saved something for your weekend')
  assert.equal(FRIDAY_DIGEST_SENDER_EMAIL, 'ashmita.gosh@hatchpen.com')
  assert.equal(resolveFridayDigestFromSender(), 'Ashmita Gosh <ashmita.gosh@hatchpen.com>')
  assert.ok(built.html.includes('New Voices'))
  assert.ok(built.html.includes('Trending'))
  assert.ok(built.html.includes('Bingeable'))
  assert.ok(built.html.includes('Ashmita Gosh'))
  assert.ok(built.html.includes('<img src="https://res.cloudinary.com/demo/image/upload/w_120,h_176,c_fill,f_jpg,q_auto/nv-1.webp"'))
  assert.ok(built.html.includes(unsubUrl))
  assert.ok(built.html.includes('nv-story-5'))
  assert.ok(!built.html.includes('nv-story-6'))
})

test('Friday Digest Dispatch: sends individual emails with List-Unsubscribe and enforces weekly idempotency', async () => {
  const { weekKey } = getIstDateMeta(new Date('2026-12-25T11:30:00Z'))
  assert.equal(weekKey, '2026-12-25')

  let recordedRun = null
  const sentBatches = []

  const mockAdmin = {
    from: (table) => {
      if (table === 'friday_digest_runs') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: recordedRun,
                error: null,
              }),
            }),
          }),
          insert: (payload) => {
            recordedRun = { id: 'run-1', ...payload }
            return {
              select: () => ({
                maybeSingle: async () => ({ data: recordedRun, error: null }),
              }),
            }
          },
          update: (payload) => {
            recordedRun = { ...(recordedRun || {}), ...payload }
            return { eq: async () => ({ error: null }) }
          },
        }
      }
      throw new Error(`Unexpected table: ${table}`)
    },
  }

  const stories = {
    newVoices: createSampleStories('nv', 5),
    trending: createSampleStories('tr', 5),
    bingeable: createSampleStories('bg', 5),
  }
  const recipients = [
    { clerkUserId: 'u1', email: 'one@example.com', displayName: 'One' },
    { clerkUserId: 'u2', email: 'two@example.com', displayName: 'Two' },
  ]

  const firstRun = await executeFridayDigestDispatch(
    { now: new Date('2026-12-25T11:30:00Z') },
    {
      adminClient: mockAdmin,
      getStories: async () => stories,
      getRecipients: async () => recipients,
      sendBatch: async (payloads) => {
        sentBatches.push(payloads)
        return { sentCount: payloads.length, failedCount: 0, errors: [] }
      },
    }
  )

  assert.equal(firstRun.success, true)
  assert.equal(firstRun.counts.sent, 2)
  assert.equal(sentBatches.length, 1)
  assert.equal(sentBatches[0][0].from, 'Ashmita Gosh <ashmita.gosh@hatchpen.com>')
  assert.equal(sentBatches[0][0].subject, 'We saved something for your weekend')
  assert.equal(sentBatches[0][0].replyTo, 'ashmita.gosh@hatchpen.com')
  assert.ok(sentBatches[0][0].headers['List-Unsubscribe'].includes('/api/email/unsubscribe?token='))
  assert.equal(sentBatches[0][0].headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click')

  // Second run same Friday must skip via idempotency log
  const duplicateRun = await executeFridayDigestDispatch(
    { now: new Date('2026-12-25T11:30:00Z') },
    {
      adminClient: mockAdmin,
      getStories: async () => stories,
      getRecipients: async () => recipients,
      sendBatch: async () => {
        throw new Error('Should not re-send on duplicate Friday run')
      },
    }
  )

  assert.equal(duplicateRun.success, true)
  assert.equal(duplicateRun.skipped, true)
  assert.equal(duplicateRun.alreadySent, true)
})

test('Admin Friday Digest Report & Preview: aggregates audience opt-outs, run totals, and mounts in AdminMailerSection', async () => {
  await assert.rejects(
    () => executeGetAdminFridayDigestReport('invalid-admin-token'),
    /Unauthorized/
  )

  const mockAdmin = {
    from: (table) => {
      if (table === 'friday_digest_runs') {
        return {
          select: () => ({
            order: () => ({
              limit: async () => ({
                data: [
                  {
                    id: 'r1',
                    week_key: '2026-12-25',
                    status: 'completed',
                    recipient_count: 100,
                    sent_count: 98,
                    failed_count: 2,
                    new_voices_count: 5,
                    trending_count: 5,
                    bingeable_count: 5,
                    error_message: null,
                    started_at: '2026-12-25T11:30:00Z',
                    completed_at: '2026-12-25T11:30:10Z',
                  },
                ],
                error: null,
              }),
            }),
          }),
        }
      }
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: async () => ({
              data: [
                { id: 'u1', is_mock: false, account_status: 'active', preferences: {} },
                { id: 'u2', is_mock: false, account_status: 'active', preferences: { weeklyDigestOptOut: true } },
                { id: 'u3', is_mock: false, account_status: 'active', preferences: {} },
                { id: 'u4', is_mock: false, account_status: 'suspended', preferences: {} },
              ],
              error: null,
            }),
          }),
        }
      }
      if (table === 'user_preferences') {
        return {
          select: async () => ({
            data: [{ user_id: 'u3', email_notifications_enabled: false }],
            error: null,
          }),
        }
      }
      throw new Error(`Unexpected table: ${table}`)
    },
  }

  const report = await getFridayDigestAdminReport({
    adminClient: mockAdmin,
    getStories: async () => ({
      newVoices: createSampleStories('nv', 5),
      trending: createSampleStories('tr', 5),
      bingeable: createSampleStories('bg', 5),
    }),
  })

  assert.equal(report.audience.activeRealProfiles, 3)
  assert.equal(report.audience.optedOutCount, 2)
  assert.equal(report.audience.subscribedCount, 1)
  assert.equal(report.totals.totalEmailsSent, 98)
  assert.equal(report.totals.totalFailed, 2)
  assert.equal(report.runs.length, 1)

  const sentPayloads = []
  const previewRes = await sendFridayDigestTestEmail(
    { targetEmail: 'admin@hatchpen.com', recipientName: 'Shreya' },
    {
      adminClient: mockAdmin,
      getStories: async () => ({
        newVoices: createSampleStories('nv', 5),
        trending: createSampleStories('tr', 5),
        bingeable: createSampleStories('bg', 5),
      }),
      sendBatch: async (payloads) => {
        sentPayloads.push(...payloads)
        return { sentCount: payloads.length, failedCount: 0, errors: [] }
      },
    }
  )

  assert.equal(previewRes.success, true)
  assert.equal(sentPayloads.length, 1)
  assert.equal(sentPayloads[0].from, 'Ashmita Gosh <ashmita.gosh@hatchpen.com>')
  assert.equal(sentPayloads[0].subject, 'We saved something for your weekend')
  assert.equal(sentPayloads[0].replyTo, 'ashmita.gosh@hatchpen.com')

  const mailerSrc = fs.readFileSync(
    path.resolve('src/components/admin/AdminMailerSection.tsx'),
    'utf8'
  )
  assert.ok(mailerSrc.includes('FridayDigestReportCard'))
})
