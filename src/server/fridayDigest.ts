import { createAdminClient } from '../lib/supabase/server.ts'
import { isReligiousWork } from '../lib/discover/filters.ts'
import { filterAndOrderNewVoicesStories } from '../lib/recommendations/newVoices.ts'
import {
  FRIDAY_DIGEST_SENDER_EMAIL,
  FRIDAY_DIGEST_SENDER_NAME,
  buildFridayDigestEmail,
  type DigestStoryItem,
  type FridayDigestSections,
} from '../lib/email/fridayDigestTemplate.ts'
import { buildUnsubscribeUrl, createUnsubscribeToken, verifyUnsubscribeToken } from '../lib/email/unsubscribeToken.ts'
import { sendEmailBatch, type SendBatchEmailResult, type SendEmailPayload } from '../lib/email/resend.ts'
import {
  LEAN_WORK_CARD_COLUMNS,
  executeGetBingeableWorks,
  executeGetTrendingWorks,
  mapLeanWorkCard,
} from './works.ts'

export interface DigestRecipient {
  clerkUserId: string
  profileId?: string | null
  email: string
  displayName: string
}

export interface FridayDigestRunResult {
  success: boolean
  skipped?: boolean
  alreadySent?: boolean
  reason?: string
  weekKey: string
  dateLabel: string
  counts: {
    newVoices: number
    trending: number
    bingeable: number
    recipients: number
    sent: number
    failed: number
  }
  simulated?: boolean
  errors?: string[]
}

const STORIES_PER_SECTION = 5

/**
 * Formats the sender strictly as Ashmita Gosh while preserving the verified domain email address.
 */
export function resolveFridayDigestFromSender(): string {
  const configured =
    (typeof process !== 'undefined' && process.env?.FRIDAY_DIGEST_FROM_EMAIL?.trim()) || ''
  if (configured) {
    const match = configured.match(/<([^>]+)>/)
    const addr = (match ? match[1] : configured).trim()
    if (addr.includes('@')) {
      return `${FRIDAY_DIGEST_SENDER_NAME} <${addr}>`
    }
  }
  return `${FRIDAY_DIGEST_SENDER_NAME} <${FRIDAY_DIGEST_SENDER_EMAIL}>`
}

/**
 * Formats an unambiguous Friday dispatch key (`YYYY-MM-DD`) and readable date label in IST (`Asia/Kolkata`).
 */
export function getIstDateMeta(now: Date = new Date()): { weekKey: string; dateLabel: string } {
  const weekKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)

  const dateLabel = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(now)

  return { weekKey, dateLabel }
}

function mapStoryToDigestItem(w: any): DigestStoryItem {
  return {
    id: String(w.id),
    slug: w.slug || null,
    title: String(w.title || 'Untitled Story'),
    authorName: String(w.author?.name || w.authorName || 'HatchPen Author'),
    genre: w.genre || null,
    chaptersCount:
      typeof w.publishedChaptersCount === 'number'
        ? w.publishedChaptersCount
        : typeof w.chaptersCount === 'number'
          ? w.chaptersCount
          : null,
    synopsis: w.synopsis || w.description || null,
    cover: w.cover || w.coverUrl || null,
  }
}

/**
 * Fetches top 5 non-religious stories each from New Voices, Trending, and Bingeable.
 */
export async function fetchFridayDigestStories(
  admin: any,
  overrides?: {
    getNewVoicesStories?: () => Promise<any[]>
    getTrendingStories?: () => Promise<any[]>
    getBingeableStories?: () => Promise<any[]>
  }
): Promise<FridayDigestSections> {
  const fetchNewVoices =
    overrides?.getNewVoicesStories ||
    (async () => {
      const { data: candidateRows, error } = await admin
        .from('works')
        .select(LEAN_WORK_CARD_COLUMNS)
        .eq('visibility', 'public')
        .eq('publication_status', 'published')
        .neq('status', 'cancelled')
        .neq('status', 'draft')
        .gt('chapter_count', 2)
        .order('published_at', { ascending: false })
        .limit(40)

      if (error || !Array.isArray(candidateRows)) {
        return []
      }

      const candidateWorks = candidateRows
        .map((r: any) => mapLeanWorkCard(r))
        .filter((w: any) => !isReligiousWork(w))

      return filterAndOrderNewVoicesStories(candidateWorks, null, new Date(), {
        excludeBingeable: true,
      })
    })

  const fetchTrending =
    overrides?.getTrendingStories ||
    (() => executeGetTrendingWorks({ limit: STORIES_PER_SECTION }, { createAdminClient: async () => admin }))

  const fetchBingeable =
    overrides?.getBingeableStories ||
    (() => executeGetBingeableWorks({ limit: STORIES_PER_SECTION }, { createAdminClient: async () => admin }))

  const [newVoicesRaw, trendingRaw, bingeableRaw] = await Promise.all([
    fetchNewVoices().catch((err: any) => {
      console.warn('[fridayDigest] Failed fetching New Voices:', err?.message || err)
      return []
    }),
    fetchTrending().catch((err: any) => {
      console.warn('[fridayDigest] Failed fetching Trending:', err?.message || err)
      return []
    }),
    fetchBingeable().catch((err: any) => {
      console.warn('[fridayDigest] Failed fetching Bingeable:', err?.message || err)
      return []
    }),
  ])

  return {
    newVoices: (Array.isArray(newVoicesRaw) ? newVoicesRaw : [])
      .filter((w) => !isReligiousWork(w))
      .slice(0, STORIES_PER_SECTION)
      .map(mapStoryToDigestItem),
    trending: (Array.isArray(trendingRaw) ? trendingRaw : [])
      .filter((w) => !isReligiousWork(w))
      .slice(0, STORIES_PER_SECTION)
      .map(mapStoryToDigestItem),
    bingeable: (Array.isArray(bingeableRaw) ? bingeableRaw : [])
      .filter((w) => !isReligiousWork(w))
      .slice(0, STORIES_PER_SECTION)
      .map(mapStoryToDigestItem),
  }
}

/**
 * Resolves all active real users (excluding mock personas, suspended accounts, and digest opt-outs).
 */
export async function fetchRealDigestRecipients(params: {
  admin: any
  clerkSecretKey?: string | null
  fetchImpl?: typeof fetch
}): Promise<DigestRecipient[]> {
  const secretKey = params.clerkSecretKey?.trim() || process.env.CLERK_SECRET_KEY?.trim()
  if (!secretKey) {
    throw new Error('CLERK_SECRET_KEY is not configured; cannot resolve real registered user emails.')
  }

  const fetchFn = params.fetchImpl || fetch
  const clerkUsers: any[] = []
  const seenClerkIds = new Set<string>()
  const pageSize = 100

  for (let page = 0; page < 50; page++) {
    const offset = page * pageSize
    const res = await fetchFn(
      `https://api.clerk.com/v1/users?limit=${pageSize}&offset=${offset}&order_by=-created_at`,
      {
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
      }
    )

    if (!res.ok) {
      throw new Error(`Clerk API returned HTTP ${res.status} while fetching users`)
    }

    const batch = await res.json()
    if (!Array.isArray(batch) || batch.length === 0) break

    for (const user of batch) {
      if (user?.id && !seenClerkIds.has(user.id)) {
        seenClerkIds.add(user.id)
        clerkUsers.push(user)
      }
    }

    if (batch.length < pageSize) break
  }

  const [{ data: profiles }, { data: userPrefs }] = await Promise.all([
    params.admin
      .from('profiles')
      .select('id, clerk_user_id, display_name, username, is_mock, account_status, preferences'),
    params.admin
      .from('user_preferences')
      .select('user_id, email_notifications_enabled'),
  ])

  const profileByClerkId = new Map<string, any>()
  if (Array.isArray(profiles)) {
    for (const p of profiles) {
      if (p?.clerk_user_id) profileByClerkId.set(p.clerk_user_id, p)
    }
  }

  const prefByProfileId = new Map<string, any>()
  if (Array.isArray(userPrefs)) {
    for (const up of userPrefs) {
      if (up?.user_id) prefByProfileId.set(up.user_id, up)
    }
  }

  const recipients: DigestRecipient[] = []
  const seenEmails = new Set<string>()

  for (const user of clerkUsers) {
    if (user.banned) continue

    const primaryEmailObj = Array.isArray(user.email_addresses)
      ? user.email_addresses.find((e: any) => e.id === user.primary_email_address_id) ||
        user.email_addresses[0]
      : null
    const rawEmail = String(primaryEmailObj?.email_address || '').trim().toLowerCase()
    if (!rawEmail || !rawEmail.includes('@')) continue
    if (seenEmails.has(rawEmail)) continue

    const profile = profileByClerkId.get(user.id)
    if (profile?.is_mock) continue
    if (profile?.account_status && profile.account_status !== 'active') continue

    const prefRow = profile?.id ? prefByProfileId.get(profile.id) : null
    const rawPrefs =
      profile?.preferences && typeof profile.preferences === 'object' ? profile.preferences : {}

    const optedOut =
      prefRow?.email_notifications_enabled === false ||
      rawPrefs?.notifications?.emailDigest === false ||
      rawPrefs?.weeklyDigestOptOut === true

    if (optedOut) continue

    seenEmails.add(rawEmail)
    const clerkFullName = [user.first_name, user.last_name].filter(Boolean).join(' ').trim()
    const displayName =
      profile?.display_name?.trim() ||
      clerkFullName ||
      user.username ||
      rawEmail.split('@')[0] ||
      'Reader'

    recipients.push({
      clerkUserId: user.id,
      profileId: profile?.id || null,
      email: rawEmail,
      displayName,
    })
  }

  return recipients
}

export async function executeFridayDigestDispatch(
  options: {
    force?: boolean
    dryRun?: boolean
    siteUrl?: string
    now?: Date
  } = {},
  dependencies: {
    adminClient?: any
    clerkSecretKey?: string | null
    fetchImpl?: typeof fetch
    getStories?: (admin: any) => Promise<FridayDigestSections>
    getRecipients?: (admin: any) => Promise<DigestRecipient[]>
    sendBatch?: (payloads: SendEmailPayload[]) => Promise<SendBatchEmailResult>
  } = {}
): Promise<FridayDigestRunResult> {
  const admin = dependencies.adminClient || createAdminClient()
  const now = options.now || new Date()
  const { weekKey, dateLabel } = getIstDateMeta(now)
  const siteUrl = (options.siteUrl || process.env.PUBLIC_SITE_URL || 'https://hatchpen.com').replace(
    /\/+$/,
    ''
  )

  // 1. Idempotency check (unless dryRun or force)
  let trackingTableAvailable = true
  let runRecordId: string | null = null

  if (!options.dryRun) {
    try {
      const { data: existingRun, error: lookupErr } = await admin
        .from('friday_digest_runs')
        .select('id, status, recipient_count, sent_count, new_voices_count, trending_count, bingeable_count')
        .eq('week_key', weekKey)
        .maybeSingle()

      if (lookupErr) {
        if (lookupErr.code === '42P01' || String(lookupErr.message || '').includes('friday_digest_runs')) {
          trackingTableAvailable = false
          console.warn('[fridayDigest] friday_digest_runs table not yet migrated; proceeding without DB idempotency log.')
        } else {
          throw new Error(`Failed checking friday_digest_runs: ${lookupErr.message}`)
        }
      } else if (existingRun && existingRun.status === 'completed' && !options.force) {
        return {
          success: true,
          skipped: true,
          alreadySent: true,
          reason: `Friday digest for ${weekKey} was already sent.`,
          weekKey,
          dateLabel,
          counts: {
            newVoices: existingRun.new_voices_count || 0,
            trending: existingRun.trending_count || 0,
            bingeable: existingRun.bingeable_count || 0,
            recipients: existingRun.recipient_count || 0,
            sent: existingRun.sent_count || 0,
            failed: 0,
          },
        }
      } else if (existingRun?.id) {
        runRecordId = existingRun.id
      }
    } catch (err: any) {
      if (String(err?.message || '').includes('friday_digest_runs')) {
        trackingTableAvailable = false
      } else {
        throw err
      }
    }
  }

  // 2. Fetch 5 + 5 + 5 stories
  const sections = dependencies.getStories
    ? await dependencies.getStories(admin)
    : await fetchFridayDigestStories(admin)

  const totalStories =
    sections.newVoices.length + sections.trending.length + sections.bingeable.length

  if (totalStories === 0) {
    return {
      success: true,
      skipped: true,
      reason: 'No eligible New Voices, Trending, or Bingeable stories available to send.',
      weekKey,
      dateLabel,
      counts: {
        newVoices: 0,
        trending: 0,
        bingeable: 0,
        recipients: 0,
        sent: 0,
        failed: 0,
      },
    }
  }

  // 3. Resolve real registered users who have not opted out
  const recipients = dependencies.getRecipients
    ? await dependencies.getRecipients(admin)
    : await fetchRealDigestRecipients({
        admin,
        clerkSecretKey: dependencies.clerkSecretKey,
        fetchImpl: dependencies.fetchImpl,
      })

  if (recipients.length === 0) {
    return {
      success: true,
      skipped: true,
      reason: 'No eligible active real recipients found.',
      weekKey,
      dateLabel,
      counts: {
        newVoices: sections.newVoices.length,
        trending: sections.trending.length,
        bingeable: sections.bingeable.length,
        recipients: 0,
        sent: 0,
        failed: 0,
      },
    }
  }

  if (options.dryRun) {
    return {
      success: true,
      skipped: false,
      reason: 'Dry run completed without dispatching emails.',
      weekKey,
      dateLabel,
      counts: {
        newVoices: sections.newVoices.length,
        trending: sections.trending.length,
        bingeable: sections.bingeable.length,
        recipients: recipients.length,
        sent: 0,
        failed: 0,
      },
    }
  }

  // Mark run in-progress in DB if tracking table exists
  if (trackingTableAvailable) {
    const baseRunPayload = {
      week_key: weekKey,
      status: 'processing',
      recipient_count: recipients.length,
      new_voices_count: sections.newVoices.length,
      trending_count: sections.trending.length,
      bingeable_count: sections.bingeable.length,
      started_at: now.toISOString(),
      error_message: null,
    }

    if (runRecordId) {
      await admin.from('friday_digest_runs').update(baseRunPayload).eq('id', runRecordId)
    } else {
      const { data: inserted } = await admin
        .from('friday_digest_runs')
        .insert(baseRunPayload)
        .select('id')
        .maybeSingle()
      if (inserted?.id) runRecordId = inserted.id
    }
  }

  try {
    const payloads: SendEmailPayload[] = recipients.map((recipient) => {
      const token = createUnsubscribeToken({
        clerkUserId: recipient.clerkUserId,
        email: recipient.email,
      })
      const unsubscribeUrl = buildUnsubscribeUrl(siteUrl, token)
      const { subject, html, text } = buildFridayDigestEmail({
        recipientName: recipient.displayName,
        unsubscribeUrl,
        dateLabel,
        sections,
        siteUrl,
      })

      return {
        to: recipient.email,
        from: resolveFridayDigestFromSender(),
        replyTo: FRIDAY_DIGEST_SENDER_EMAIL,
        subject,
        html,
        text,
        headers: {
          'List-Unsubscribe': `<${unsubscribeUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      }
    })

    const sendFn = dependencies.sendBatch || sendEmailBatch
    const batchResult = await sendFn(payloads)

    if (trackingTableAvailable && runRecordId) {
      await admin
        .from('friday_digest_runs')
        .update({
          status: batchResult.sentCount > 0 || batchResult.failedCount === 0 ? 'completed' : 'failed',
          sent_count: batchResult.sentCount,
          failed_count: batchResult.failedCount,
          completed_at: new Date().toISOString(),
          error_message: batchResult.errors.length > 0 ? batchResult.errors.join(' | ').slice(0, 500) : null,
        })
        .eq('id', runRecordId)
    }

    return {
      success: batchResult.failedCount === 0 || batchResult.sentCount > 0,
      weekKey,
      dateLabel,
      counts: {
        newVoices: sections.newVoices.length,
        trending: sections.trending.length,
        bingeable: sections.bingeable.length,
        recipients: recipients.length,
        sent: batchResult.sentCount,
        failed: batchResult.failedCount,
      },
      simulated: batchResult.simulated,
      errors: batchResult.errors.length > 0 ? batchResult.errors : undefined,
    }
  } catch (err: any) {
    if (trackingTableAvailable && runRecordId) {
      await admin
        .from('friday_digest_runs')
        .update({
          status: 'failed',
          completed_at: new Date().toISOString(),
          error_message: String(err?.message || err).slice(0, 500),
        })
        .eq('id', runRecordId)
    }
    throw err
  }
}

/**
 * Unsubscribes a user from weekly digest emails cleanly across both `profiles.preferences`
 * and `user_preferences.email_notifications_enabled`.
 */
export async function executeUnsubscribeWeeklyDigest(params: {
  token: string
  adminClient?: any
}): Promise<{ success: boolean; email?: string; error?: string }> {
  const verified = verifyUnsubscribeToken(params.token)
  if (!verified) {
    return { success: false, error: 'Invalid or corrupted unsubscribe link.' }
  }

  const admin = params.adminClient || createAdminClient()
  const { data: profile, error: profErr } = await admin
    .from('profiles')
    .select('id, preferences')
    .eq('clerk_user_id', verified.clerkUserId)
    .maybeSingle()

  if (profErr) {
    return { success: false, error: `Database error: ${profErr.message}` }
  }

  if (!profile?.id) {
    return { success: false, error: 'Account profile not found.' }
  }

  const currentPrefs =
    profile.preferences && typeof profile.preferences === 'object' ? profile.preferences : {}
  const currentNotifications =
    currentPrefs.notifications && typeof currentPrefs.notifications === 'object'
      ? currentPrefs.notifications
      : {}

  const updatedPrefs = {
    ...currentPrefs,
    weeklyDigestOptOut: true,
    notifications: {
      ...currentNotifications,
      emailDigest: false,
    },
  }

  const nowIso = new Date().toISOString()

  const { error: updateProfErr } = await admin
    .from('profiles')
    .update({
      preferences: updatedPrefs,
      updated_at: nowIso,
    })
    .eq('id', profile.id)

  if (updateProfErr) {
    return { success: false, error: `Failed saving opt-out preference: ${updateProfErr.message}` }
  }

  const { error: upsertErr } = await admin
    .from('user_preferences')
    .upsert(
      {
        user_id: profile.id,
        email_notifications_enabled: false,
        updated_at: nowIso,
      },
      { onConflict: 'user_id' }
    )

  if (upsertErr) {
    console.warn('[unsubscribe] Could not sync user_preferences row:', upsertErr.message)
  }

  return {
    success: true,
    email: verified.email,
  }
}

export interface FridayDigestRunRow {
  id: string
  weekKey: string
  status: 'processing' | 'completed' | 'failed'
  recipientCount: number
  sentCount: number
  failedCount: number
  newVoicesCount: number
  trendingCount: number
  bingeableCount: number
  errorMessage: string | null
  startedAt: string
  completedAt: string | null
}

export interface FridayDigestAdminReport {
  scheduleLabel: string
  trackingTableMissing: boolean
  audience: {
    activeRealProfiles: number
    subscribedCount: number
    optedOutCount: number
  }
  totals: {
    totalRuns: number
    completedRuns: number
    totalEmailsSent: number
    totalFailed: number
  }
  runs: FridayDigestRunRow[]
  previewSections: FridayDigestSections
  nextDispatchLabel: string
}

/**
 * Aggregates Friday Digest run logs, subscribed/opted-out audience counts,
 * and the current 5+5+5 story lineup for the Admin Panel report.
 */
export async function getFridayDigestAdminReport(
  dependencies: {
    adminClient?: any
    getStories?: (admin: any) => Promise<FridayDigestSections>
  } = {}
): Promise<FridayDigestAdminReport> {
  const admin = dependencies.adminClient || createAdminClient()
  let trackingTableMissing = false
  let runs: FridayDigestRunRow[] = []

  try {
    const { data: runRows, error: runsErr } = await admin
      .from('friday_digest_runs')
      .select(
        'id, week_key, status, recipient_count, sent_count, failed_count, new_voices_count, trending_count, bingeable_count, error_message, started_at, completed_at'
      )
      .order('started_at', { ascending: false })
      .limit(20)

    if (runsErr) {
      if (runsErr.code === '42P01' || String(runsErr.message || '').includes('friday_digest_runs')) {
        trackingTableMissing = true
      } else {
        throw new Error(`Failed loading friday_digest_runs: ${runsErr.message}`)
      }
    } else if (Array.isArray(runRows)) {
      runs = runRows.map((r: any) => ({
        id: String(r.id),
        weekKey: String(r.week_key),
        status: r.status === 'completed' || r.status === 'failed' ? r.status : 'processing',
        recipientCount: Number(r.recipient_count || 0),
        sentCount: Number(r.sent_count || 0),
        failedCount: Number(r.failed_count || 0),
        newVoicesCount: Number(r.new_voices_count || 0),
        trendingCount: Number(r.trending_count || 0),
        bingeableCount: Number(r.bingeable_count || 0),
        errorMessage: r.error_message || null,
        startedAt: r.started_at,
        completedAt: r.completed_at || null,
      }))
    }
  } catch (err: any) {
    if (String(err?.message || '').includes('friday_digest_runs')) {
      trackingTableMissing = true
    } else {
      throw err
    }
  }

  const [{ data: profiles }, { data: userPrefs }, previewSections] = await Promise.all([
    admin
      .from('profiles')
      .select('id, is_mock, account_status, preferences')
      .eq('is_mock', false),
    admin.from('user_preferences').select('user_id, email_notifications_enabled'),
    dependencies.getStories ? dependencies.getStories(admin) : fetchFridayDigestStories(admin),
  ])

  const prefByUserId = new Map<string, boolean>()
  if (Array.isArray(userPrefs)) {
    for (const up of userPrefs) {
      if (up?.user_id && typeof up.email_notifications_enabled === 'boolean') {
        prefByUserId.set(up.user_id, up.email_notifications_enabled)
      }
    }
  }

  let activeRealProfiles = 0
  let optedOutCount = 0

  if (Array.isArray(profiles)) {
    for (const p of profiles) {
      if (p?.account_status && p.account_status !== 'active') continue
      activeRealProfiles++

      const rawPrefs = p?.preferences && typeof p.preferences === 'object' ? p.preferences : {}
      const emailNotifEnabled = p?.id ? prefByUserId.get(p.id) : undefined
      const isOptedOut =
        emailNotifEnabled === false ||
        rawPrefs?.notifications?.emailDigest === false ||
        rawPrefs?.weeklyDigestOptOut === true
      if (isOptedOut) {
        optedOutCount++
      }
    }
  }

  const subscribedCount = Math.max(0, activeRealProfiles - optedOutCount)
  const totals = runs.reduce(
    (acc, r) => {
      acc.totalRuns++
      if (r.status === 'completed') acc.completedRuns++
      acc.totalEmailsSent += r.sentCount
      acc.totalFailed += r.failedCount
      return acc
    },
    { totalRuns: 0, completedRuns: 0, totalEmailsSent: 0, totalFailed: 0 }
  )

  const { dateLabel } = getIstDateMeta(new Date())

  return {
    scheduleLabel: 'Every Friday at 5:00 PM IST (Upstash QStash)',
    trackingTableMissing,
    audience: {
      activeRealProfiles,
      subscribedCount,
      optedOutCount,
    },
    totals,
    runs,
    previewSections,
    nextDispatchLabel: dateLabel,
  }
}

/**
 * Sends a single Friday Reading Dispatch preview email to an admin email address
 * without touching friday_digest_runs idempotency state.
 */
export async function sendFridayDigestTestEmail(
  params: {
    targetEmail: string
    recipientName?: string
    siteUrl?: string
  },
  dependencies: {
    adminClient?: any
    getStories?: (admin: any) => Promise<FridayDigestSections>
    sendBatch?: (payloads: SendEmailPayload[]) => Promise<SendBatchEmailResult>
  } = {}
): Promise<{ success: boolean; simulated?: boolean; error?: string; counts: { newVoices: number; trending: number; bingeable: number } }> {
  const email = params.targetEmail.trim().toLowerCase()
  if (!email || !email.includes('@')) {
    throw new Error('Valid test recipient email address is required.')
  }

  const admin = dependencies.adminClient || createAdminClient()
  const sections = dependencies.getStories
    ? await dependencies.getStories(admin)
    : await fetchFridayDigestStories(admin)

  const { dateLabel } = getIstDateMeta(new Date())
  const siteUrl = (params.siteUrl || process.env.PUBLIC_SITE_URL || 'https://hatchpen.com').replace(
    /\/+$/,
    ''
  )

  const token = createUnsubscribeToken({
    clerkUserId: 'admin_preview_test',
    email,
  })
  const unsubscribeUrl = buildUnsubscribeUrl(siteUrl, token)
  const { subject, html, text } = buildFridayDigestEmail({
    recipientName: params.recipientName || 'Admin Preview',
    unsubscribeUrl,
    dateLabel,
    sections,
    siteUrl,
  })

  const sendFn = dependencies.sendBatch || sendEmailBatch
  const res = await sendFn([
    {
      to: email,
      from: resolveFridayDigestFromSender(),
      replyTo: FRIDAY_DIGEST_SENDER_EMAIL,
      subject,
      html,
      text,
      headers: {
        'List-Unsubscribe': `<${unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    },
  ])

  return {
    success: res.sentCount > 0 && res.failedCount === 0,
    simulated: res.simulated,
    error: res.errors[0],
    counts: {
      newVoices: sections.newVoices.length,
      trending: sections.trending.length,
      bingeable: sections.bingeable.length,
    },
  }
}
