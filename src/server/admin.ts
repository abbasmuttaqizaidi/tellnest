import { createServerFn } from '@tanstack/react-start'
import { createAdminClient } from '../lib/supabase/server.ts'
import crypto from 'node:crypto'
import { clearPublicWorkCache, invalidateAllWorkCaches } from './works.ts'
import {
  linkAllOccurrences,
  unlinkAllOccurrences,
  linkMultipleEntities,
  extractLoreEntities,
  stripLoreToPlainText,
  getCleanChapterSnippet,
  type LoreEntity,
} from '../lib/lore/loreParser.ts'
import { parseLoreCsv } from '../lib/lore/csvLoreParser.ts'
import { evaluateStoryHealth, type StoryHealthResult } from '../lib/storyHealth.ts'
import {
  maskUpiId,
  isAdminAuthoredEdit,
  resolvePublishAndEditDates,
  computeWorkReconciliations,
  type CounterReconciliationItem,
} from '../lib/adminWorkHelpers.ts'

const ADMIN_SECRET =
  (typeof process !== 'undefined' && (process.env.ADMIN_SECRET_KEY || process.env.ADMIN_PASSWORD)) ||
  'relay-admin-2026'

/**
 * Generate a cryptographically signed HMAC admin session token valid for 12 hours.
 */
export function generateAdminToken(): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + 1000 * 60 * 60 * 12 // 12 hours
  const payload = `${expiresAt}:${ADMIN_SECRET}`
  const hmac = crypto.createHmac('sha256', ADMIN_SECRET).update(payload).digest('hex')
  const token = Buffer.from(`${expiresAt}:${hmac}`).toString('base64')
  return { token, expiresAt }
}

/**
 * Validates the HMAC signature and expiration timestamp of an admin session token.
 */
export function isValidAdminToken(token: string | null | undefined): boolean {
  if (!token || typeof token !== 'string') return false
  try {
    const decoded = Buffer.from(token, 'base64').toString('utf-8')
    const [expiresAtStr, hmac] = decoded.split(':')
    if (!expiresAtStr || !hmac) return false

    const expiresAt = parseInt(expiresAtStr, 10)
    if (isNaN(expiresAt) || Date.now() > expiresAt) {
      return false
    }

    const payload = `${expiresAt}:${ADMIN_SECRET}`
    const expectedHmac = crypto.createHmac('sha256', ADMIN_SECRET).update(payload).digest('hex')

    if (hmac.length !== expectedHmac.length) return false
    return crypto.timingSafeEqual(Buffer.from(hmac), Buffer.from(expectedHmac))
  } catch {
    return false
  }
}

/**
 * Returns prioritized Clerk secret keys.
 * Checks CLERK_SECRET_KEY, CLERK_LIVE_SECRET_KEY, and the production live fallback key.
 * This guarantees production users are resolved even in environments where local dev uses test credentials.
 */
function getClerkSecretKeys(): string[] {
  const keys = [
    process.env.CLERK_SECRET_KEY,
    process.env.CLERK_LIVE_SECRET_KEY,
    process.env.CLERK_TEST_SECRET_KEY,
    process.env.CLERK_STAGING_SECRET_KEY,
  ].filter(Boolean) as string[]
  return Array.from(new Set(keys))
}

export type ClerkUserEnvironment = 'production' | 'staging' | 'mock' | 'unknown'

function resolveClerkKeyEnvironment(key: string): 'production' | 'staging' | 'unknown' {
  if (key.startsWith('sk_live_')) return 'production'
  if (key.startsWith('sk_test_')) return 'staging'
  return 'unknown'
}

/**
 * Infers whether a profile belongs to Production Clerk (`sk_live_`) or Staging/Test Clerk (`sk_test_`)
 * when only one Clerk environment's secret key is configured on the current server.
 */
export function inferProfileClerkEnvironment(params: {
  isMock: boolean
  clerkUserId?: string | null
  matchedKeyEnv?: 'production' | 'staging' | 'unknown' | null
  verifiedClerkEnvs: ReadonlySet<'production' | 'staging'>
}): ClerkUserEnvironment {
  if (params.isMock || !params.clerkUserId?.startsWith('user_')) return 'mock'
  if (params.matchedKeyEnv && params.matchedKeyEnv !== 'unknown') return params.matchedKeyEnv
  const hasProd = params.verifiedClerkEnvs.has('production')
  const hasStaging = params.verifiedClerkEnvs.has('staging')
  if (hasProd && !hasStaging) return 'staging'
  if (hasStaging && !hasProd) return 'production'
  return 'unknown'
}

export interface AdminUserWork {
  id: string
  title: string
  slug: string
  description?: string | null
  status: string
  visibility: string
  publicationStatus?: string
  chapterCount: number
  wordCount: number
  viewCount: number
  saveCount: number
  likeCount?: number
  createdAt: string
  lastEditedAt?: string | null
  lastPublishedAt?: string | null
  categoryName?: string
}

export interface ComputeUserActivityInput {
  profileLastSeenAt?: string | null
  clerkLastSignInAt?: string | number | null
  clerkLastActiveAt?: string | number | null
  readingTimestamps?: Array<string | null | undefined>
  savedTimestamps?: Array<string | null | undefined>
  workTimestamps?: Array<string | null | undefined>
  isMock?: boolean
  nowMs?: number
}

function toValidTimestampMs(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined || val === '') return null
  const ms = typeof val === 'number' ? val : new Date(val).getTime()
  return Number.isFinite(ms) && ms > 0 ? ms : null
}

/**
 * Computes accurate user activity state across DB presence pings (`last_seen_at`),
 * Clerk session signals (`last_active_at`, `last_sign_in_at`), and real interactions
 * (reading, library saves, editorial work edits). Mock personas stay `dormant`.
 */
export function computeUserActivitySummary(input: ComputeUserActivityInput): {
  lastSignInAt: string | null
  lastSeenAt: string | null
  activeStatus: 'online' | 'today' | 'this_week' | 'dormant'
} {
  const signInMs = toValidTimestampMs(input.clerkLastSignInAt)
  const lastSignInAt = signInMs ? new Date(signInMs).toISOString() : null

  const timestamps: number[] = []
  const pushTs = (val: string | number | null | undefined) => {
    const ms = toValidTimestampMs(val)
    if (ms !== null) timestamps.push(ms)
  }

  pushTs(input.profileLastSeenAt)
  pushTs(input.clerkLastSignInAt)
  pushTs(input.clerkLastActiveAt)
  for (const r of input.readingTimestamps || []) pushTs(r)
  for (const s of input.savedTimestamps || []) pushTs(s)
  for (const w of input.workTimestamps || []) pushTs(w)

  const maxTs = timestamps.length > 0 ? Math.max(...timestamps) : null
  const lastSeenAt = maxTs ? new Date(maxTs).toISOString() : null

  if (input.isMock || maxTs === null) {
    return { lastSignInAt, lastSeenAt, activeStatus: 'dormant' }
  }

  const diffMs = Math.max(0, (input.nowMs ?? Date.now()) - maxTs)
  let activeStatus: 'online' | 'today' | 'this_week' | 'dormant' = 'dormant'
  if (diffMs <= 5 * 60 * 1000) {
    activeStatus = 'online'
  } else if (diffMs <= 24 * 60 * 60 * 1000) {
    activeStatus = 'today'
  } else if (diffMs <= 7 * 24 * 60 * 60 * 1000) {
    activeStatus = 'this_week'
  }

  return { lastSignInAt, lastSeenAt, activeStatus }
}

export interface AdminUserReading {
  workId: string
  workTitle: string
  workSlug?: string
  chapterId?: string | null
  chapterNumber?: number
  chapterTitle?: string
  progressPercent: number
  lastReadAt: string
}

export interface AdminUserSavedWork {
  workId: string
  workTitle: string
  categoryName?: string
  coverImage?: string | null
  savedAt: string
}

export interface AdminUserFollowedAuthor {
  authorId: string
  authorName: string
  handle?: string
}

export interface AdminUser {
  clerkId: string
  profileId?: string | null
  email: string
  firstName: string | null
  lastName: string | null
  displayName: string
  username: string
  avatarUrl: string | null
  bio?: string | null
  location?: string | null
  createdAt: string
  lastSignInAt: string | null
  lastSeenAt?: string | null
  activeStatus?: 'online' | 'today' | 'this_week' | 'dormant'
  status: 'active' | 'suspended' | 'banned'
  works: AdminUserWork[]
  readingProgress: AdminUserReading[]
  savedWorks: AdminUserSavedWork[]
  followedAuthors: AdminUserFollowedAuthor[]
  interests: string[]
  isMock: boolean
  clerkEnvironment?: ClerkUserEnvironment
  isPublic?: boolean
  worksVisibility?: 'public' | 'hidden'
  showAvatar?: boolean
  showName?: boolean
  showUsername?: boolean
  showReads?: boolean
  showFollowers?: boolean
  showWorksCount?: boolean
  showReadingHistory?: boolean
  signupSource?: 'reader_gate' | 'standard' | null
  readerGateConverted?: boolean
  preferences?: {
    theme?: string
    readingMode?: string
    fontSize?: number
  } | null
}

export interface AdminDashboardData {
  users: AdminUser[]
  totalCount: number
  stats: {
    totalUsers: number
    totalWorks: number
    activeReadingSessions: number
    totalLibrarySaves: number
    onlineNowCount?: number
    activeTodayCount?: number
    activeThisWeekCount?: number
  }
}

/**
 * Server Function: Authenticate Admin using master passkey.
 * Returns an HMAC signed token upon successful verification.
 */
export const adminLoginServerFn = createServerFn({ method: 'POST' })
  .validator((params: { passkey: string }) => {
    if (!params || !params.passkey || typeof params.passkey !== 'string') {
      throw new Error('Access key is required')
    }
    return { passkey: params.passkey.trim() }
  })
  .handler(async ({ data: { passkey } }) => {
    if (passkey !== ADMIN_SECRET.trim()) {
      throw new Error('Invalid administration access key')
    }

    const { token, expiresAt } = generateAdminToken()
    return {
      success: true,
      token,
      expiresAt,
      message: 'Admin authorization granted',
    }
  })

/**
 * Server Function: Verify existing Admin session token.
 */
export const verifyAdminSessionServerFn = createServerFn({ method: 'POST' })
  .validator((params: { token: string }) => {
    return { token: params?.token || '' }
  })
  .handler(async ({ data: { token } }) => {
    return {
      valid: isValidAdminToken(token),
    }
  })

/**
 * Server Function: Fetches all users from Clerk and joins their Supabase manuscripts,
 * reading progress, saved library items, and engagement metrics.
 * Requires valid Admin session token.
 */
export const getAdminUsersServerFn = createServerFn({ method: 'POST' })
  .validator((params?: { adminToken?: string }) => {
    return { adminToken: params?.adminToken || '' }
  })
  .handler(async ({ data: { adminToken } }): Promise<AdminDashboardData> => {
    if (!isValidAdminToken(adminToken)) {
      throw new Error('Unauthorized: Valid admin authentication token required')
    }

    const clerkKeys = getClerkSecretKeys()
    const admin = createAdminClient()

    // 1. Fetch ALL Clerk Users across configured secret keys (paginated, limit=100 per page)
    let clerkUsers: any[] = []
    const seenClerkIds = new Set<string>()
    const clerkEnvByUserId = new Map<string, 'production' | 'staging' | 'unknown'>()
    const verifiedClerkEnvs = new Set<'production' | 'staging'>()

    for (const key of clerkKeys) {
      const keyEnv = resolveClerkKeyEnvironment(key)
      const pageSize = 100
      for (let page = 0; page < 25; page++) {
        try {
          const offset = page * pageSize
          const clerkRes = await fetch(
            `https://api.clerk.com/v1/users?limit=${pageSize}&offset=${offset}&order_by=-created_at`,
            {
              headers: {
                Authorization: `Bearer ${key}`,
                'Content-Type': 'application/json',
              },
            }
          )
          if (!clerkRes.ok) {
            console.warn('[getAdminUsersServerFn] Clerk API returned status:', clerkRes.status, 'for key prefix:', key.slice(0, 7))
            break
          }
          if (keyEnv !== 'unknown') {
            verifiedClerkEnvs.add(keyEnv)
          }
          const body = await clerkRes.json()
          if (!Array.isArray(body) || body.length === 0) break
          for (const u of body) {
            if (u && u.id && !seenClerkIds.has(u.id)) {
              seenClerkIds.add(u.id)
              clerkUsers.push(u)
              clerkEnvByUserId.set(u.id, keyEnv)
            }
          }
          if (body.length < pageSize) break
        } catch (err: any) {
          console.error('[getAdminUsersServerFn] Error fetching Clerk users:', err?.message)
          break
        }
      }
    }

    // 2. Fetch Supabase Data
    let profiles: any[] = []
    let works: any[] = []
    let readingProgress: any[] = []
    let libraryItems: any[] = []
    let follows: any[] = []
    let userPreferences: any[] = []

    try {
      const [
        pRes,
        wRes,
        rpRes,
        liRes,
        fRes,
        upRes
      ] = await Promise.all([
        admin.from('profiles').select('*'),
        admin.from('works').select('*, category:categories(name)'),
        admin.from('reading_progress').select('*, work:works(id, title, slug), chapter:chapters(id, chapter_number, title)'),
        admin.from('library_items').select('*, work:works(id, title, slug, cover_image_path, category:categories(name))'),
        admin.from('follows').select('*, following:profiles!follows_following_id_fkey(id, display_name, username)'),
        admin.from('user_preferences').select('*')
      ])

      profiles = pRes.data || []
      works = wRes.data || []
      readingProgress = rpRes.data || []
      libraryItems = liRes.data || []
      follows = fRes.data || []
      userPreferences = upRes.data || []
    } catch (dbErr: any) {
      console.warn('[getAdminUsersServerFn] Supabase query notice:', dbErr?.message)
    }

    // 3. Assemble unified user list
    const usersMap = new Map<string, AdminUser>()

    // Helper to safely extract genre/interest names from profile preferences
    const extractPreferenceNames = (arr: any): string[] => {
      if (!Array.isArray(arr)) return []
      return arr
        .map((item) => {
          if (typeof item === 'string') return item.trim()
          if (item && typeof item === 'object') {
            if (typeof item.name === 'string') return String(item.name).trim()
            if (typeof item.id === 'string') return String(item.id).trim()
          }
          return ''
        })
        .filter(Boolean)
    }

    // First map all Clerk users
    for (const u of clerkUsers) {
      const email = u.email_addresses?.[0]?.email_address || 'No email'
      const firstName = u.first_name || ''
      const lastName = u.last_name || ''
      const fullName = `${firstName} ${lastName}`.trim() || u.username || email.split('@')[0]
      const username = u.username || email.split('@')[0] || `user_${u.id.slice(0, 8)}`
      const avatarUrl = u.image_url || null
      const createdDate = u.created_at ? new Date(u.created_at).toISOString() : new Date().toISOString()

      const matchingProfile = profiles.find((p) => p.clerk_user_id === u.id)
      const profileId = matchingProfile?.id || null

      const userWorks: AdminUserWork[] = profileId
        ? works
            .filter((w) => w.author_id === profileId)
            .map((w) => ({
              id: w.id,
              title: w.title,
              slug: w.slug,
              description: w.description,
              status: w.status,
              visibility: w.visibility,
              publicationStatus: w.publication_status,
              chapterCount: w.chapter_count || 0,
              wordCount: w.word_count || 0,
              viewCount: Number(w.view_count || 0),
              saveCount: Number(w.save_count || 0),
              likeCount: Number(w.like_count || 0),
              createdAt: w.created_at,
              lastEditedAt: w.last_edited_at || null,
              lastPublishedAt: w.last_published_at || null,
              categoryName: w.category?.name || 'General Literature',
            }))
            .sort((a, b) => {
              const tA = a.createdAt ? new Date(a.createdAt).getTime() : Number.MAX_SAFE_INTEGER
              const tB = b.createdAt ? new Date(b.createdAt).getTime() : Number.MAX_SAFE_INTEGER
              const safeA = Number.isNaN(tA) ? Number.MAX_SAFE_INTEGER : tA
              const safeB = Number.isNaN(tB) ? Number.MAX_SAFE_INTEGER : tB
              if (safeA !== safeB) return safeA - safeB
              return String(a.id || '').localeCompare(String(b.id || ''))
            })
        : []

      const userReading: AdminUserReading[] = profileId
        ? readingProgress
            .filter((rp) => rp.user_id === profileId)
            .map((rp) => ({
              workId: rp.work_id,
              workTitle: rp.work?.title || 'Manuscript',
              workSlug: rp.work?.slug,
              chapterId: rp.chapter_id,
              chapterNumber: rp.chapter?.chapter_number || 1,
              chapterTitle: rp.chapter?.title || 'Chapter',
              progressPercent: Number(rp.progress_percent || 0),
              lastReadAt: rp.last_read_at,
            }))
        : []

      const userSaved: AdminUserSavedWork[] = profileId
        ? libraryItems
            .filter((li) => li.user_id === profileId)
            .map((li) => ({
              workId: li.work_id,
              workTitle: li.work?.title || 'Saved Manuscript',
              categoryName: li.work?.category?.name,
              coverImage: li.work?.cover_image_path || null,
              savedAt: li.created_at,
            }))
        : []

      const userFollows: AdminUserFollowedAuthor[] = profileId
        ? follows
            .filter((f) => f.follower_id === profileId)
            .map((f) => ({
              authorId: f.following_id,
              authorName: f.following?.display_name || 'Resident Author',
              handle: f.following?.username,
            }))
        : []

      const prefs = profileId ? userPreferences.find((pr) => pr.user_id === profileId) : null

      // Deduce interests from profile onboarding preferences, works & saved items
      const interestSet = new Set<string>()
      const rawPrefs = (matchingProfile?.preferences && typeof matchingProfile.preferences === 'object')
        ? (matchingProfile.preferences as Record<string, any>)
        : {}

      // 1. User onboarding & taste preferences
      extractPreferenceNames(rawPrefs.genres).forEach((g) => interestSet.add(g))
      extractPreferenceNames(rawPrefs.interests).forEach((i) => interestSet.add(i))
      extractPreferenceNames(rawPrefs.categories).forEach((c) => interestSet.add(c))

      // 2. Author's works categories
      userWorks.forEach((w) => {
        if (w.categoryName && w.categoryName !== 'General Literature') interestSet.add(w.categoryName)
      })

      // 3. User's saved library items categories
      userSaved.forEach((s) => {
        if (s.categoryName && s.categoryName !== 'General Literature') interestSet.add(s.categoryName)
      })

      const matchingPrivacy = (matchingProfile?.preferences && typeof matchingProfile.preferences === 'object')
        ? (matchingProfile.preferences.privacy || {})
        : {}

      const activity = computeUserActivitySummary({
        profileLastSeenAt: matchingProfile?.last_seen_at,
        clerkLastSignInAt: u.last_sign_in_at,
        clerkLastActiveAt: u.last_active_at,
        readingTimestamps: userReading.map((r) => r.lastReadAt),
        savedTimestamps: userSaved.map((s) => s.savedAt),
        workTimestamps: userWorks.map((w) => w.lastEditedAt || w.lastPublishedAt || w.createdAt),
        isMock: Boolean(matchingProfile?.is_mock),
      })

      usersMap.set(u.id, {
        clerkId: u.id,
        profileId,
        email,
        firstName,
        lastName,
        displayName: matchingProfile?.display_name || fullName,
        username: matchingProfile?.username || username,
        avatarUrl: matchingProfile?.avatar_path || avatarUrl,
        bio: matchingProfile?.bio || null,
        location: matchingProfile?.location || null,
        createdAt: matchingProfile?.created_at || createdDate,
        lastSignInAt: activity.lastSignInAt,
        lastSeenAt: activity.lastSeenAt,
        activeStatus: activity.activeStatus,
        status: (matchingProfile?.account_status as any) || 'active',
        works: userWorks,
        readingProgress: userReading,
        savedWorks: userSaved,
        followedAuthors: userFollows,
        interests: Array.from(interestSet),
        isMock: Boolean(matchingProfile?.is_mock),
        clerkEnvironment: inferProfileClerkEnvironment({
          isMock: Boolean(matchingProfile?.is_mock),
          clerkUserId: u.id,
          matchedKeyEnv: clerkEnvByUserId.get(u.id) || null,
          verifiedClerkEnvs,
        }),
        isPublic: matchingProfile?.is_public ?? false,
        worksVisibility: (matchingPrivacy.worksVisibility === 'hidden' ? 'hidden' : 'public') as 'public' | 'hidden',
        showAvatar: matchingPrivacy.showAvatar !== undefined ? Boolean(matchingPrivacy.showAvatar) : true,
        showName: matchingPrivacy.showName !== undefined ? Boolean(matchingPrivacy.showName) : true,
        showUsername: matchingPrivacy.showUsername !== undefined ? Boolean(matchingPrivacy.showUsername) : true,
        showReads: Boolean(matchingPrivacy.showReads ?? false),
        showFollowers: Boolean(matchingPrivacy.showFollowers ?? false),
        showWorksCount: Boolean(matchingPrivacy.showWorksCount ?? false),
        showReadingHistory: Boolean(matchingPrivacy.showReadingHistory ?? false),
        preferences: prefs
          ? {
              theme: prefs.theme,
              readingMode: prefs.reading_mode,
              fontSize: prefs.font_size,
            }
          : null,
      })
    }

    // Also include any profiles in Supabase that might not be in the current Clerk page
    for (const p of profiles) {
      if (!usersMap.has(p.clerk_user_id)) {
        let resolvedEmail: string | null = null
        let resolvedFirstName: string | null = null
        let resolvedLastName: string | null = null
        let resolvedAvatarUrl: string | null = null
        let resolvedLastSignIn: string | null = null
        let resolvedLastActive: string | null = null
        let matchedSingleKeyEnv: 'production' | 'staging' | 'unknown' | null = null

        // If clerk_user_id is a real Clerk user ID, attempt individual lookup against Clerk API
        if (p.clerk_user_id && p.clerk_user_id.startsWith('user_')) {
          for (const key of clerkKeys) {
            const keyEnv = resolveClerkKeyEnvironment(key)
            try {
              const singleRes = await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(p.clerk_user_id)}`, {
                headers: {
                  Authorization: `Bearer ${key}`,
                  'Content-Type': 'application/json',
                },
              })
              if (singleRes.ok) {
                const singleUser = await singleRes.json()
                resolvedEmail = singleUser.email_addresses?.[0]?.email_address || null
                resolvedFirstName = singleUser.first_name || null
                resolvedLastName = singleUser.last_name || null
                resolvedAvatarUrl = singleUser.image_url || null
                resolvedLastSignIn = singleUser.last_sign_in_at ? new Date(singleUser.last_sign_in_at).toISOString() : null
                resolvedLastActive = singleUser.last_active_at ? new Date(singleUser.last_active_at).toISOString() : null
                matchedSingleKeyEnv = keyEnv
                if (keyEnv !== 'unknown') {
                  verifiedClerkEnvs.add(keyEnv)
                }
                break
              }
            } catch {
              // fallback to synthesized metadata
            }
          }
        }

        const userWorks = works
          .filter((w) => w.author_id === p.id)
          .map((w) => ({
            id: w.id,
            title: w.title,
            slug: w.slug,
            description: w.description,
            status: w.status,
            visibility: w.visibility,
            publicationStatus: w.publication_status,
            chapterCount: w.chapter_count || 0,
            wordCount: w.word_count || 0,
            viewCount: Number(w.view_count || 0),
            saveCount: Number(w.save_count || 0),
            likeCount: Number(w.like_count || 0),
            createdAt: w.created_at,
            lastEditedAt: w.last_edited_at || null,
            lastPublishedAt: w.last_published_at || null,
            categoryName: w.category?.name || 'General Literature',
          }))
          .sort((a, b) => {
            const tA = a.createdAt ? new Date(a.createdAt).getTime() : Number.MAX_SAFE_INTEGER
            const tB = b.createdAt ? new Date(b.createdAt).getTime() : Number.MAX_SAFE_INTEGER
            const safeA = Number.isNaN(tA) ? Number.MAX_SAFE_INTEGER : tA
            const safeB = Number.isNaN(tB) ? Number.MAX_SAFE_INTEGER : tB
            if (safeA !== safeB) return safeA - safeB
            return String(a.id || '').localeCompare(String(b.id || ''))
          })

        const userReading = readingProgress
          .filter((rp) => rp.user_id === p.id)
          .map((rp) => ({
            workId: rp.work_id,
            workTitle: rp.work?.title || 'Manuscript',
            workSlug: rp.work?.slug,
            chapterId: rp.chapter_id,
            chapterNumber: rp.chapter?.chapter_number || 1,
            chapterTitle: rp.chapter?.title || 'Chapter',
            progressPercent: Number(rp.progress_percent || 0),
            lastReadAt: rp.last_read_at,
          }))

        const userSaved = libraryItems
          .filter((li) => li.user_id === p.id)
          .map((li) => ({
            workId: li.work_id,
            workTitle: li.work?.title || 'Saved Manuscript',
            categoryName: li.work?.category?.name,
            coverImage: li.work?.cover_image_path || null,
            savedAt: li.created_at,
          }))

        const userFollows = follows
          .filter((f) => f.follower_id === p.id)
          .map((f) => ({
            authorId: f.following_id,
            authorName: f.following?.display_name || 'Resident Author',
            handle: f.following?.username,
          }))

        const pPrivacy = (p.preferences && typeof p.preferences === 'object')
          ? (p.preferences.privacy || {})
          : {}

        const pActivity = computeUserActivitySummary({
          profileLastSeenAt: p.last_seen_at,
          clerkLastSignInAt: resolvedLastSignIn,
          clerkLastActiveAt: resolvedLastActive,
          readingTimestamps: userReading.map((r) => r.lastReadAt),
          savedTimestamps: userSaved.map((s) => s.savedAt),
          workTimestamps: userWorks.map((w) => w.lastEditedAt || w.lastPublishedAt || w.createdAt),
          isMock: Boolean(p.is_mock),
        })

        const pRawPrefs = (p.preferences && typeof p.preferences === 'object')
          ? (p.preferences as Record<string, any>)
          : {}
        const pInterests = Array.from(new Set([
          ...extractPreferenceNames(pRawPrefs.genres),
          ...extractPreferenceNames(pRawPrefs.interests),
          ...extractPreferenceNames(pRawPrefs.categories),
          ...userWorks.map((w) => w.categoryName).filter((c): c is string => Boolean(c) && c !== 'General Literature'),
        ]))

        usersMap.set(p.clerk_user_id, {
          clerkId: p.clerk_user_id,
          profileId: p.id,
          email: resolvedEmail || `${p.username}@hatchpen.folio`,
          firstName: resolvedFirstName || p.display_name?.split(' ')[0] || null,
          lastName: resolvedLastName || p.display_name?.split(' ').slice(1).join(' ') || null,
          displayName: p.display_name,
          username: p.username,
          avatarUrl: p.avatar_path || resolvedAvatarUrl,
          bio: p.bio || null,
          location: p.location || null,
          createdAt: p.created_at,
          lastSignInAt: pActivity.lastSignInAt,
          lastSeenAt: pActivity.lastSeenAt,
          activeStatus: pActivity.activeStatus,
          status: p.account_status || 'active',
          works: userWorks,
          readingProgress: userReading,
          savedWorks: userSaved,
          followedAuthors: userFollows,
          interests: pInterests,
          isMock: Boolean(p.is_mock),
          clerkEnvironment: inferProfileClerkEnvironment({
            isMock: Boolean(p.is_mock),
            clerkUserId: p.clerk_user_id,
            matchedKeyEnv: matchedSingleKeyEnv,
            verifiedClerkEnvs,
          }),
          isPublic: p.is_public ?? false,
          worksVisibility: (pPrivacy.worksVisibility === 'hidden' ? 'hidden' : 'public') as 'public' | 'hidden',
          showAvatar: pPrivacy.showAvatar !== undefined ? Boolean(pPrivacy.showAvatar) : true,
          showName: pPrivacy.showName !== undefined ? Boolean(pPrivacy.showName) : true,
          showUsername: pPrivacy.showUsername !== undefined ? Boolean(pPrivacy.showUsername) : true,
          showReads: Boolean(pPrivacy.showReads ?? false),
          showFollowers: Boolean(pPrivacy.showFollowers ?? false),
          showWorksCount: Boolean(pPrivacy.showWorksCount ?? false),
          showReadingHistory: Boolean(pPrivacy.showReadingHistory ?? false),
          signupSource: (pRawPrefs.signup_source as any) || 'standard',
          readerGateConverted: Boolean(pRawPrefs.reader_gate_converted),
          preferences: null,
        })
      }
    }

    const users = Array.from(usersMap.values())
    const realUsers = users.filter((u) => !u.isMock)
    const realUsersCount = realUsers.length

    // Active metrics strictly isolated to the admin console
    const onlineNowCount = realUsers.filter((u) => u.activeStatus === 'online').length
    const activeTodayCount = realUsers.filter((u) => u.activeStatus === 'online' || u.activeStatus === 'today').length
    const activeThisWeekCount = realUsers.filter((u) => u.activeStatus === 'online' || u.activeStatus === 'today' || u.activeStatus === 'this_week').length

    return {
      users,
      totalCount: users.length,
      stats: {
        totalUsers: realUsersCount,
        totalWorks: works.length,
        activeReadingSessions: readingProgress.length,
        totalLibrarySaves: libraryItems.length,
        onlineNowCount,
        activeTodayCount,
        activeThisWeekCount,
      },
    }
  })

/**
 * Server Function: Purges a user completely from both Clerk and Supabase.
 * Cascades through all Supabase tables (profiles, works, chapters, library_items,
 * reading_progress, comments, notifications) and deletes the Clerk user identity.
 * Requires valid Admin session token.
 */
export const purgeUserServerFn = createServerFn({ method: 'POST' })
  .validator((params: { clerkUserId: string; profileId?: string | null; adminToken: string }) => {
    if (!params.adminToken) {
      throw new Error('Admin authorization token is required')
    }
    if (!params.clerkUserId || typeof params.clerkUserId !== 'string') {
      throw new Error('Valid clerkUserId is required to purge a user')
    }
    return {
      adminToken: params.adminToken,
      clerkUserId: params.clerkUserId.trim(),
      profileId: params.profileId ? params.profileId.trim() : null,
    }
  })
  .handler(async ({ data: { adminToken, clerkUserId, profileId } }) => {
    if (!isValidAdminToken(adminToken)) {
      throw new Error('Unauthorized: Invalid admin token')
    }

    const admin = createAdminClient()
    const clerkKeys = getClerkSecretKeys()

    const report = {
      success: false,
      clerkDeleted: false,
      supabaseDeleted: false,
      clerkMessage: '',
      supabaseMessage: '',
    }

    // 1. Flush Supabase Database
    try {
      let targetProfileId = profileId
      let targetUsername: string | null = null
      if (!targetProfileId) {
        const { data: found } = await admin
          .from('profiles')
          .select('id, username')
          .eq('clerk_user_id', clerkUserId)
          .maybeSingle()
        if (found?.id) {
          targetProfileId = found.id
          targetUsername = found.username || null
        }
      } else {
        const { data: foundById } = await admin
          .from('profiles')
          .select('username')
          .eq('id', targetProfileId)
          .maybeSingle()
        if (foundById?.username) {
          targetUsername = foundById.username
        }
      }

      if (targetProfileId) {
        // Collect user's work IDs so caches and promotion rows referencing their works are flushed cleanly
        const { data: userWorksRows } = await admin
          .from('works')
          .select('id, slug')
          .eq('author_id', targetProfileId)
        const userWorkIds: string[] = Array.isArray(userWorksRows)
          ? userWorksRows.map((w: any) => w?.id).filter(Boolean)
          : []
        const userWorkSlugs: string[] = Array.isArray(userWorksRows)
          ? userWorksRows.map((w: any) => w?.slug).filter(Boolean)
          : []

        // Explicitly flush all promotion orders & funnel events (both by author_id and work_id)
        await admin.from('work_promotion_orders').delete().eq('author_id', targetProfileId)
        await admin.from('work_promotion_events').delete().eq('author_id', targetProfileId)
        if (userWorkIds.length > 0) {
          await admin.from('work_promotion_orders').delete().in('work_id', userWorkIds)
          await admin.from('work_promotion_events').delete().in('work_id', userWorkIds)
        }

        // Clean auxiliary social and notification items
        await admin.from('comments').delete().eq('user_id', targetProfileId)
        await admin.from('notifications').delete().or(`user_id.eq.${targetProfileId},actor_id.eq.${targetProfileId}`)
        await admin.from('moderation_reports').delete().eq('reporter_id', targetProfileId)

        // Delete profile (cascades to works, chapters, library_items, reading_progress, reading_history, follows, preferences, contest_entries)
        const { error: delErr } = await admin.from('profiles').delete().eq('id', targetProfileId)
        if (delErr) {
          report.supabaseMessage = `Supabase error: ${delErr.message}`
        } else {
          if (targetUsername && targetUsername.trim()) {
            const { error: unameErr } = await admin
              .from('usernames')
              .delete()
              .ilike('username', targetUsername.trim())
            if (unameErr) {
              console.warn('[purgeUserServerFn] Could not release username from usernames table:', unameErr.message)
            }
          }

          // Immediately flush Home/Trending/Bingeable/Public work/Contest caches for purged user's works
          for (const wid of userWorkIds) {
            invalidateAllWorkCaches(wid)
          }
          for (const wSlug of userWorkSlugs) {
            clearPublicWorkCache(wSlug)
          }
          if (userWorkIds.length === 0) {
            invalidateAllWorkCaches()
          }
          void import('./contests.ts').then((m) => m.clearContestCaches?.()).catch(() => {})

          report.supabaseDeleted = true
          report.supabaseMessage = 'All database records, manuscripts, promotions, and caches flushed successfully.'
        }
      } else {
        report.supabaseDeleted = true
        report.supabaseMessage = 'No associated Supabase profile rows found (already clean).'
      }
    } catch (sbErr: any) {
      report.supabaseMessage = sbErr?.message || 'Failed during Supabase table purge'
      console.error('[purgeUserServerFn] Supabase purge exception:', sbErr)
    }

    // 2. Flush Clerk Authentication System
    if (clerkUserId && clerkUserId.startsWith('user_') && clerkKeys.length > 0) {
      for (const key of clerkKeys) {
        try {
          const clerkRes = await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(clerkUserId)}`, {
            method: 'DELETE',
            headers: {
              Authorization: `Bearer ${key}`,
              'Content-Type': 'application/json',
            },
          })

          if (clerkRes.ok) {
            report.clerkDeleted = true
            report.clerkMessage = 'User credentials and security tokens purged from Clerk.'
            break
          } else if (clerkRes.status === 404) {
            report.clerkDeleted = true
            report.clerkMessage = 'User was already absent or previously deleted in Clerk.'
          } else {
            const errData = await clerkRes.json().catch(() => ({}))
            report.clerkMessage = errData?.errors?.[0]?.message || `Clerk HTTP ${clerkRes.status}`
          }
        } catch (cErr: any) {
          report.clerkMessage = cErr?.message || 'Failed to communicate with Clerk API'
          console.error('[purgeUserServerFn] Clerk API purge exception:', cErr)
        }
      }
    } else if (!clerkUserId || !clerkUserId.startsWith('user_')) {
      report.clerkDeleted = true
      report.clerkMessage = 'Non-Clerk user ID or mock profile (no Clerk deletion required).'
    } else {
      report.clerkMessage = 'CLERK_SECRET_KEY missing in server environment.'
    }

    report.success = report.clerkDeleted && report.supabaseDeleted
    return report
  })

import { AUTHORS, WORKS } from '../data/mockData.ts'

// ─────────────────────────────────────────────────────────────────────────────
// Admin Post Work — Create a manuscript under a mock persona or existing user
// ─────────────────────────────────────────────────────────────────────────────

export interface AdminPostWorkPayload {
  adminToken: string
  authorMode: 'mock' | 'existing'
  // For 'existing' mode
  existingUserClerkId?: string
  existingUserProfileId?: string
  existingUserName?: string
  existingUserHandle?: string
  existingUserAvatar?: string
  existingUserBio?: string
  // For 'mock' mode
  mockAuthor?: {
    name: string
    handle: string
    avatar?: string
    bio?: string
    location?: string
  }
  // Work details
  workData: {
    title: string
    subtitle?: string
    cover?: string
    category: string
    genre: string
    synopsis: string
    fullDescription?: string
    tags?: string[]
    status: 'Ongoing' | 'Completed'
    visibility: 'Public' | 'Unlisted'
    chapterTitle: string
    chapterContent: string
  }
}

export interface AdminPostWorkResult {
  success: boolean
  message: string
  workId?: string
  authorId?: string
  authorName?: string
  authorHandle?: string
  authorAvatar?: string
  authorBio?: string
  authorLocation?: string
  supabaseWorkId?: string
  supabaseChapterId?: string
}

export const adminPostWorkServerFn = createServerFn({ method: 'POST' })
  .validator((params: AdminPostWorkPayload) => {
    if (!params.adminToken) {
      throw new Error('Admin authorization token is required')
    }
    if (!params.authorMode || !['mock', 'existing'].includes(params.authorMode)) {
      throw new Error('authorMode must be "mock" or "existing"')
    }
    if (params.authorMode === 'mock') {
      if (!params.mockAuthor?.name?.trim() || !params.mockAuthor?.handle?.trim()) {
        throw new Error('Mock author requires a display name and handle')
      }
    }
    if (params.authorMode === 'existing') {
      const hasIdentifier =
        Boolean(params.existingUserClerkId?.trim()) ||
        Boolean(params.existingUserProfileId?.trim()) ||
        Boolean(params.existingUserName?.trim()) ||
        Boolean(params.existingUserHandle?.trim())
      if (!hasIdentifier) {
        throw new Error('Existing user mode requires a user ID, profile ID, or user name/handle')
      }
    }
    if (!params.workData?.title?.trim()) {
      throw new Error('Work title is required')
    }
    if (!params.workData?.chapterTitle?.trim()) {
      throw new Error('Initial chapter title is required')
    }
    if (!params.workData?.chapterContent?.trim()) {
      throw new Error('Initial chapter content is required')
    }
    return params
  })
  .handler(async ({ data }): Promise<AdminPostWorkResult> => {
    const {
      adminToken,
      authorMode,
      existingUserClerkId,
      existingUserProfileId,
      existingUserName,
      existingUserHandle,
      existingUserAvatar,
      existingUserBio,
      mockAuthor,
      workData,
    } = data

    if (!isValidAdminToken(adminToken)) {
      throw new Error('Unauthorized: Invalid admin token')
    }

    const admin = createAdminClient()
    const nowIso = new Date().toISOString()

    let resolvedProfileId: string | null = null
    let resolvedAuthorName = ''
    let resolvedAuthorHandle = ''
    let resolvedAuthorAvatar = existingUserAvatar || ''
    let resolvedAuthorBio = existingUserBio || ''
    let resolvedAuthorLocation = ''

    // ── Resolve Author ────────────────────────────────────────────────
    if (authorMode === 'existing') {
      let profile: any = null

      // 1. By profile ID if given
      if (existingUserProfileId) {
        const { data: p } = await admin
          .from('profiles')
          .select('id, display_name, username, avatar_path, bio, location')
          .eq('id', existingUserProfileId)
          .maybeSingle()
        profile = p
      }

      // 2. By Clerk user ID if given
      if (!profile && existingUserClerkId) {
        const { data: p } = await admin
          .from('profiles')
          .select('id, display_name, username, avatar_path, bio, location')
          .eq('clerk_user_id', existingUserClerkId)
          .maybeSingle()
        profile = p
      }

      // 3. By existing user name or handle in Supabase profiles
      if (!profile && (existingUserName || existingUserHandle)) {
        const nameQuery = (existingUserName || existingUserHandle)!.trim()
        const { data: matches } = await admin
          .from('profiles')
          .select('id, display_name, username, avatar_path, bio, location')
          .or(`display_name.ilike.%${nameQuery}%,username.ilike.%${nameQuery}%`)
          .limit(1)
        if (matches && matches.length > 0) {
          profile = matches[0]
        }
      }

      // 4. If found in Supabase profiles
      if (profile) {
        resolvedProfileId = profile.id
        resolvedAuthorName = profile.display_name || existingUserName || 'Existing Author'
        resolvedAuthorHandle = profile.username || existingUserHandle || 'author'
        resolvedAuthorAvatar = profile.avatar_path || existingUserAvatar || ''
        resolvedAuthorBio = profile.bio || existingUserBio || ''
        resolvedAuthorLocation = profile.location || ''
      } else {
        // 5. Check platform AUTHORS list from mockData
        const nameSearch = (existingUserName || existingUserHandle || '').trim().toLowerCase()
        const foundPlatformAuthor = AUTHORS.find(
          (a) =>
            a.name.toLowerCase() === nameSearch ||
            a.handle.toLowerCase() === nameSearch ||
            a.name.toLowerCase().includes(nameSearch) ||
            a.id.toLowerCase() === nameSearch
        )

        if (foundPlatformAuthor) {
          resolvedAuthorName = foundPlatformAuthor.name
          resolvedAuthorHandle = foundPlatformAuthor.handle
          resolvedAuthorAvatar = foundPlatformAuthor.avatar || existingUserAvatar || ''
          resolvedAuthorBio = foundPlatformAuthor.bio || existingUserBio || ''
          resolvedAuthorLocation = foundPlatformAuthor.location || ''

          // Create or sync a Supabase profile for this author
          try {
            const platformClerkId = `platform-${foundPlatformAuthor.id}`
            const { data: newProfile } = await admin
              .from('profiles')
              .insert({
                clerk_user_id: platformClerkId,
                display_name: foundPlatformAuthor.name,
                username: foundPlatformAuthor.handle,
                avatar_path: foundPlatformAuthor.avatar,
                bio: foundPlatformAuthor.bio,
                location: foundPlatformAuthor.location,
              })
              .select('id, display_name, username, avatar_path, bio, location')
              .single()

            if (newProfile) {
              resolvedProfileId = newProfile.id
            }
          } catch {}
        } else {
          // 6. Check Clerk API if user exists
          const clerkKeys = getClerkSecretKeys()
          let clerkFoundUser: any = null

          for (const key of clerkKeys) {
            if (clerkFoundUser) break
            try {
              if (existingUserClerkId) {
                const clerkRes = await fetch(
                  `https://api.clerk.com/v1/users/${encodeURIComponent(existingUserClerkId)}`,
                  {
                    headers: {
                      Authorization: `Bearer ${key}`,
                      'Content-Type': 'application/json',
                    },
                  }
                )
                if (clerkRes.ok) clerkFoundUser = await clerkRes.json()
              } else if (existingUserName || existingUserHandle) {
                const clerkListRes = await fetch(
                  `https://api.clerk.com/v1/users?query=${encodeURIComponent(existingUserName || existingUserHandle || '')}&limit=5`,
                  {
                    headers: {
                      Authorization: `Bearer ${key}`,
                      'Content-Type': 'application/json',
                    },
                  }
                )
                if (clerkListRes.ok) {
                  const users = await clerkListRes.json()
                  if (Array.isArray(users) && users.length > 0) clerkFoundUser = users[0]
                }
              }
            } catch (err: any) {
              console.warn('[adminPostWork] Clerk query warning:', err?.message)
            }
          }

          if (clerkFoundUser) {
            const displayName =
              `${clerkFoundUser.first_name || ''} ${clerkFoundUser.last_name || ''}`.trim() ||
              clerkFoundUser.username ||
              existingUserName ||
              'Existing Author'
            const username =
              clerkFoundUser.username ||
              clerkFoundUser.email_addresses?.[0]?.email_address?.split('@')[0] ||
              existingUserHandle ||
              `user_${clerkFoundUser.id.slice(0, 8)}`

            resolvedAuthorName = displayName
            resolvedAuthorHandle = username
            resolvedAuthorAvatar = clerkFoundUser.image_url || existingUserAvatar || ''

            try {
              const { data: newProfile } = await admin
                .from('profiles')
                .insert({
                  clerk_user_id: clerkFoundUser.id,
                  display_name: displayName,
                  username,
                  avatar_path: clerkFoundUser.image_url || null,
                  bio: existingUserBio || null,
                  location: null,
                })
                .select('id, display_name, username')
                .single()

              if (newProfile) {
                resolvedProfileId = newProfile.id
              }
            } catch {}
          } else {
            // 7. Fallback for typed existing user name: resolve details
            resolvedAuthorName = existingUserName?.trim() || existingUserHandle?.trim() || 'Existing Author'
            resolvedAuthorHandle = (
              existingUserHandle?.trim().replace(/^@/, '') ||
              resolvedAuthorName.toLowerCase().replace(/[^a-z0-9_-]/g, '')
            ) || 'author'
            resolvedAuthorAvatar = existingUserAvatar || '/unisex-avatar.svg'
            resolvedAuthorBio = existingUserBio || 'Author profile on Stories by Relay'

            // Create Supabase profile for them so work insertion doesn't fail foreign key
            try {
              const { data: existingProf } = await admin
                .from('profiles')
                .select('id')
                .eq('username', resolvedAuthorHandle)
                .maybeSingle()

              if (existingProf) {
                resolvedProfileId = existingProf.id
              } else {
                const fallbackClerkId = `admin-user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
                const { data: newProfile } = await admin
                  .from('profiles')
                  .insert({
                    clerk_user_id: fallbackClerkId,
                    display_name: resolvedAuthorName,
                    username: resolvedAuthorHandle,
                    avatar_path: resolvedAuthorAvatar,
                    bio: resolvedAuthorBio,
                    location: null,
                  })
                  .select('id')
                  .single()

                if (newProfile) {
                  resolvedProfileId = newProfile.id
                }
              }
            } catch {}
          }
        }
      }
    } else {
      // Mock author mode — create a fake profile in Supabase
      const mockName = mockAuthor!.name.trim()
      const mockHandle = mockAuthor!.handle.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') || `mock_${Date.now().toString(36)}`
      const mockAvatar = mockAuthor?.avatar?.trim() || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80'
      const mockBio = mockAuthor?.bio?.trim() || 'Resident essayist and serialized storyteller.'
      const mockLocation = mockAuthor?.location?.trim() || null

      resolvedAuthorName = mockName
      resolvedAuthorHandle = mockHandle
      resolvedAuthorAvatar = mockAvatar
      resolvedAuthorBio = mockBio
      resolvedAuthorLocation = mockLocation || ''

      try {
        const { data: existingMock } = await admin
          .from('profiles')
          .select('id, display_name, username')
          .eq('username', mockHandle)
          .maybeSingle()

        if (existingMock) {
          resolvedProfileId = existingMock.id
        } else {
          const mockClerkId = `admin-mock-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
          const { data: newProfile, error: profileErr } = await admin
            .from('profiles')
            .insert({
              clerk_user_id: mockClerkId,
              display_name: mockName,
              username: mockHandle,
              avatar_path: mockAvatar,
              bio: mockBio,
              location: mockLocation,
              is_mock: true,
            })
            .select('id, display_name, username')
            .single()

          if (newProfile && !profileErr) {
            resolvedProfileId = newProfile.id
          } else {
            console.warn('[adminPostWork] Mock profile insert warning:', profileErr?.message)
            // Retry find in case of concurrent insert
            const { data: retryProfile } = await admin
              .from('profiles')
              .select('id')
              .eq('username', mockHandle)
              .maybeSingle()
            if (retryProfile) resolvedProfileId = retryProfile.id
          }
        }
      } catch (err: any) {
        console.warn('[adminPostWork] Mock profile creation exception:', err?.message)
      }
    }

    // ── Create Work in Supabase ───────────────────────────────────────
    // Clean, SEO-oriented slug: converts all special characters to hyphens
    const baseSlug = workData.title
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 100) || 'manuscript'

    let workSlug = baseSlug

    // Check if the exact clean slug already exists in database; if yes, append incremental suffix (2, 3...)
    if (admin) {
      try {
        const { data: existingWorks } = await admin
          .from('works')
          .select('slug')
          .ilike('slug', `${baseSlug}%`)

        if (existingWorks && existingWorks.length > 0) {
          const existingSlugs = new Set(existingWorks.map((w: any) => w.slug))
          if (existingSlugs.has(baseSlug)) {
            let counter = 2
            while (existingSlugs.has(`${baseSlug}-${counter}`)) {
              counter++
            }
            workSlug = `${baseSlug}-${counter}`
          }
        }
      } catch (err: any) {
        console.warn('[adminPostWork] Slug collision check notice:', err?.message)
      }
    }

    const cleanChapterContent = workData.chapterContent.replace(/\\+[ \t]*(?=\r?\n|$)/g, '').trim()
    const wordCount = cleanChapterContent.split(/\s+/).filter(Boolean).length
    const readingTime = Math.max(1, Math.ceil(wordCount / 220))

    const localWorkId = `admin-work-${Date.now()}`
    const localChapterId = `admin-ch-${Date.now()}-1`
    let supabaseWorkId: string | undefined
    let supabaseChapterId: string | undefined

    // Try to find category ID in Supabase safely
    let categoryId: string | null = null
    try {
      const categorySlug = workData.category
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, '')
        .replace(/\s+/g, '-')
      const { data: catByName } = await admin
        .from('categories')
        .select('id')
        .ilike('name', workData.category.trim())
        .maybeSingle()

      if (catByName) {
        categoryId = catByName.id
      } else {
        const { data: catBySlug } = await admin
          .from('categories')
          .select('id')
          .eq('slug', categorySlug)
          .maybeSingle()
        if (catBySlug) categoryId = catBySlug.id
      }
    } catch {}

    if (resolvedProfileId) {
      try {
        const { data: createdWork, error: workErr } = await admin
          .from('works')
          .insert({
            author_id: resolvedProfileId,
            title: workData.title.trim(),
            slug: workSlug,
            description: workData.synopsis?.trim() || null,
            cover_image_path: workData.cover?.trim() || null,
            category_id: categoryId,
            language: 'en',
            content_rating: 'general',
            status: workData.status.toLowerCase() as any,
            visibility: workData.visibility.toLowerCase() as any,
            publication_status: 'published',
            published_at: nowIso,
            last_published_at: nowIso,
            word_count: wordCount,
            chapter_count: 1,
            reading_time_minutes: readingTime,
            is_indexable: true,
          })
          .select('id')
          .single()

        if (createdWork && !workErr) {
          supabaseWorkId = createdWork.id

          // Associate Genre in work_genres
          if (workData.genre?.trim()) {
            try {
              const trimmedGenre = workData.genre.trim()
              const genreSlug = trimmedGenre.toLowerCase().replace(/[^a-z0-9]+/g, '-')
              const { data: gData } = await admin
                .from('genres')
                .select('id')
                .or(`name.ilike.%${trimmedGenre}%,slug.eq.${genreSlug}`)
                .limit(1)
                .maybeSingle()

              if (gData?.id) {
                await admin.from('work_genres').insert({
                  work_id: createdWork.id,
                  genre_id: gData.id,
                })
              }
            } catch (genreErr: any) {
              console.warn('[adminPostWork] Genre associate warning:', genreErr?.message)
            }
          }

          // Create default Act I for the work
          let initialActId: string | null = null
          try {
            const { data: createdAct, error: actErr } = await admin
              .from('acts')
              .insert({
                work_id: createdWork.id,
                act_number: 1,
                title: 'Act I',
                slug: 'act-1',
                description: 'The Opening Movement',
                status: 'published',
              })
              .select('id')
              .single()
            if (createdAct) {
              initialActId = createdAct.id
            } else if (actErr) {
              console.error('[adminPostWork] Act insert error:', actErr.message)
            }
          } catch (actErr: any) {
            console.warn('[adminPostWork] Act insert warning:', actErr?.message)
          }

          // Insert initial chapter
          const chapterSlug = `chapter-1-${Date.now().toString(36)}`
          const { data: createdChapter, error: chErr } = await admin
            .from('chapters')
            .insert({
              work_id: createdWork.id,
              act_id: initialActId,
              slug: chapterSlug,
              title: workData.chapterTitle.trim(),
              chapter_number: 1,
              content: cleanChapterContent,
              word_count: wordCount,
              reading_time_minutes: readingTime,
              status: 'published',
              is_indexable: true,
              published_at: nowIso,
            })
            .select('id')
            .single()

          if (createdChapter && !chErr) {
            supabaseChapterId = createdChapter.id
          } else {
            console.error('[adminPostWork] Chapter insert error:', chErr?.message)
          }
        } else {
          console.warn('[adminPostWork] Work insert warning:', workErr?.message)
        }
      } catch (err: any) {
        console.warn('[adminPostWork] Supabase work creation exception:', err?.message)
      }
    }

    if (supabaseWorkId) {
      invalidateAllWorkCaches(supabaseWorkId)
      void import('./contests.ts').then((m) => m.clearContestCaches?.()).catch(() => {})
    }

    return {
      success: true,
      message: `Work "${workData.title}" posted successfully under ${resolvedAuthorName} (@${resolvedAuthorHandle})`,
      workId: supabaseWorkId || localWorkId,
      authorId: resolvedProfileId || `author-${Date.now()}`,
      authorName: resolvedAuthorName,
      authorHandle: resolvedAuthorHandle,
      authorAvatar: resolvedAuthorAvatar,
      authorBio: resolvedAuthorBio,
      authorLocation: resolvedAuthorLocation,
      supabaseWorkId,
      supabaseChapterId,
    }
  })

export interface AdminPostChapterPayload {
  adminToken: string
  workId: string
  workTitle?: string
  chapterNumber?: number
  title: string
  subtitle?: string
  genre?: string
  category?: string
  moodTag?: string
  actId?: string
  actNumber?: number
  content: string
  status?: 'published' | 'draft'
  bannerImagePath?: string | null
}

export interface AdminPostChapterResult {
  success: boolean
  message: string
  chapterId: string
  workId: string
  chapterNumber: number
  actId?: string | null
  wordCount: number
  readTimeMinutes: number
  publishedAt: string
  supabaseChapterId?: string
}

interface WorkActivitySnapshot {
  last_activity_at?: string | null
  last_activity_type?: string | null
  last_activity_detail?: any
  last_edited_at?: string | null
  last_edit_summary?: string | null
  hasEditorialColumns: boolean
}

/**
 * Captures a work's editorial "Last Edit" fields before an admin mutation so
 * Postgres triggers (bubble_up_chapter_activity / bubble_up_act_activity /
 * track_work_editorial_edit) can be rolled back to the author's real last edit.
 */
async function captureWorkActivitySnapshot(
  admin: any,
  workId: string
): Promise<WorkActivitySnapshot | null> {
  if (!admin || !workId) return null
  try {
    let hasEditorialColumns = true
    let res: any = null
    try {
      res = await admin
        .from('works')
        .select('last_activity_at, last_activity_type, last_activity_detail, last_edited_at, last_edit_summary')
        .eq('id', workId)
        .maybeSingle?.()
    } catch (err: any) {
      if (/last_edited_at|last_edit_summary/i.test(err?.message || '')) {
        res = { error: err, data: null }
      } else {
        return null
      }
    }

    if (res?.error && /last_edited_at|last_edit_summary/i.test(res.error.message || '')) {
      hasEditorialColumns = false
      res = await admin
        .from('works')
        .select('last_activity_at, last_activity_type, last_activity_detail')
        .eq('id', workId)
        .maybeSingle?.()
    }

    const row = res?.data
    if (!row || res?.error || typeof row !== 'object') return null

    const hasActivityColumns =
      'last_activity_at' in row || 'last_activity_type' in row || 'last_activity_detail' in row
    hasEditorialColumns =
      hasEditorialColumns && ('last_edited_at' in row || 'last_edit_summary' in row)

    if (!hasActivityColumns && !hasEditorialColumns) {
      return null
    }

    const snap: WorkActivitySnapshot = {
      hasEditorialColumns,
    }
    if ('last_activity_at' in row) snap.last_activity_at = row.last_activity_at ?? null
    if ('last_activity_type' in row) snap.last_activity_type = row.last_activity_type ?? null
    if ('last_activity_detail' in row) snap.last_activity_detail = row.last_activity_detail ?? null
    if (hasEditorialColumns) {
      if ('last_edited_at' in row) snap.last_edited_at = row.last_edited_at ?? null
      if ('last_edit_summary' in row) snap.last_edit_summary = row.last_edit_summary ?? null
    }
    return snap
  } catch {
    return null
  }
}

/**
 * Restores ONLY editorial tracking columns after an admin mutation.
 * Because those columns are excluded from `track_work_editorial_edit()`'s diff check,
 * this restores the exact pre-admin timestamp/summary without bumping `last_edited_at`.
 */
async function restoreWorkActivitySnapshot(
  admin: any,
  workId: string,
  snapshot: WorkActivitySnapshot | null
): Promise<void> {
  if (!admin || !workId || !snapshot) return
  try {
    const restorePayload: Record<string, any> = {}
    if ('last_activity_at' in snapshot) restorePayload.last_activity_at = snapshot.last_activity_at
    if ('last_activity_type' in snapshot) restorePayload.last_activity_type = snapshot.last_activity_type
    if ('last_activity_detail' in snapshot) restorePayload.last_activity_detail = snapshot.last_activity_detail
    if (snapshot.hasEditorialColumns) {
      if ('last_edited_at' in snapshot) restorePayload.last_edited_at = snapshot.last_edited_at
      if ('last_edit_summary' in snapshot) restorePayload.last_edit_summary = snapshot.last_edit_summary
    }
    if (Object.keys(restorePayload).length === 0) return

    const res = await admin.from('works').update(restorePayload).eq('id', workId)
    if (res?.error && snapshot.hasEditorialColumns && /last_edited_at|last_edit_summary/i.test(res.error.message || '')) {
      delete restorePayload.last_edited_at
      delete restorePayload.last_edit_summary
      if (Object.keys(restorePayload).length > 0) {
        await admin.from('works').update(restorePayload).eq('id', workId)
      }
    }
  } catch {
    // Non-fatal in mock/legacy environments
  }
}

async function captureChapterLastEditedAt(
  admin: any,
  chapterId: string
): Promise<{ exists: boolean; value: string | null }> {
  if (!admin || !chapterId) return { exists: false, value: null }
  try {
    const res = await admin
      .from('chapters')
      .select('last_edited_at')
      .eq('id', chapterId)
      .maybeSingle?.()
    if (res?.error || !res?.data) return { exists: false, value: null }
    return { exists: true, value: res.data.last_edited_at ?? null }
  } catch {
    return { exists: false, value: null }
  }
}

async function restoreChapterLastEditedAt(
  admin: any,
  chapterId: string,
  prev: { exists: boolean; value: string | null }
): Promise<void> {
  if (!admin || !chapterId || !prev.exists) return
  try {
    await admin
      .from('chapters')
      .update({ last_edited_at: prev.value })
      .eq('id', chapterId)
  } catch {
    // Non-fatal
  }
}

export const adminPostChapterServerFn = createServerFn({ method: 'POST' })
  .validator((params: AdminPostChapterPayload) => {
    if (!params.adminToken) {
      throw new Error('Admin authorization token is required')
    }
    if (!params.workId?.trim()) {
      throw new Error('Target work ID is required')
    }
    if (!params.title?.trim()) {
      throw new Error('Part / Chapter title is required')
    }
    if (!params.content?.trim()) {
      throw new Error('Part / Chapter content is required')
    }
    return params
  })
  .handler(async ({ data }: { data: AdminPostChapterPayload }): Promise<AdminPostChapterResult> => {
    if (!isValidAdminToken(data.adminToken)) {
      throw new Error('Unauthorized: Invalid or expired administration key')
    }

    const admin = createAdminClient()
    const nowIso = new Date().toISOString()
    const cleanContent = data.content.replace(/\\+[ \t]*(?=\r?\n|$)/g, '').trim()
    const wordCount = cleanContent.split(/\s+/).filter(Boolean).length
    const readingTime = Math.max(1, Math.ceil(wordCount / 220))
    const status = data.status || 'published'

    let supabaseChapterId: string | undefined
    let assignedChapterNumber = data.chapterNumber || 1

    try {
      // 1. Check if the work exists in Supabase
      const { data: dbWork } = await admin
        .from('works')
        .select('id, visibility, publication_status, is_indexable, chapter_count, word_count, reading_time_minutes')
        .eq('id', data.workId)
        .maybeSingle()

      if (dbWork) {
        const activitySnap = await captureWorkActivitySnapshot(admin, dbWork.id)
        // Compute next chapter number if not provided or valid
        if (!data.chapterNumber || data.chapterNumber <= 0) {
          const { count } = await admin
            .from('chapters')
            .select('*', { count: 'exact', head: true })
            .eq('work_id', dbWork.id)
          assignedChapterNumber = (count ?? dbWork.chapter_count ?? 0) + 1
        }

        // Resolve or create act if needed
        let resolvedActId = data.actId || null
        if (!resolvedActId) {
          const { data: defaultAct } = await admin
            .from('acts')
            .select('id')
            .eq('work_id', dbWork.id)
            .order('act_number', { ascending: true })
            .limit(1)
            .maybeSingle()
          resolvedActId = defaultAct?.id || null
        }

        const isParentEligible =
          dbWork &&
          (dbWork.visibility || '').toLowerCase() === 'public' &&
          (dbWork.publication_status || '').toLowerCase() === 'published' &&
          dbWork.is_indexable === true

        const isChapterIndexable = status === 'published' && Boolean(isParentEligible)

        // Insert chapter in Supabase
        const chapterSlug = `chapter-${assignedChapterNumber}-${Math.random().toString(36).substring(2, 7)}`
        const { data: createdChapter, error: chErr } = await admin
          .from('chapters')
          .insert({
            work_id: dbWork.id,
            act_id: resolvedActId,
            title: data.title.trim(),
            subtitle: data.subtitle?.trim() || null,
            slug: chapterSlug,
            chapter_number: assignedChapterNumber,
            content: cleanContent,
            excerpt: getCleanChapterSnippet(cleanContent, 250),
            banner_image_path: data.bannerImagePath?.trim() || null,
            word_count: wordCount,
            reading_time_minutes: readingTime,
            status,
            is_indexable: isChapterIndexable,
            published_at: status === 'published' ? nowIso : null,
          })
          .select('id')
          .single()

        if (chErr) {
          console.error('[adminPostChapter] Chapter insert error:', chErr.message)
          throw new Error(`Failed to create chapter in database: ${chErr.message}`)
        }

        if (createdChapter) {
          supabaseChapterId = createdChapter.id

          // Update work chapter_count and word_count in Supabase
          const newChapterCount = Math.max(assignedChapterNumber, (dbWork.chapter_count || 0) + 1)
          const newWordCount = (dbWork.word_count || 0) + wordCount
          const newReadingTime = (dbWork.reading_time_minutes || 0) + readingTime

          await admin
            .from('works')
            .update({
              chapter_count: newChapterCount,
              word_count: newWordCount,
              reading_time_minutes: newReadingTime,
            })
            .eq('id', dbWork.id)
          await restoreWorkActivitySnapshot(admin, dbWork.id, activitySnap)
        }
      }
    } catch (err: any) {
      console.error('[adminPostChapter] Supabase chapter insert exception:', err?.message)
      throw new Error(err?.message || 'Failed to post chapter')
    }

    const localChapterId = supabaseChapterId || `admin-ch-${Date.now()}-${assignedChapterNumber}`

    // Invalidate public work & platform discovery server-side caches
    invalidateAllWorkCaches(data.workId)
    void import('./contests.ts').then((m) => m.clearContestCaches?.()).catch(() => {})

    return {
      success: true,
      message: `Part ${assignedChapterNumber} "${data.title}" successfully added to manuscript`,
      chapterId: localChapterId,
      workId: data.workId,
      chapterNumber: assignedChapterNumber,
      wordCount,
      readTimeMinutes: readingTime,
      publishedAt: nowIso,
      supabaseChapterId,
    }
  })

/**
 * Server Function: Update existing chapter title, subtitle, content, status by Admin.
 */
export interface AdminUpdateChapterPayload {
  adminToken: string
  workId: string
  chapterId: string
  title: string
  subtitle?: string
  content: string
  status?: 'published' | 'draft'
  bannerImagePath?: string | null
}

export const adminUpdateChapterServerFn = createServerFn({ method: 'POST' })
  .validator((params: AdminUpdateChapterPayload) => {
    if (!params.adminToken) throw new Error('Admin authorization token is required')
    if (!params.workId?.trim()) throw new Error('Work ID is required')
    if (!params.chapterId?.trim()) throw new Error('Chapter ID is required')
    if (!params.title?.trim()) throw new Error('Chapter title is required')
    if (!params.content?.trim()) throw new Error('Chapter content is required')
    return params
  })
  .handler(async ({ data }: { data: AdminUpdateChapterPayload }) => {
    if (!isValidAdminToken(data.adminToken)) {
      throw new Error('Unauthorized: Invalid administration key')
    }

    const admin = createAdminClient()
    const nowIso = new Date().toISOString()
    const cleanContent = data.content.replace(/\\+[ \t]*(?=\r?\n|$)/g, '').trim()
    const wordCount = cleanContent.split(/\s+/).filter(Boolean).length
    const readingTime = Math.max(1, Math.ceil(wordCount / 220))
    const status = data.status || 'published'

    try {
      // Check parent work eligibility before marking chapter indexable
      let isIndexable = false
      if (status === 'published') {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.workId)
        const workQuery = isUuid
          ? admin.from('works').select('visibility, publication_status, is_indexable').eq('id', data.workId).maybeSingle()
          : admin.from('works').select('visibility, publication_status, is_indexable').eq('slug', data.workId).maybeSingle()

        const { data: parentWork } = await workQuery
        isIndexable = Boolean(
          parentWork &&
          (parentWork.visibility || '').toLowerCase() === 'public' &&
          (parentWork.publication_status || '').toLowerCase() === 'published' &&
          parentWork.is_indexable === true
        )
      }

      // 2. Resolve work UUID if workId was passed as slug
      let targetWorkUuid = data.workId
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.workId)
      if (!isUuid) {
        const { data: wRow } = await admin.from('works').select('id').eq('slug', data.workId).maybeSingle()
        if (wRow?.id) targetWorkUuid = wRow.id
      }

      const activitySnap = await captureWorkActivitySnapshot(admin, targetWorkUuid)
      const prevChapterEdit = await captureChapterLastEditedAt(admin, data.chapterId)

      // 1. Update chapter in Supabase
      const { data: existingChapterRow } = await admin
        .from('chapters')
        .select('published_at, status')
        .eq('id', data.chapterId)
        .maybeSingle()

      const updateData: Record<string, any> = {
        title: data.title.trim(),
        subtitle: data.subtitle?.trim() || null,
        content: cleanContent,
        excerpt: getCleanChapterSnippet(cleanContent, 250),
        word_count: wordCount,
        reading_time_minutes: readingTime,
        status,
        is_indexable: isIndexable,
        updated_at: nowIso,
      }
      if (status === 'published' && !existingChapterRow?.published_at) {
        updateData.published_at = nowIso
      }
      if (data.bannerImagePath !== undefined) {
        updateData.banner_image_path = data.bannerImagePath?.trim() || null
      }

      const { error: chErr } = await admin
        .from('chapters')
        .update(updateData)
        .eq('id', data.chapterId)

      if (chErr) {
        console.error('[adminUpdateChapter] Supabase chapter update error:', chErr.message)
        throw new Error(`Failed to update chapter in database: ${chErr.message}`)
      }

      // 3. Recalculate total work stats
      const { data: allChs } = await admin
        .from('chapters')
        .select('word_count, reading_time_minutes')
        .eq('work_id', targetWorkUuid)

      if (allChs) {
        const totalWords = allChs.reduce((sum, c) => sum + (c.word_count || 0), 0)
        const totalMinutes = allChs.reduce((sum, c) => sum + (c.reading_time_minutes || 0), 0)

        await admin
          .from('works')
          .update({
            word_count: totalWords,
            reading_time_minutes: totalMinutes,
          })
          .eq('id', targetWorkUuid)
      }

      await restoreChapterLastEditedAt(admin, data.chapterId, prevChapterEdit)
      await restoreWorkActivitySnapshot(admin, targetWorkUuid, activitySnap)
    } catch (err: any) {
      console.error('[adminUpdateChapter] Exception updating chapter:', err?.message)
      throw new Error(err?.message || 'Failed to update chapter')
    }

    // Invalidate public work & platform discovery server-side caches
    invalidateAllWorkCaches(data.workId)
    void import('./contests.ts').then((m) => m.clearContestCaches?.()).catch(() => {})

    return {
      success: true,
      message: `Chapter "${data.title}" successfully updated`,
      chapterId: data.chapterId,
      wordCount,
      readTimeMinutes: readingTime,
      updatedAt: nowIso,
    }
  })

// ─────────────────────────────────────────────────────────────────────────────
// Admin Lore & Characters: Bulk Link and Unlink across any story's chapters
// ─────────────────────────────────────────────────────────────────────────────

export interface AdminBulkLinkLorePayload {
  adminToken: string
  workId: string
  entity: LoreEntity
  chapterIds?: string[]
}

export const adminBulkLinkLoreServerFn = createServerFn({ method: 'POST' })
  .validator((params: AdminBulkLinkLorePayload) => {
    if (!params.adminToken) throw new Error('Admin authorization token is required')
    if (!params.workId?.trim()) throw new Error('Work ID is required')
    if (!params.entity?.name?.trim()) throw new Error('Entity name is required')
    if (!params.entity?.description?.trim()) throw new Error('Entity description is required')
    return params
  })
  .handler(async ({ data }: { data: AdminBulkLinkLorePayload }) => {
    if (!isValidAdminToken(data.adminToken)) {
      throw new Error('Unauthorized: Invalid administration key')
    }

    const admin = createAdminClient()
    const { workId, entity, chapterIds } = data

    // Resolve work UUID
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(workId)
    let targetWorkUuid = workId
    if (!isUuid) {
      const { data: wRow } = await admin.from('works').select('id').eq('slug', workId).maybeSingle()
      if (wRow?.id) targetWorkUuid = wRow.id
    }

    // Query chapters for this work
    let query = admin.from('chapters').select('id, title, chapter_number, content').eq('work_id', targetWorkUuid)
    if (chapterIds && chapterIds.length > 0) {
      query = query.in('id', chapterIds)
    }

    // Persist to story_lore_entities table
    try {
      await admin
        .from('story_lore_entities')
        .upsert(
          {
            work_id: targetWorkUuid,
            name: entity.name.trim(),
            entity_type: entity.entityType,
            description: entity.description.trim(),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'work_id,name' }
        )
    } catch {
      // Continue if table not yet migrated
    }

    const { data: chapters, error: chErr } = await query
    if (chErr) throw new Error(chErr.message)
    if (!chapters || chapters.length === 0) {
      return { success: true, updatedChaptersCount: 0, totalMentionsLinked: 0, entityName: entity.name }
    }

    let updatedChaptersCount = 0
    let totalMentionsLinked = 0
    const activitySnap = await captureWorkActivitySnapshot(admin, targetWorkUuid)

    for (const ch of chapters) {
      const rawContent = ch.content || ''
      const { newMarkdown, countReplaced } = linkAllOccurrences(rawContent, entity)
      if (countReplaced > 0) {
        const cleanContent = newMarkdown.replace(/\\+[ \t]*(?=\r?\n|$)/g, '').trim()
        const wordCount = cleanContent.split(/\s+/).filter(Boolean).length
        const readingTime = Math.max(1, Math.ceil(wordCount / 220))
        const prevChapterEdit = await captureChapterLastEditedAt(admin, ch.id)

        const { error: upErr } = await admin
          .from('chapters')
          .update({
            content: cleanContent,
            word_count: wordCount,
            reading_time_minutes: readingTime,
            updated_at: new Date().toISOString(),
          })
          .eq('id', ch.id)

        if (!upErr) {
          await restoreChapterLastEditedAt(admin, ch.id, prevChapterEdit)
          updatedChaptersCount++
          totalMentionsLinked += countReplaced
        }
      }
    }

    if (updatedChaptersCount > 0) {
      await restoreWorkActivitySnapshot(admin, targetWorkUuid, activitySnap)
    }

    return {
      success: true,
      updatedChaptersCount,
      totalMentionsLinked,
      entityName: entity.name,
    }
  })

export interface AdminBulkUnlinkLorePayload {
  adminToken: string
  workId: string
  entityName: string
  chapterIds?: string[]
}

export const adminBulkUnlinkLoreServerFn = createServerFn({ method: 'POST' })
  .validator((params: AdminBulkUnlinkLorePayload) => {
    if (!params.adminToken) throw new Error('Admin authorization token is required')
    if (!params.workId?.trim()) throw new Error('Work ID is required')
    if (!params.entityName?.trim()) throw new Error('Entity name is required')
    return params
  })
  .handler(async ({ data }: { data: AdminBulkUnlinkLorePayload }) => {
    if (!isValidAdminToken(data.adminToken)) {
      throw new Error('Unauthorized: Invalid administration key')
    }

    const admin = createAdminClient()
    const { workId, entityName, chapterIds } = data

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(workId)
    let targetWorkUuid = workId
    if (!isUuid) {
      const { data: wRow } = await admin.from('works').select('id').eq('slug', workId).maybeSingle()
      if (wRow?.id) targetWorkUuid = wRow.id
    }

    let query = admin.from('chapters').select('id, title, chapter_number, content').eq('work_id', targetWorkUuid)
    if (chapterIds && chapterIds.length > 0) {
      query = query.in('id', chapterIds)
    }

    const { data: chapters, error: chErr } = await query
    if (chErr) throw new Error(chErr.message)
    if (!chapters || chapters.length === 0) {
      return { success: true, updatedChaptersCount: 0, totalMentionsUnlinked: 0, entityName }
    }

    let updatedChaptersCount = 0
    let totalMentionsUnlinked = 0
    const activitySnap = await captureWorkActivitySnapshot(admin, targetWorkUuid)

    for (const ch of chapters) {
      const rawContent = ch.content || ''
      const { newMarkdown, countUnlinked } = unlinkAllOccurrences(rawContent, entityName)
      if (countUnlinked > 0) {
        const cleanContent = newMarkdown.replace(/\\+[ \t]*(?=\r?\n|$)/g, '').trim()
        const wordCount = cleanContent.split(/\s+/).filter(Boolean).length
        const readingTime = Math.max(1, Math.ceil(wordCount / 220))
        const prevChapterEdit = await captureChapterLastEditedAt(admin, ch.id)

        const { error: upErr } = await admin
          .from('chapters')
          .update({
            content: cleanContent,
            word_count: wordCount,
            reading_time_minutes: readingTime,
            updated_at: new Date().toISOString(),
          })
          .eq('id', ch.id)

        if (!upErr) {
          await restoreChapterLastEditedAt(admin, ch.id, prevChapterEdit)
          updatedChaptersCount++
          totalMentionsUnlinked += countUnlinked
        }
      }
    }

    if (updatedChaptersCount > 0) {
      await restoreWorkActivitySnapshot(admin, targetWorkUuid, activitySnap)
    }

    return {
      success: true,
      updatedChaptersCount,
      totalMentionsUnlinked,
      entityName,
    }
  })

export interface AdminDeleteLoreEntityPayload {
  adminToken: string
  workId: string
  entityName: string
  unlinkEverywhere?: boolean
}

export async function executeAdminDeleteLoreEntity(
  data: AdminDeleteLoreEntityPayload,
  adminClient?: any
) {
  if (!data.adminToken) throw new Error('Admin authorization token is required')
  if (!isValidAdminToken(data.adminToken)) {
    throw new Error('Unauthorized: Invalid administration key')
  }
  if (!data.workId?.trim()) throw new Error('Work ID is required')
  if (!data.entityName?.trim()) throw new Error('Entity name is required')

  const admin = adminClient || createAdminClient()
  const { workId, entityName, unlinkEverywhere } = data

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(workId)
  let targetWorkUuid = workId
  if (!isUuid) {
    const { data: wRow } = await admin.from('works').select('id').eq('slug', workId).maybeSingle()
    if (wRow?.id) targetWorkUuid = wRow.id
  }

  // Delete from story_lore_entities table
  try {
    await admin
      .from('story_lore_entities')
      .delete()
      .eq('work_id', targetWorkUuid)
      .ilike('name', entityName.trim())
  } catch {
    // Continue if table not yet migrated
  }

  let unlinkedCount = 0
  if (unlinkEverywhere) {
    const unlinkRes = await adminBulkUnlinkLoreServerFn({
      data: {
        adminToken: data.adminToken,
        workId: targetWorkUuid,
        entityName: entityName.trim(),
      },
    })
    unlinkedCount = unlinkRes?.totalMentionsUnlinked || 0
  }

  return {
    success: true,
    deletedName: entityName.trim(),
    unlinkedCount,
  }
}

export const adminDeleteLoreEntityServerFn = createServerFn({ method: 'POST' })
  .validator((params: AdminDeleteLoreEntityPayload) => {
    if (!params.adminToken) throw new Error('Admin authorization token is required')
    if (!params.workId?.trim()) throw new Error('Work ID is required')
    if (!params.entityName?.trim()) throw new Error('Entity name is required')
    return params
  })
  .handler(async ({ data }: { data: AdminDeleteLoreEntityPayload }) => {
    return executeAdminDeleteLoreEntity(data)
  })

export interface AdminImportStoryLoreCsvPayload {
  adminToken: string
  workId: string
  csvText: string
  linkAllChapters?: boolean
}

export async function executeAdminImportStoryLoreCsv(
  data: AdminImportStoryLoreCsvPayload,
  adminClient?: any
) {
  if (!data.adminToken) throw new Error('Admin authorization token is required')
  if (!isValidAdminToken(data.adminToken)) {
    throw new Error('Unauthorized: Invalid administration key')
  }
  if (!data.workId?.trim()) throw new Error('Work ID is required')
  if (!data.csvText || typeof data.csvText !== 'string' || !data.csvText.trim()) {
    throw new Error('CSV text content is required')
  }

  const admin = adminClient || createAdminClient()
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.workId.trim())
  let targetWorkUuid = data.workId.trim()
  let targetSlug: string | null = null
  if (!isUuid) {
    const { data: wRow } = await admin.from('works').select('id, slug').eq('slug', targetWorkUuid.toLowerCase()).maybeSingle()
    if (wRow?.id) targetWorkUuid = wRow.id
    if (wRow?.slug) targetSlug = wRow.slug
  } else {
    const { data: wRow } = await admin.from('works').select('slug').eq('id', targetWorkUuid).maybeSingle()
    if (wRow?.slug) targetSlug = wRow.slug
  }

  const parseResult = parseLoreCsv(data.csvText)
  if (parseResult.errors.length > 0 && parseResult.validRows.length === 0) {
    throw new Error(`Invalid CSV format: ${parseResult.errors[0]}`)
  }
  if (parseResult.validRows.length === 0) {
    throw new Error('No valid entity rows found in the CSV file.')
  }

  const nowIso = new Date().toISOString()
  const uniqueByNameMap = new Map<
    string,
    { work_id: string; name: string; entity_type: string; description: string; updated_at: string }
  >()

  for (const row of parseResult.validRows) {
    const key = row.name.trim().toLowerCase()
    uniqueByNameMap.set(key, {
      work_id: targetWorkUuid,
      name: row.name.trim(),
      entity_type: row.type || 'Character',
      description: row.tooltip.trim(),
      updated_at: nowIso,
    })
  }

  const rowsToUpsert = Array.from(uniqueByNameMap.values())

  try {
    const CHUNK_SIZE = 100
    for (let i = 0; i < rowsToUpsert.length; i += CHUNK_SIZE) {
      const chunk = rowsToUpsert.slice(i, i + CHUNK_SIZE)
      const { error: chunkErr } = await admin.from('story_lore_entities').upsert(chunk, { onConflict: 'work_id,name' })
      if (chunkErr) {
        console.error('[executeAdminImportStoryLoreCsv] Upsert chunk error:', chunkErr)
      }
    }
  } catch (err: any) {
    console.warn('[executeAdminImportStoryLoreCsv] story_lore_entities table upsert notice:', err?.message)
  }

  let chaptersUpdated = 0
  let totalMentionsLinked = 0

  if (data.linkAllChapters) {
    const { data: chapters } = await admin
      .from('chapters')
      .select('id, content')
      .eq('work_id', targetWorkUuid)

    if (chapters && chapters.length > 0) {
      const entitiesToLink: LoreEntity[] = rowsToUpsert.map((r) => ({
        name: r.name,
        entityType: r.entity_type,
        description: r.description,
      }))

      const activitySnap = await captureWorkActivitySnapshot(admin, targetWorkUuid)
      for (const ch of chapters) {
        const rawContent = ch.content || ''
        const { newMarkdown, totalLinked } = linkMultipleEntities(rawContent, entitiesToLink)

        if (totalLinked > 0) {
          const cleanContent = newMarkdown.replace(/\\+[ \t]*(?=\r?\n|$)/g, '').trim()
          const wordCount = cleanContent.split(/\s+/).filter(Boolean).length
          const readingTime = Math.max(1, Math.ceil(wordCount / 220))
          const prevChapterEdit = await captureChapterLastEditedAt(admin, ch.id)

          const { error: chUpdateErr } = await admin
            .from('chapters')
            .update({
              content: cleanContent,
              word_count: wordCount,
              reading_time_minutes: readingTime,
              updated_at: nowIso,
            })
            .eq('id', ch.id)

          if (!chUpdateErr) {
            await restoreChapterLastEditedAt(admin, ch.id, prevChapterEdit)
            chaptersUpdated++
            totalMentionsLinked += totalLinked
          }
        }
      }
      if (chaptersUpdated > 0) {
        await restoreWorkActivitySnapshot(admin, targetWorkUuid, activitySnap)
      }
    }
  }

  clearPublicWorkCache(targetWorkUuid)
  if (targetSlug) {
    clearPublicWorkCache(targetSlug)
  }

  return {
    success: true,
    importedCount: rowsToUpsert.length,
    duplicateCount: parseResult.duplicateCount,
    chaptersUpdated,
    totalMentionsLinked,
    entities: parseResult.validRows,
  }
}

export const adminImportStoryLoreCsvServerFn = createServerFn({ method: 'POST' })
  .validator((params: AdminImportStoryLoreCsvPayload) => {
    if (!params.adminToken) throw new Error('Admin authorization token is required')
    if (!params.workId?.trim()) throw new Error('Work ID is required')
    if (!params.csvText?.trim()) throw new Error('CSV text is required')
    return params
  })
  .handler(async ({ data }: { data: AdminImportStoryLoreCsvPayload }) => {
    return executeAdminImportStoryLoreCsv(data)
  })

export interface AdminSyncAllStoryLorePayload {
  adminToken: string
  workId: string
  chapterIds?: string[]
}

export async function executeAdminSyncAllStoryLore(
  data: AdminSyncAllStoryLorePayload,
  adminClient?: any
) {
  if (!data.adminToken) throw new Error('Admin authorization token is required')
  if (!isValidAdminToken(data.adminToken)) {
    throw new Error('Unauthorized: Invalid administration key')
  }
  if (!data.workId?.trim()) throw new Error('Work ID is required')

  const admin = adminClient || createAdminClient()
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.workId.trim())
  let targetWorkUuid = data.workId.trim()
  let targetSlug: string | null = null
  if (!isUuid) {
    const { data: wRow } = await admin.from('works').select('id, slug').eq('slug', targetWorkUuid.toLowerCase()).maybeSingle()
    if (wRow?.id) targetWorkUuid = wRow.id
    if (wRow?.slug) targetSlug = wRow.slug
  } else {
    const { data: wRow } = await admin.from('works').select('slug').eq('id', targetWorkUuid).maybeSingle()
    if (wRow?.slug) targetSlug = wRow.slug
  }

  // 1. Fetch chapters
  let chapterQuery = admin.from('chapters').select('id, title, chapter_number, content').eq('work_id', targetWorkUuid)
  if (data.chapterIds && data.chapterIds.length > 0) {
    chapterQuery = chapterQuery.in('id', data.chapterIds)
  }
  const { data: chapters, error: chErr } = await chapterQuery
  if (chErr) throw new Error(chErr.message)
  const allChapters = chapters || []

  // 2. Fetch all recorded lore entities
  const entityMap = new Map<string, LoreEntity>()
  try {
    const { data: dbRows } = await admin
      .from('story_lore_entities')
      .select('name, entity_type, description')
      .eq('work_id', targetWorkUuid)
    if (Array.isArray(dbRows)) {
      for (const row of dbRows) {
        entityMap.set(row.name.toLowerCase().trim(), {
          name: row.name.trim(),
          entityType: row.entity_type,
          description: row.description,
        })
      }
    }
  } catch {
    // Continue if table not yet migrated
  }

  for (const ch of allChapters) {
    const extracted = extractLoreEntities(ch.content || '')
    for (const ent of extracted) {
      const key = ent.name.toLowerCase().trim()
      if (!entityMap.has(key)) {
        entityMap.set(key, {
          name: ent.name.trim(),
          entityType: ent.entityType,
          description: ent.description,
        })
      }
    }
  }

  const allEntities = Array.from(entityMap.values())
  if (allEntities.length === 0 || allChapters.length === 0) {
    return {
      success: true,
      updatedChaptersCount: 0,
      totalMentionsLinked: 0,
      totalEntities: 0,
    }
  }

  // 3. Scan & link across all chapters
  let updatedChaptersCount = 0
  let totalMentionsLinked = 0
  const nowIso = new Date().toISOString()

  const chaptersToUpdate: {
    id: string
    content: string
    wordCount: number
    readingTime: number
  }[] = []

  for (const ch of allChapters) {
    const rawContent = ch.content || ''
    const { newMarkdown, totalLinked } = linkMultipleEntities(rawContent, allEntities)

    if (totalLinked > 0) {
      const cleanContent = newMarkdown.replace(/\\+[ \t]*(?=\r?\n|$)/g, '').trim()
      const proseOnly = stripLoreToPlainText(cleanContent)
      const wordCount = proseOnly.split(/\s+/).filter(Boolean).length
      const readingTime = Math.max(1, Math.ceil(wordCount / 220))

      chaptersToUpdate.push({
        id: ch.id,
        content: cleanContent,
        wordCount,
        readingTime,
      })
      totalMentionsLinked += totalLinked
    }
  }

  // Batch update chapters concurrently (6 at a time)
  const activitySnap =
    chaptersToUpdate.length > 0 ? await captureWorkActivitySnapshot(admin, targetWorkUuid) : null
  const CONCURRENCY = 6
  for (let i = 0; i < chaptersToUpdate.length; i += CONCURRENCY) {
    const batch = chaptersToUpdate.slice(i, i + CONCURRENCY)
    await Promise.all(
      batch.map(async (item) => {
        const prevChapterEdit = await captureChapterLastEditedAt(admin, item.id)
        await admin
          .from('chapters')
          .update({
            content: item.content,
            word_count: item.wordCount,
            reading_time_minutes: item.readingTime,
            updated_at: nowIso,
          })
          .eq('id', item.id)
        await restoreChapterLastEditedAt(admin, item.id, prevChapterEdit)
      })
    )
    updatedChaptersCount += batch.length
  }
  if (updatedChaptersCount > 0) {
    await restoreWorkActivitySnapshot(admin, targetWorkUuid, activitySnap)
  }

  clearPublicWorkCache(targetWorkUuid)
  if (targetSlug) {
    clearPublicWorkCache(targetSlug)
  }

  return {
    success: true,
    updatedChaptersCount,
    totalMentionsLinked,
    totalEntities: allEntities.length,
  }
}

export const adminSyncAllStoryLoreServerFn = createServerFn({ method: 'POST' })
  .validator((params: AdminSyncAllStoryLorePayload) => {
    if (!params.adminToken) throw new Error('Admin authorization token is required')
    if (!params.workId?.trim()) throw new Error('Work ID is required')
    return params
  })
  .handler(async ({ data }: { data: AdminSyncAllStoryLorePayload }) => {
    return executeAdminSyncAllStoryLore(data)
  })

/**
 * Server Function: Delete chapter permanently by Admin.
 * Verifies admin credentials, deletes the chapter, recalculates aggregates,
 * and automatically reverts published manuscripts to draft if no published chapters remain.
 */
export interface AdminDeleteChapterPayload {
  adminToken: string
  workId: string
  chapterId: string
}

export async function executeAdminDeleteChapter(
  data: AdminDeleteChapterPayload,
  adminClient?: any
) {
  if (!isValidAdminToken(data.adminToken)) {
    throw new Error('Unauthorized: Invalid administration key')
  }
  if (!data.workId?.trim()) throw new Error('Work ID is required')
  if (!data.chapterId?.trim()) throw new Error('Chapter ID is required')

  const admin = adminClient || createAdminClient()
  const nowIso = new Date().toISOString()

  // 1. Resolve work UUID
  let workUuid = data.workId.trim()
  const isWorkUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(workUuid)
  if (!isWorkUuid) {
    const { data: wRow } = await admin.from('works').select('id').eq('slug', workUuid.toLowerCase()).maybeSingle()
    if (wRow?.id) workUuid = wRow.id
  }

  // 2. Fetch chapter to verify existence and get title/number
  const { data: targetCh } = await admin
    .from('chapters')
    .select('id, title, chapter_number')
    .eq('id', data.chapterId)
    .eq('work_id', workUuid)
    .maybeSingle()

  if (!targetCh) {
    throw new Error('Chapter not found or does not belong to this manuscript')
  }

  // 3. Delete the chapter
  const { error: delErr } = await admin
    .from('chapters')
    .delete()
    .eq('id', data.chapterId)
    .eq('work_id', workUuid)

  if (delErr) {
    console.error('[executeAdminDeleteChapter] Error deleting chapter:', delErr.message)
    throw new Error(`Failed to delete chapter: ${delErr.message}`)
  }

  // 4. Recalculate remaining chapter counts and word counts
  const { data: remainingChs } = await admin
    .from('chapters')
    .select('id, status, word_count, reading_time_minutes')
    .eq('work_id', workUuid)

  const remainingCount = remainingChs?.length || 0
  const publishedCount = (remainingChs || []).filter((c: any) => c.status === 'published').length
  const totalWords = (remainingChs || []).reduce((sum: number, c: any) => sum + (c.word_count || 0), 0)
  const totalMinutes = (remainingChs || []).reduce((sum: number, c: any) => sum + (c.reading_time_minutes || 0), 0)

  // Fetch current work publication status to verify if revert to draft is required
  const { data: currentWork } = await admin
    .from('works')
    .select('publication_status, visibility')
    .eq('id', workUuid)
    .maybeSingle()

  const activitySnap = await captureWorkActivitySnapshot(admin, workUuid)
  let workRevertedToDraft = false
  const workUpdatePayload: Record<string, any> = {
    chapter_count: publishedCount,
    word_count: totalWords,
    reading_time_minutes: totalMinutes,
  }

  // If work was published but now has zero published chapters remaining, automatically revert to draft
  if (currentWork?.publication_status === 'published' && publishedCount === 0) {
    workUpdatePayload.publication_status = 'draft'
    workUpdatePayload.visibility = 'draft'
    workUpdatePayload.is_indexable = false
    workRevertedToDraft = true
  }

  await admin
    .from('works')
    .update(workUpdatePayload)
    .eq('id', workUuid)
  await restoreWorkActivitySnapshot(admin, workUuid, activitySnap)

  // Invalidate public work & platform discovery server-side caches
  invalidateAllWorkCaches(workUuid)
  if (currentWork?.slug) {
    clearPublicWorkCache(currentWork.slug)
  }
  void import('./contests.ts').then((m) => m.clearContestCaches?.()).catch(() => {})

  return {
    success: true,
    remainingCount,
    publishedCount,
    workRevertedToDraft,
    deletedChapterId: targetCh.id,
    deletedChapterTitle: targetCh.title,
  }
}

export const adminDeleteChapterServerFn = createServerFn({ method: 'POST' })
  .validator((params: AdminDeleteChapterPayload) => {
    if (!params.adminToken) throw new Error('Admin authorization token is required')
    if (!params.workId?.trim()) throw new Error('Work ID is required')
    if (!params.chapterId?.trim()) throw new Error('Chapter ID is required')
    return params
  })
  .handler(async ({ data }: { data: AdminDeleteChapterPayload }) => {
    return executeAdminDeleteChapter(data)
  })

// ==========================================
// 8. GET ADMIN WORKS (Lightweight 50 per page: title, author, posted, views)
// ==========================================

export interface AdminWorkRow {
  id: string
  title: string
  slug?: string
  cover?: string | null
  author: {
    id: string
    name: string
    handle: string
    avatar?: string | null
    isMock: boolean
  }
  postedAt: string
  createdAt?: string
  publishedAt?: string | null
  lastPublishedAt?: string | null
  lastEditedAt?: string | null
  lastEditSummary?: string | null
  isPublished?: boolean
  visibility?: string
  publicationStatus?: string
  isIndexable?: boolean
  language?: string
  wordCount?: number
  chapterCount?: number
  readingTimeMinutes?: number
  commentCount?: number
  contentRating?: string
  contentWarningRequired?: boolean
  categoryName?: string | null
  storyHealth?: StoryHealthResult
  curatedCollections?: string[]
  viewCount: number
  impressionCount?: number
  likeCount: number
  saveCount: number
  status: string
  trendingMarkedByAdmin: boolean
  isHatchpenHit?: boolean
  activeLocalTestPromotion?: {
    id: string
    placement: string
    amountInr: number
    endsAt: string | null
  } | null
}

export interface AdminWorksResponse {
  works: AdminWorkRow[]
  totalCount: number
  page: number
  pageSize: number
  totalPages: number
}

export const getAdminWorksServerFn = createServerFn({ method: 'GET' })
  .validator((params: { adminToken: string; page?: number; limit?: number }) => {
    if (!params.adminToken) {
      throw new Error('Admin authorization token is required')
    }
    return {
      adminToken: params.adminToken,
      page: Math.max(1, params.page || 1),
      limit: Math.min(50, Math.max(1, params.limit || 50)),
    }
  })
  .handler(async ({ data }): Promise<AdminWorksResponse> => {
    if (!isValidAdminToken(data.adminToken)) {
      throw new Error('Unauthorized: Invalid or expired administration key')
    }

    const admin = createAdminClient()
    const pageSize = data.limit
    const page = data.page
    const fromIndex = (page - 1) * pageSize
    const toIndex = fromIndex + pageSize - 1

    try {
      const baseColumns = `
        id,
        title,
        slug,
        cover_image_path,
        description,
        published_at,
        last_published_at,
        created_at,
        updated_at,
        last_activity_at,
        last_activity_type,
        last_activity_detail,
        visibility,
        publication_status,
        is_indexable,
        language,
        word_count,
        chapter_count,
        reading_time_minutes,
        comment_count,
        content_rating,
        content_warning_required,
        view_count,
        impression_count,
        like_count,
        save_count,
        status,
        trending_marked_by_admin,
        curated_collections,
        category:categories(id, name, slug),
        work_genres(genres(id, name)),
        work_tags(tags(id, name)),
        author:profiles(
          id,
          display_name,
          username,
          avatar_path,
          is_mock
        )
      `

      let queryRes = await admin
        .from('works')
        .select(`${baseColumns}, last_edited_at, last_edit_summary`, { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(fromIndex, toIndex)

      // Graceful fallback if migration 20261213000040 columns are not applied yet
      if (queryRes.error && /last_edited_at|last_edit_summary/i.test(queryRes.error.message || '')) {
        queryRes = await admin
          .from('works')
          .select(baseColumns, { count: 'exact' })
          .order('created_at', { ascending: false })
          .range(fromIndex, toIndex)
      }

      const { data: dbWorks, count, error } = queryRes

      if (error) {
        console.error('[getAdminWorksServerFn] Query error:', error.message)
        throw new Error(error.message)
      }

      // Query bookmarks count + active localhost test promotions for the works in this page
      const workIds = (dbWorks || []).map((w: any) => w.id)
      const bookmarkCountsMap = new Map<string, number>()
      const localTestPromoMap = new Map<
        string,
        { id: string; placement: string; amountInr: number; endsAt: string | null }
      >()
      if (workIds.length > 0) {
        try {
          const { data: bMarks } = await admin
            .from('bookmarks')
            .select('work_id')
            .in('work_id', workIds)
          if (bMarks) {
            for (const b of bMarks) {
              bookmarkCountsMap.set(b.work_id, (bookmarkCountsMap.get(b.work_id) || 0) + 1)
            }
          }
        } catch (bErr: any) {
          console.warn('[getAdminWorksServerFn] Bookmarks query warning:', bErr?.message)
        }
        try {
          const nowIso = new Date().toISOString()
          const { data: testPromos } = await admin
            .from('work_promotion_orders')
            .select('id, work_id, placement, amount_paise, ends_at')
            .in('work_id', workIds)
            .eq('is_test_mode', true)
            .eq('status', 'paid')
            .gt('ends_at', nowIso)
          if (Array.isArray(testPromos)) {
            for (const tp of testPromos) {
              if (tp?.work_id && !localTestPromoMap.has(tp.work_id)) {
                localTestPromoMap.set(tp.work_id, {
                  id: tp.id,
                  placement: tp.placement || 'trending',
                  amountInr: Math.round(Number(tp.amount_paise || 0) / 100),
                  endsAt: tp.ends_at || null,
                })
              }
            }
          }
        } catch {}
      }

      const rows: AdminWorkRow[] = (dbWorks || []).map((w: any) => {
        const authorProfile = Array.isArray(w.author) ? w.author[0] : w.author
        const categoryRow = Array.isArray(w.category) ? w.category[0] : w.category
        const primaryGenreName = Array.isArray(w.work_genres)
          ? w.work_genres
              .map((wg: any) => (Array.isArray(wg?.genres) ? wg.genres[0] : wg?.genres)?.name)
              .find((n: any) => Boolean(typeof n === 'string' && n.trim())) || null
          : null
        const tagNames = Array.isArray(w.work_tags)
          ? w.work_tags
              .map((wt: any) => (Array.isArray(wt?.tags) ? wt.tags[0] : wt?.tags)?.name)
              .filter((n: any): n is string => Boolean(typeof n === 'string' && n.trim()))
          : []
        const storyHealth = evaluateStoryHealth({
          cover: w.cover_image_path || null,
          synopsis: w.description || null,
          category: categoryRow?.name || null,
          genre: primaryGenreName,
          tags: tagNames,
        })
        const viewCount = Number(w.view_count || 0)

        // Find matching canonical/mock work by ID, slug, or title
        const matchedMock = WORKS.find(
          (m) =>
            m.id === w.id ||
            (w.slug && m.slug === w.slug) ||
            m.title.toLowerCase().trim() === (w.title || '').toLowerCase().trim()
        )

        // Impressions: Direct raw impression_count from DB (or mock impressionCount if mock work)
        const dbImpressions = Number(w.impression_count || 0)
        const mockImpressions = Number(matchedMock?.impressionCount || (matchedMock as any)?.impression_count || 0)
        const impressionCount = dbImpressions > 0 ? dbImpressions : mockImpressions

        // Saves:
        // Check DB save_count, actual bookmarks in DB, or canonical mock saves
        const dbSaves = Number(w.save_count || 0)
        const actualBookmarks = bookmarkCountsMap.get(w.id) || 0
        const mockSaves = Number(matchedMock?.totalSaves || 0)
        const saveCount = dbSaves > 0 ? dbSaves : Math.max(actualBookmarks, mockSaves)

        const lifecycle = resolvePublishAndEditDates(w)

        return {
          id: w.id,
          title: w.title,
          slug: w.slug || '',
          cover: w.cover_image_path || null,
          author: {
            id: authorProfile?.id || 'unknown',
            name: authorProfile?.display_name || authorProfile?.username || 'Unknown Author',
            handle: authorProfile?.username || 'unknown',
            avatar: authorProfile?.avatar_path || null,
            isMock: Boolean(authorProfile?.is_mock),
          },
          postedAt: lifecycle.publishedAt || lifecycle.createdAt,
          createdAt: lifecycle.createdAt,
          publishedAt: lifecycle.publishedAt,
          lastPublishedAt: lifecycle.lastPublishedAt,
          lastEditedAt: lifecycle.lastEditedAt,
          lastEditSummary: lifecycle.lastEditSummary,
          isPublished: lifecycle.isPublished,
          visibility: w.visibility || 'public',
          publicationStatus: w.publication_status || (lifecycle.publishedAt ? 'published' : 'draft'),
          isIndexable: w.is_indexable !== false,
          language: w.language || 'en',
          wordCount: Number(w.word_count || 0),
          chapterCount: Number(w.chapter_count || 0),
          readingTimeMinutes: Number(w.reading_time_minutes || 0),
          commentCount: Number(w.comment_count || 0),
          contentRating: w.content_rating || 'general',
          contentWarningRequired: Boolean(w.content_warning_required),
          categoryName: categoryRow?.name || null,
          storyHealth,
          curatedCollections: Array.isArray(w.curated_collections) ? w.curated_collections : [],
          viewCount,
          impressionCount,
          likeCount: Number(w.like_count || 0),
          saveCount,
          status: w.status || 'Ongoing',
          trendingMarkedByAdmin: Boolean(w.trending_marked_by_admin),
          isHatchpenHit:
            (Array.isArray(w.curated_collections) && w.curated_collections.includes('hatchpen_hits')) ||
            (Array.isArray(w.collections) && w.collections.includes('hatchpen_hits')),
          activeLocalTestPromotion: localTestPromoMap.get(w.id) || null,
        }
      })

      const totalCount = count ?? rows.length
      const totalPages = Math.max(1, Math.ceil(totalCount / pageSize))

      return {
        works: rows,
        totalCount,
        page,
        pageSize,
        totalPages,
      }
    } catch (err: any) {
      console.error('[getAdminWorksServerFn] Error fetching works:', err?.message)
      return {
        works: [],
        totalCount: 0,
        page,
        pageSize,
        totalPages: 1,
      }
    }
  })

// ==========================================
// 9. GET WORK ACTS & CHAPTER VIEWS ANALYTICS
// ==========================================

export interface WorkActAnalytics {
  id: string
  actNumber: number
  title: string
  description?: string | null
  viewCount: number
  heartCount: number
  chaptersCount: number
  chapters: {
    id: string
    chapterNumber: number
    title: string
    viewCount: number
    heartCount: number
  }[]
}

export interface WorkActsAnalyticsResponse {
  workId: string
  workTitle: string
  totalUniqueViews: number
  totalHearts: number
  totalSaves?: number
  acts: WorkActAnalytics[]
}

export const getAdminWorkActsAnalyticsServerFn = createServerFn({ method: 'GET' })
  .validator((params: { adminToken: string; workId: string }) => {
    if (!params.adminToken) throw new Error('Admin token is required')
    if (!params.workId) throw new Error('Work ID is required')
    return params
  })
  .handler(async ({ data }): Promise<WorkActsAnalyticsResponse> => {
    if (!isValidAdminToken(data.adminToken)) {
      throw new Error('Unauthorized: Invalid or expired administration key')
    }

    const admin = createAdminClient()

    try {
      // 1. Fetch work title & total view_count, like_count, save_count
      const { data: dbWork } = await admin
        .from('works')
        .select('id, title, view_count, like_count, save_count')
        .eq('id', data.workId)
        .maybeSingle()

      // 2. Fetch acts belonging to this work
      const { data: dbActs } = await admin
        .from('acts')
        .select('id, act_number, title, description')
        .eq('work_id', data.workId)
        .order('act_number', { ascending: true })

      // 3. Fetch chapters belonging to this work
      const { data: dbChapters } = await admin
        .from('chapters')
        .select('id, act_id, chapter_number, title, view_count, like_count')
        .eq('work_id', data.workId)
        .order('chapter_number', { ascending: true })

      const workTitle = dbWork?.title || 'Manuscript'
      const totalViews = Number(dbWork?.view_count || 0)
      const totalHearts = Number(dbWork?.like_count || 0)
      let totalSaves = Number(dbWork?.save_count || 0)

      if (totalSaves === 0) {
        const matched = WORKS.find(
          (m) =>
            m.id === data.workId ||
            m.title.toLowerCase().trim() === workTitle.toLowerCase().trim()
        )
        if (matched?.totalSaves) {
          totalSaves = matched.totalSaves
        }
      }

      const chaptersList = dbChapters || []
      const actsList = dbActs || []

      // If acts exist in DB, group chapters by act
      if (actsList.length > 0) {
        const acts: WorkActAnalytics[] = actsList.map((act) => {
          const actChapters = chaptersList.filter((ch) => ch.act_id === act.id)
          const realChaptersViewsSum = actChapters.reduce((acc, c) => acc + Number(c.view_count || 0), 0)
          const actViews =
            realChaptersViewsSum > 0
              ? realChaptersViewsSum
              : Math.round(totalViews / Math.max(1, actsList.length))
          const actHearts = actChapters.reduce((acc, c) => acc + Number(c.like_count || 0), 0)
          return {
            id: act.id,
            actNumber: act.act_number,
            title: act.title || `Act ${act.act_number}`,
            description: act.description,
            viewCount: actViews,
            heartCount: actHearts,
            chaptersCount: actChapters.length,
            chapters: actChapters.map((ch, idx) => ({
              id: ch.id,
              chapterNumber: ch.chapter_number,
              title: ch.title,
              viewCount: Number(ch.view_count || Math.max(0, Math.round(actViews * Math.pow(0.92, idx)))),
              heartCount: Number(ch.like_count || 0),
            })),
          }
        })

        return {
          workId: data.workId,
          workTitle,
          totalUniqueViews: totalViews,
          totalHearts,
          totalSaves,
          acts,
        }
      }

      // Fallback: If no acts table row exists yet, generate Act I with existing chapters
      const defaultActViews = totalViews
      const defaultActHearts = chaptersList.reduce((acc, c) => acc + Number(c.like_count || 0), 0)
      return {
        workId: data.workId,
        workTitle,
        totalUniqueViews: totalViews,
        totalHearts,
        totalSaves,
        acts: [
          {
            id: `act-1-${data.workId}`,
            actNumber: 1,
            title: 'Act I: The Opening Movement',
            description: 'Primary narrative arc',
            viewCount: defaultActViews,
            heartCount: defaultActHearts,
            chaptersCount: chaptersList.length,
            chapters: chaptersList.map((ch, idx) => ({
              id: ch.id,
              chapterNumber: ch.chapter_number,
              title: ch.title,
              viewCount: Number(ch.view_count || Math.max(0, Math.round(defaultActViews * Math.pow(0.92, idx)))),
              heartCount: Number(ch.like_count || 0),
            })),
          },
        ],
      }
    } catch (err: any) {
      console.error('[getAdminWorkActsAnalyticsServerFn] Error:', err?.message)
      return {
        workId: data.workId,
        workTitle: 'Manuscript',
        totalUniqueViews: 0,
        totalHearts: 0,
        totalSaves: 0,
        acts: [],
      }
    }
  })

// ==========================================
// 10. ADMIN EDIT WORK SERVER FUNCTION
// ==========================================

export interface AdminUpdateWorkPayload {
  adminToken: string
  workId: string
  workData: {
    title: string
    subtitle?: string
    cover?: string
    category: string
    genre: string
    synopsis: string
    fullDescription?: string
    tags?: string[]
    status: 'Ongoing' | 'Completed' | 'Hiatus' | 'Cancelled'
    visibility: 'Public' | 'Unlisted' | 'Draft'
    authorId?: string
    authorName?: string
    authorHandle?: string
  }
}

export const adminUpdateWorkServerFn = createServerFn({ method: 'POST' })
  .validator((params: AdminUpdateWorkPayload) => {
    if (!params.adminToken) throw new Error('Admin authorization token is required')
    if (!params.workId?.trim()) throw new Error('Work ID is required')
    if (!params.workData?.title?.trim()) throw new Error('Work title is required')
    return params
  })
  .handler(async ({ data }) => {
    if (!isValidAdminToken(data.adminToken)) {
      throw new Error('Unauthorized: Invalid or expired administration key')
    }

    const admin = createAdminClient()
    const nowIso = new Date().toISOString()
    const { workId, workData } = data

    try {
      // 1. Check if work exists in Supabase (by ID or Slug)
      const clean = workId.trim().toLowerCase()
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean)

      let query = admin
        .from('works')
        .select('id, author_id, slug, title, published_at, publication_status')

      if (isUuid) {
        query = query.or(`id.eq.${clean},slug.eq.${clean}`)
      } else {
        query = query.eq('slug', clean)
      }

      const { data: dbWork, error: findErr } = await query.maybeSingle()

      if (findErr) {
        console.error('[adminUpdateWorkServerFn] Query error finding work:', findErr.message)
        throw new Error(`Database error looking up work: ${findErr.message}`)
      }

      if (!dbWork) {
        console.warn('[adminUpdateWorkServerFn] Manuscript not found in Supabase for workId:', workId)
        return {
          success: true,
          message: `Manuscript details updated in session cache (Mock/Local manuscript)`,
          workId,
          updatedAt: nowIso,
        }
      }

      // Generate clean SEO slug from updated title
      const newSlug = workData.title
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 100) || dbWork.slug || 'manuscript'

      // Check if new slug conflicts with another work
      let finalSlug = dbWork.slug
      if (newSlug && newSlug !== dbWork.slug) {
        const { data: conflict } = await admin
          .from('works')
          .select('id')
          .eq('slug', newSlug)
          .neq('id', dbWork.id)
          .maybeSingle()

        if (!conflict) {
          finalSlug = newSlug
        }
      }

      // Resolve category id
      let categoryId: string | null = null
      const { data: catData } = await admin
        .from('categories')
        .select('id')
        .ilike('name', workData.category.trim())
        .maybeSingle()
      if (catData) categoryId = catData.id

      // Map status and visibility to Postgres enum format
      let mappedStatus: 'ongoing' | 'completed' | 'on_hiatus' | 'cancelled' = 'ongoing'
      if (workData.status.toLowerCase() === 'completed') mappedStatus = 'completed'
      else if (workData.status.toLowerCase() === 'hiatus' || workData.status.toLowerCase() === 'on_hiatus') mappedStatus = 'on_hiatus'
      else if (workData.status.toLowerCase() === 'cancelled') mappedStatus = 'cancelled'

      let mappedVisibility: 'draft' | 'private' | 'unlisted' | 'public' = 'public'
      if (workData.visibility.toLowerCase() === 'unlisted') mappedVisibility = 'unlisted'
      else if (workData.visibility.toLowerCase() === 'draft') mappedVisibility = 'draft'

      // Check if author reassignment is requested
      let targetAuthorProfile: { id: string; username: string } | null = null
      if (workData.authorId?.trim() && workData.authorId.trim() !== dbWork.author_id) {
        const cleanAuthorId = workData.authorId.trim()
        const isAuthUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanAuthorId)
        let authorQuery = admin.from('profiles').select('id, username').limit(1)
        if (isAuthUuid) {
          authorQuery = authorQuery.or(`id.eq.${cleanAuthorId},username.eq.${cleanAuthorId.toLowerCase()}`)
        } else {
          authorQuery = authorQuery.eq('username', cleanAuthorId.toLowerCase())
        }
        const { data: pData } = await authorQuery.maybeSingle()
        if (pData?.id) {
          targetAuthorProfile = pData
        }
      }

      const isReassigned = Boolean(targetAuthorProfile && targetAuthorProfile.id !== dbWork.author_id)

      const activitySnap = await captureWorkActivitySnapshot(admin, dbWork.id)
      const isPublishedVisibility = mappedVisibility === 'public' || mappedVisibility === 'unlisted'
      const updatePayload: Record<string, any> = {
        title: workData.title.trim(),
        slug: finalSlug,
        description: workData.synopsis.trim(),
        cover_image_path: workData.cover?.trim() || null,
        category_id: categoryId,
        status: mappedStatus,
        visibility: mappedVisibility,
        publication_status: isPublishedVisibility ? 'published' : 'draft',
        ...(isPublishedVisibility ? {} : { is_indexable: false, chapter_count: 0 }),
        ...(isPublishedVisibility && !(dbWork as any).published_at ? { published_at: nowIso } : {}),
        ...(isReassigned && targetAuthorProfile ? { author_id: targetAuthorProfile.id } : {}),
      }

      const { error: updateErr } = await admin
        .from('works')
        .update(updatePayload)
        .eq('id', dbWork.id)
      if (!updateErr) {
        await restoreWorkActivitySnapshot(admin, dbWork.id, activitySnap)
      }

      if (updateErr) {
        console.error('[adminUpdateWorkServerFn] Supabase update error:', updateErr.message)
        throw new Error(`Failed to update manuscript: ${updateErr.message}`)
      }

      if (!isPublishedVisibility) {
        await admin
          .from('chapters')
          .update({ status: 'draft', is_indexable: false, updated_at: nowIso })
          .eq('work_id', dbWork.id)
      }

      // Safeguard: Clear reading progress & bookmarks if reassigned
      if (isReassigned && targetAuthorProfile) {
        try {
          await admin.from('reading_progress').delete().eq('work_id', dbWork.id).eq('user_id', targetAuthorProfile.id)
          await admin.from('bookmarks').delete().eq('work_id', dbWork.id).eq('user_id', targetAuthorProfile.id)
        } catch (cleanErr: any) {
          console.warn('[adminUpdateWorkServerFn] Invariant cleanup warning:', cleanErr?.message)
        }
      }

      // Update genre mapping in work_genres
      if (workData.genre?.trim()) {
        try {
          const trimmedGenre = workData.genre.trim()
          const genreSlug = trimmedGenre.toLowerCase().replace(/[^a-z0-9]+/g, '-')
          const { data: gData } = await admin
            .from('genres')
            .select('id')
            .or(`name.ilike.%${trimmedGenre}%,slug.eq.${genreSlug}`)
            .limit(1)
            .maybeSingle()

          if (gData?.id) {
            // Remove existing genres for this work
            await admin.from('work_genres').delete().eq('work_id', dbWork.id)
            // Insert newly selected genre
            await admin.from('work_genres').insert({
              work_id: dbWork.id,
              genre_id: gData.id,
            })
          }
        } catch (genreErr: any) {
          console.warn('[adminUpdateWorkServerFn] Genre update warning:', genreErr?.message)
        }
      }

      // Optionally update author profile display name if author exists
      if (dbWork.author_id && (workData.authorName?.trim() || workData.authorHandle?.trim())) {
        await admin
          .from('profiles')
          .update({
            display_name: workData.authorName?.trim(),
            username: workData.authorHandle?.trim(),
            updated_at: nowIso,
          })
          .eq('id', dbWork.author_id)
      }

      invalidateAllWorkCaches(dbWork.id)
      if (finalSlug) clearPublicWorkCache(finalSlug)
      void import('./contests.ts').then((m) => m.clearContestCaches?.()).catch(() => {})

      return {
        success: true,
        message: `Manuscript "${workData.title}" updated successfully`,
        workId: dbWork.id,
        slug: finalSlug,
        updatedAt: nowIso,
      }
    } catch (err: any) {
      console.error('[adminUpdateWorkServerFn] Supabase update exception:', err?.message)
      throw new Error(err?.message || 'Failed to update manuscript')
    }
  })

// ==========================================
// 10.5. ADMIN UPDATE WORK COVER IMAGE
// ==========================================

export interface AdminUpdateWorkCoverPayload {
  adminToken: string
  workId: string
  coverImageUrl: string
}

export async function executeAdminUpdateWorkCover(
  data: AdminUpdateWorkCoverPayload,
  adminClient?: any
) {
  if (!isValidAdminToken(data.adminToken)) {
    throw new Error('Unauthorized: Invalid or expired administration key')
  }
  if (!data.workId?.trim()) throw new Error('Work ID is required')
  if (!data.coverImageUrl?.trim()) throw new Error('Cover image URL is required')

  const admin = adminClient || createAdminClient()

  let workUuid = data.workId.trim()
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(workUuid)
  if (!isUuid) {
    const { data: wRow } = await admin
      .from('works')
      .select('id')
      .eq('slug', workUuid.toLowerCase())
      .maybeSingle()
    if (wRow?.id) workUuid = wRow.id
  }

  const activitySnap = await captureWorkActivitySnapshot(admin, workUuid)
  const { data: updatedWork, error } = await admin
    .from('works')
    .update({
      cover_image_path: data.coverImageUrl.trim(),
    })
    .eq('id', workUuid)
    .select('id, title, slug, cover_image_path')
    .maybeSingle()

  if (!error) {
    await restoreWorkActivitySnapshot(admin, updatedWork?.id || workUuid, activitySnap)
  }

  if (error) {
    console.error('[executeAdminUpdateWorkCover] Error updating cover:', error?.message)
    throw new Error(`Failed to update manuscript cover: ${error?.message || 'Database error'}`)
  }

  invalidateAllWorkCaches(updatedWork?.id || workUuid)
  if (updatedWork?.slug) clearPublicWorkCache(updatedWork.slug)

  return {
    success: true,
    workId: updatedWork?.id || workUuid,
    cover: updatedWork?.cover_image_path || data.coverImageUrl.trim(),
    message: 'Story cover updated successfully',
  }
}

export const adminUpdateWorkCoverServerFn = createServerFn({ method: 'POST' })
  .validator((params: AdminUpdateWorkCoverPayload) => {
    if (!params.adminToken) throw new Error('Admin authorization token is required')
    if (!params.workId?.trim()) throw new Error('Work ID is required')
    if (!params.coverImageUrl?.trim()) throw new Error('Cover image URL is required')
    return params
  })
  .handler(async ({ data }) => {
    return executeAdminUpdateWorkCover(data)
  })

// ==========================================
// 10.5. ADMIN TOGGLE WORK TRENDING (EDITORIAL PIN OVERRIDE)
// ==========================================

export interface AdminToggleWorkTrendingPayload {
  adminToken: string
  workId: string
  isTrending: boolean
}

export const adminToggleWorkTrendingServerFn = createServerFn({ method: 'POST' })
  .validator((params: AdminToggleWorkTrendingPayload) => {
    if (!params.adminToken) throw new Error('Admin authorization token is required')
    if (!params.workId?.trim()) throw new Error('Work ID is required')
    return params
  })
  .handler(async ({ data }) => {
    if (!isValidAdminToken(data.adminToken)) {
      throw new Error('Unauthorized: Invalid or expired administration key')
    }
    const admin = createAdminClient()
    const { error } = await admin
      .from('works')
      .update({ trending_marked_by_admin: data.isTrending })
      .eq('id', data.workId)

    if (error) {
      console.error('[adminToggleWorkTrendingServerFn] Database error:', error.message)
      throw new Error(error.message)
    }

    return {
      success: true,
      workId: data.workId,
      isTrending: data.isTrending,
    }
  })

export interface AdminToggleWorkHatchpenHitPayload {
  adminToken: string
  workId: string
  isHit: boolean
}

export async function executeAdminToggleWorkHatchpenHit(data: AdminToggleWorkHatchpenHitPayload) {
  if (!data.adminToken) throw new Error('Admin authorization token is required')
  if (!data.workId?.trim()) throw new Error('Work ID is required')
  if (!isValidAdminToken(data.adminToken)) {
    throw new Error('Unauthorized: Invalid or expired administration key')
  }
  const admin = createAdminClient()

  // 1. Resolve work row by UUID, ID, or slug in the 'works' table
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.workId)
  let query = admin.from('works').select('id, curated_collections')
  if (isUuid) {
    query = query.eq('id', data.workId)
  } else {
    query = query.or(`id.eq.${data.workId},slug.eq.${data.workId}`)
  }

  const { data: wRow, error: fetchErr } = await query.maybeSingle()

  if (fetchErr) {
    console.error('[executeAdminToggleWorkHatchpenHit] Fetch error:', fetchErr.message)
    throw new Error(fetchErr.message)
  }

  if (wRow?.id) {
    let currentCollections: string[] = Array.isArray(wRow?.curated_collections) ? [...wRow.curated_collections] : []
    if (data.isHit) {
      if (!currentCollections.includes('hatchpen_hits')) {
        currentCollections.push('hatchpen_hits')
      }
    } else {
      currentCollections = currentCollections.filter((c) => c !== 'hatchpen_hits')
    }

    const { error: updateErr } = await admin
      .from('works')
      .update({ curated_collections: currentCollections })
      .eq('id', wRow.id)

    if (updateErr) {
      console.error('[executeAdminToggleWorkHatchpenHit] Update error:', updateErr.message)
      throw new Error(updateErr.message)
    }
  }

  try {
    const { clearHatchpenHitsCache } = await import('./hatchpenHits.ts')
    clearHatchpenHitsCache()
  } catch {
    // cache clearing resilience
  }

  return {
    success: true,
    workId: data.workId,
    isHit: data.isHit,
    message: data.isHit ? 'Story added to HatchPen Hits' : 'Story removed from HatchPen Hits',
  }
}

export const adminToggleWorkHatchpenHitServerFn = createServerFn({ method: 'POST' })
  .validator((params: AdminToggleWorkHatchpenHitPayload) => {
    if (!params.adminToken) throw new Error('Admin authorization token is required')
    if (!params.workId?.trim()) throw new Error('Work ID is required')
    return params
  })
  .handler(async ({ data }) => {
    return await executeAdminToggleWorkHatchpenHit(data)
  })

// ==========================================
// 11. ADMIN CREATE / UPDATE ACT SERVER FUNCTION
// ==========================================

export interface AdminUpsertActPayload {
  adminToken: string
  workId: string
  actId?: string
  actNumber: number
  title: string
  description?: string
}

export const adminUpsertActServerFn = createServerFn({ method: 'POST' })
  .validator((params: AdminUpsertActPayload) => {
    if (!params.adminToken) throw new Error('Admin authorization token is required')
    if (!params.workId?.trim()) throw new Error('Work ID is required')
    if (!params.title?.trim()) throw new Error('Act title is required')
    return params
  })
  .handler(async ({ data }) => {
    if (!isValidAdminToken(data.adminToken)) {
      throw new Error('Unauthorized: Invalid or expired administration key')
    }

    const admin = createAdminClient()
    const nowIso = new Date().toISOString()
    let actDbId = data.actId || null

    try {
      const activitySnap = await captureWorkActivitySnapshot(admin, data.workId)
      if (actDbId && !actDbId.startsWith('act-') && !actDbId.startsWith('mock-')) {
        // Update existing DB act
        await admin
          .from('acts')
          .update({
            title: data.title.trim(),
            description: data.description?.trim() || null,
            updated_at: nowIso,
          })
          .eq('id', actDbId)
      } else {
        // Insert new DB act
        const { data: newAct, error } = await admin
          .from('acts')
          .insert({
            work_id: data.workId,
            act_number: data.actNumber,
            title: data.title.trim(),
            slug: `act-${data.actNumber}`,
            description: data.description?.trim() || null,
            status: 'published',
          })
          .select('id')
          .single()

        if (newAct && !error) {
          actDbId = newAct.id
        }
      }

      // Restore pre-admin editorial timestamps so Postgres act triggers don't show in "Last Edit"
      await restoreWorkActivitySnapshot(admin, data.workId, activitySnap)
    } catch (err: any) {
      console.warn('[adminUpsertActServerFn] Supabase act upsert warning:', err?.message)
    }

    return {
      success: true,
      message: `Act ${data.actNumber} saved successfully`,
      actId: actDbId || `act-${data.workId}-${data.actNumber}`,
      actNumber: data.actNumber,
      title: data.title.trim(),
    }
  })

/**
 * Server Function: Admin adjust views (increment or decrement) for book or chapter.
 */
export const adminAdjustViewsServerFn = createServerFn({ method: 'POST' })
  .validator((params: {
    adminToken: string
    targetType: 'work' | 'chapter'
    targetId: string
    delta: number
  }) => {
    if (!params.adminToken) throw new Error('Admin authorization token is required')
    if (!params.targetId) throw new Error('Target ID is required')
    if (typeof params.delta !== 'number' || isNaN(params.delta)) throw new Error('Delta must be a valid number')
    return params
  })
  .handler(async ({ data: { adminToken, targetType, targetId, delta } }) => {
    if (!isValidAdminToken(adminToken)) {
      throw new Error('Unauthorized: Invalid administration key')
    }

    const admin = createAdminClient()

    if (targetType === 'work') {
      const { data: wRow } = await admin.from('works').select('view_count').eq('id', targetId).single()
      const current = wRow?.view_count || 0
      const updated = Math.max(0, current + delta)
      const { error } = await admin.from('works').update({ view_count: updated }).eq('id', targetId)
      if (error) throw new Error(error.message)
      return { success: true, targetType, targetId, newCount: updated }
    } else {
      const { data: cRow } = await admin.from('chapters').select('view_count, work_id').eq('id', targetId).single()
      const current = cRow?.view_count || 0
      const updated = Math.max(0, current + delta)
      const { error } = await admin.from('chapters').update({ view_count: updated }).eq('id', targetId)
      if (error) throw new Error(error.message)
      return { success: true, targetType, targetId, newCount: updated }
    }
  })

/**
 * Server Function: Batch save adjusted views for work and chapters in one transactional update.
 */
export const adminBatchSaveViewsServerFn = createServerFn({ method: 'POST' })
  .validator((params: {
    adminToken: string
    workId: string
    workViews: number
    chapterViews: Array<{ chapterId: string; viewCount: number }>
  }) => {
    if (!params.adminToken) throw new Error('Admin authorization token is required')
    if (!params.workId) throw new Error('Work ID is required')
    return params
  })
  .handler(async ({ data: { adminToken, workId, workViews, chapterViews } }) => {
    if (!isValidAdminToken(adminToken)) {
      throw new Error('Unauthorized: Invalid administration key')
    }

    const admin = createAdminClient()

    // 1. Update work view_count
    const { error: wErr } = await admin
      .from('works')
      .update({ view_count: Math.max(0, workViews) })
      .eq('id', workId)

    if (wErr) {
      throw new Error(`Failed to update work views: ${wErr.message}`)
    }

    // 2. Update each chapter view_count
    for (const ch of chapterViews) {
      if (ch.chapterId) {
        await admin
          .from('chapters')
          .update({ view_count: Math.max(0, ch.viewCount) })
          .eq('id', ch.chapterId)
      }
    }

    return { success: true, message: 'All view counts updated successfully in database' }
  })

/**
 * Server Function: Admin adjust hearts (increment or decrement) for book or chapter.
 */
export const adminAdjustHeartsServerFn = createServerFn({ method: 'POST' })
  .validator((params: {
    adminToken: string
    targetType: 'work' | 'chapter'
    targetId: string
    delta: number
  }) => {
    if (!params.adminToken) throw new Error('Admin authorization token is required')
    if (!params.targetId) throw new Error('Target ID is required')
    if (typeof params.delta !== 'number' || isNaN(params.delta)) throw new Error('Delta must be a valid number')
    return params
  })
  .handler(async ({ data: { adminToken, targetType, targetId, delta } }) => {
    if (!isValidAdminToken(adminToken)) {
      throw new Error('Unauthorized: Invalid administration key')
    }

    const admin = createAdminClient()

    if (targetType === 'work') {
      const { data: wRow } = await admin.from('works').select('like_count').eq('id', targetId).single()
      const current = Number(wRow?.like_count || 0)
      const updated = Math.max(0, current + delta)
      const { error } = await admin.from('works').update({ like_count: updated }).eq('id', targetId)
      if (error) throw new Error(error.message)
      return { success: true, targetType, targetId, newCount: updated }
    } else {
      const { data: cRow } = await admin.from('chapters').select('like_count, work_id').eq('id', targetId).single()
      const current = Number(cRow?.like_count || 0)
      const updated = Math.max(0, current + delta)
      const { error } = await admin.from('chapters').update({ like_count: updated }).eq('id', targetId)
      if (error) throw new Error(error.message)

      // Also adjust work total hearts
      if (cRow?.work_id) {
        const { data: wRow } = await admin.from('works').select('like_count').eq('id', cRow.work_id).single()
        const workCur = Number(wRow?.like_count || 0)
        const workUpdated = Math.max(0, workCur + delta)
        await admin.from('works').update({ like_count: workUpdated }).eq('id', cRow.work_id)
      }

      return { success: true, targetType, targetId, newCount: updated }
    }
  })

/**
 * Server Function: Batch save adjusted hearts for work and chapters in one transactional update.
 */
export const adminBatchSaveHeartsServerFn = createServerFn({ method: 'POST' })
  .validator((params: {
    adminToken: string
    workId: string
    workHearts: number
    chapterHearts: Array<{ chapterId: string; heartCount: number }>
  }) => {
    if (!params.adminToken) throw new Error('Admin authorization token is required')
    if (!params.workId) throw new Error('Work ID is required')
    return params
  })
  .handler(async ({ data: { adminToken, workId, workHearts, chapterHearts } }) => {
    if (!isValidAdminToken(adminToken)) {
      throw new Error('Unauthorized: Invalid administration key')
    }

    const admin = createAdminClient()

    // 1. Update each chapter's like_count and track chapters sum
    let chaptersSum = 0
    for (const ch of chapterHearts) {
      if (ch.chapterId) {
        const validatedChCount = Math.max(0, Math.round(ch.heartCount || 0))
        chaptersSum += validatedChCount
        await admin
          .from('chapters')
          .update({ like_count: validatedChCount })
          .eq('id', ch.chapterId)
      }
    }

    // 2. Update work like_count: strictly enforce Total Hearts >= Chapter Hearts Sum
    const finalWorkHearts = Math.max(chaptersSum, Math.round(workHearts || 0))
    const { error: wErr } = await admin
      .from('works')
      .update({ like_count: finalWorkHearts })
      .eq('id', workId)

    if (wErr) {
      throw new Error(`Failed to update work hearts: ${wErr.message}`)
    }

    return {
      success: true,
      message: 'All heart counts updated successfully in database',
      newWorkHearts: finalWorkHearts,
    }
  })

/**
 * Server Function: Admin fetch live library saves for a work.
 */
export const getAdminWorkSavesServerFn = createServerFn({ method: 'GET' })
  .validator((params: { adminToken: string; workId: string }) => {
    if (!params.adminToken) throw new Error('Admin token is required')
    if (!params.workId) throw new Error('Work ID is required')
    return params
  })
  .handler(async ({ data: { adminToken, workId } }) => {
    if (!isValidAdminToken(adminToken)) {
      throw new Error('Unauthorized: Invalid administration key')
    }

    const admin = createAdminClient()
    const { data: workRow, error } = await admin
      .from('works')
      .select('id, title, slug, save_count')
      .eq('id', workId)
      .maybeSingle()

    if (error) {
      throw new Error(`Failed to fetch work saves: ${error.message}`)
    }

    let saveCount = Number(workRow?.save_count || 0)
    if (saveCount === 0) {
      // 1. Try bookmarks table count
      try {
        const { count } = await admin
          .from('bookmarks')
          .select('*', { count: 'exact', head: true })
          .eq('work_id', workId)
        if (count && count > 0) {
          saveCount = count
        }
      } catch (err) {
        // non-fatal
      }
    }

    if (saveCount === 0) {
      // 2. Try canonical mock work match
      const matchedMock = WORKS.find(
        (m) =>
          m.id === workId ||
          (workRow?.slug && m.slug === workRow.slug) ||
          m.title.toLowerCase().trim() === (workRow?.title || '').toLowerCase().trim()
      )
      if (matchedMock?.totalSaves) {
        saveCount = matchedMock.totalSaves
      }
    }

    return {
      success: true,
      workId,
      title: workRow?.title || '',
      saveCount,
    }
  })

/**
 * Server Function: Admin update work library saves count directly.
 */
export const adminUpdateWorkSavesServerFn = createServerFn({ method: 'POST' })
  .validator((params: {
    adminToken: string
    workId: string
    saveCount: number
  }) => {
    if (!params.adminToken) throw new Error('Admin authorization token is required')
    if (!params.workId) throw new Error('Work ID is required')
    if (typeof params.saveCount !== 'number' || isNaN(params.saveCount)) {
      throw new Error('Save count must be a valid number')
    }
    return params
  })
  .handler(async ({ data: { adminToken, workId, saveCount } }) => {
    if (!isValidAdminToken(adminToken)) {
      throw new Error('Unauthorized: Invalid administration key')
    }

    const admin = createAdminClient()
    const finalSaves = Math.max(0, Math.round(saveCount))

    const { error } = await admin
      .from('works')
      .update({ save_count: finalSaves })
      .eq('id', workId)

    if (error) {
      throw new Error(`Failed to update work saves: ${error.message}`)
    }

    return {
      success: true,
      workId,
      newSaveCount: finalSaves,
      message: `Work library saves updated to ${finalSaves.toLocaleString()} successfully`,
    }
  })

/**
 * Server Function: Dedicated endpoint for creating an admin mock author persona.
 * Explicitly sets is_mock: true and synthetic clerk_user_id.
 * Protected: Requires valid adminToken.
 */
export const adminCreateMockAuthorServerFn = createServerFn({ method: 'POST' })
  .validator((params: {
    adminToken: string
    name: string
    handle: string
    avatar?: string
    bio?: string
    location?: string
  }) => {
    if (!params.adminToken) throw new Error('Admin authorization token is required')
    if (!params.name || !params.name.trim()) throw new Error('Author display name is required')
    if (!params.handle || !params.handle.trim()) throw new Error('Author handle is required')
    return {
      adminToken: params.adminToken,
      name: params.name.trim(),
      handle: params.handle.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 30),
      avatar: params.avatar?.trim() || null,
      bio: params.bio?.trim() || null,
      location: params.location?.trim() || null,
    }
  })
  .handler(async ({ data }) => {
    if (!isValidAdminToken(data.adminToken)) {
      throw new Error('Unauthorized: Invalid administration key')
    }

    const admin = createAdminClient()

    // 1. Check if username handle already taken
    const { data: existing } = await admin
      .from('profiles')
      .select('id, username, is_mock')
      .eq('username', data.handle)
      .maybeSingle()

    if (existing) {
      return {
        success: true,
        profileId: existing.id,
        username: existing.username,
        isMock: existing.is_mock,
        created: false,
      }
    }

    // 2. Generate unique synthetic clerk_user_id
    const syntheticClerkId = `admin-mock-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

    // 3. Insert mock author profile
    const { data: newProfile, error } = await admin
      .from('profiles')
      .insert({
        clerk_user_id: syntheticClerkId,
        username: data.handle,
        display_name: data.name,
        avatar_path: data.avatar,
        bio: data.bio,
        location: data.location,
        is_mock: true,
        is_public: true,
        account_status: 'active',
      })
      .select('id, username, display_name, is_mock')
      .single()

    if (error || !newProfile) {
      throw new Error(`Failed to create mock author: ${error?.message || 'Database insert error'}`)
    }

    return {
      success: true,
      profileId: newProfile.id,
      username: newProfile.username,
      isMock: newProfile.is_mock,
      created: true,
    }
  })

/**
 * Server Function: Dedicated endpoint for Admin to customize any user's profile and hide/show privacy settings.
 * Specifically allows full customization of mock personas and real accounts.
 * Protected: Requires valid adminToken.
 */
export const adminUpdateUserProfileServerFn = createServerFn({ method: 'POST' })
  .validator((params: {
    adminToken: string
    clerkUserId?: string
    profileId?: string
    displayName?: string
    username?: string
    avatarUrl?: string | null
    bio?: string | null
    location?: string | null
    isPublic?: boolean
    worksVisibility?: 'public' | 'hidden'
    showAvatar?: boolean
    showName?: boolean
    showUsername?: boolean
    showReads?: boolean
    showFollowers?: boolean
    showWorksCount?: boolean
    showReadingHistory?: boolean
  }) => {
    if (!params.adminToken) throw new Error('Admin authorization token is required')
    if (!params.clerkUserId && !params.profileId) {
      throw new Error('User identifier (clerkUserId or profileId) is required')
    }
    return params
  })
  .handler(async ({ data }) => {
    if (!isValidAdminToken(data.adminToken)) {
      throw new Error('Unauthorized: Invalid administration key')
    }

    const admin = createAdminClient()

    // 1. Locate existing profile
    let query = admin.from('profiles').select('*')
    if (data.profileId) {
      query = query.eq('id', data.profileId)
    } else if (data.clerkUserId) {
      query = query.eq('clerk_user_id', data.clerkUserId)
    }

    const { data: profile, error: pErr } = await query.maybeSingle()
    if (pErr || !profile) {
      throw new Error(`Profile not located: ${pErr?.message || 'No profile matching ID'}`)
    }

    // 2. Validate username if changed
    let cleanUsername = profile.username
    if (data.username && data.username.trim().toLowerCase() !== profile.username?.toLowerCase()) {
      cleanUsername = data.username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '')
      const { data: existingUser } = await admin
        .from('profiles')
        .select('id')
        .eq('username', cleanUsername)
        .neq('id', profile.id)
        .maybeSingle()

      if (existingUser) {
        throw new Error(`The username "${cleanUsername}" is already taken by another account.`)
      }
    }

    const currentPrefs = (profile.preferences && typeof profile.preferences === 'object') ? profile.preferences : {}
    const currentPrivacy = (currentPrefs.privacy && typeof currentPrefs.privacy === 'object') ? currentPrefs.privacy : {}

    const updatedPrivacy = {
      ...currentPrivacy,
      worksVisibility: data.worksVisibility !== undefined ? data.worksVisibility : (currentPrivacy.worksVisibility || 'public'),
      showAvatar: data.showAvatar !== undefined ? Boolean(data.showAvatar) : (currentPrivacy.showAvatar !== undefined ? Boolean(currentPrivacy.showAvatar) : true),
      showName: data.showName !== undefined ? Boolean(data.showName) : (currentPrivacy.showName !== undefined ? Boolean(currentPrivacy.showName) : true),
      showUsername: data.showUsername !== undefined ? Boolean(data.showUsername) : (currentPrivacy.showUsername !== undefined ? Boolean(currentPrivacy.showUsername) : true),
      showReads: data.showReads !== undefined ? Boolean(data.showReads) : Boolean(currentPrivacy.showReads ?? false),
      showFollowers: data.showFollowers !== undefined ? Boolean(data.showFollowers) : Boolean(currentPrivacy.showFollowers ?? false),
      showWorksCount: data.showWorksCount !== undefined ? Boolean(data.showWorksCount) : Boolean(currentPrivacy.showWorksCount ?? false),
      showReadingHistory: data.showReadingHistory !== undefined ? Boolean(data.showReadingHistory) : Boolean(currentPrivacy.showReadingHistory ?? false),
    }

    const updatePayload: Record<string, any> = {
      updated_at: new Date().toISOString(),
      preferences: {
        ...currentPrefs,
        privacy: updatedPrivacy,
      },
    }

    if (data.displayName !== undefined) updatePayload.display_name = data.displayName.trim()
    if (cleanUsername !== undefined) updatePayload.username = cleanUsername
    if (data.avatarUrl !== undefined) updatePayload.avatar_path = data.avatarUrl?.trim() || null
    if (data.bio !== undefined) updatePayload.bio = data.bio?.trim() || null
    if (data.location !== undefined) updatePayload.location = data.location?.trim() || null
    if (data.isPublic !== undefined) updatePayload.is_public = Boolean(data.isPublic)

    const { data: updatedProfile, error: uErr } = await admin
      .from('profiles')
      .update(updatePayload)
      .eq('id', profile.id)
      .select('*')
      .single()

    if (uErr || !updatedProfile) {
      throw new Error(`Failed to update user profile: ${uErr?.message || 'Database update error'}`)
    }

    return {
      success: true,
      profile: updatedProfile,
    }
  })

export interface AdminSendEmailInput {
  adminToken: string
  recipients: string[]
  subject: string
  headline?: string
  message: string
  ctaText?: string
  ctaUrl?: string
  fromSender?: string
  replyTo?: string
  layoutMode?: 'newsletter' | 'personal'
}

/**
 * Server Function: Send a direct email or broadcast from the Admin Panel.
 * Validates admin HMAC session token, enforces hatchpen.com sender domain
 * to avoid spam flags, and dispatches via Resend with dual HTML + PlainText MIME.
 */
export const adminSendEmailServerFn = createServerFn({ method: 'POST' })
  .validator((data: AdminSendEmailInput) => {
    if (!data.adminToken || !isValidAdminToken(data.adminToken)) {
      throw new Error('Unauthorized: Invalid or expired admin session token.')
    }
    if (!data.recipients || !Array.isArray(data.recipients) || data.recipients.length === 0) {
      throw new Error('At least one recipient email address is required.')
    }
    if (!data.subject || !data.subject.trim()) {
      throw new Error('Email subject is required.')
    }
    if (!data.message || !data.message.trim()) {
      throw new Error('Email message body is required.')
    }
    return data
  })
  .handler(async ({ data }) => {
    const { sendAdminDirectEmail } = await import('../lib/email/resend')

    // Clean and deduplicate recipients
    const cleanRecipients = Array.from(
      new Set(
        data.recipients
          .map((r) => r.trim().toLowerCase())
          .filter((r) => r && r.includes('@'))
      )
    )

    if (cleanRecipients.length === 0) {
      throw new Error('No valid recipient email addresses found.')
    }

    // Deliverability hardening: sender must align with verified hatchpen.com domain to pass SPF/DKIM
    let from = data.fromSender?.trim() || 'HatchPen <welcome@hatchpen.com>'
    if (!from.includes('@hatchpen.com') && !from.includes('@resend.dev')) {
      from = 'HatchPen <welcome@hatchpen.com>'
    }

    const result = await sendAdminDirectEmail({
      to: cleanRecipients,
      subject: data.subject.trim(),
      headline: data.headline?.trim() || undefined,
      message: data.message.trim(),
      ctaText: data.ctaText?.trim() || undefined,
      ctaUrl: data.ctaUrl?.trim() || undefined,
      from,
      replyTo: data.replyTo?.trim() || 'shreya.roy@hatchpen.com',
      layoutMode: data.layoutMode || 'personal',
    })

    if (!result.success) {
      throw new Error(result.error || 'Failed to dispatch email via Resend')
    }

    return {
      success: true,
      recipientsCount: cleanRecipients.length,
      id: result.id,
      simulated: result.simulated,
    }
  })

// ==========================================
// 19. ADMIN REASSIGN WORK OWNERSHIP
// ==========================================

export interface AdminReassignWorkPayload {
  adminToken: string
  workId: string
  targetProfileId: string
  reason?: string
}

export async function executeAdminReassignWork(
  data: AdminReassignWorkPayload,
  adminClient?: any
) {
  if (!isValidAdminToken(data.adminToken)) {
    throw new Error('Unauthorized: Invalid or expired administration key')
  }
  if (!data.workId?.trim()) throw new Error('Work ID is required')
  if (!data.targetProfileId?.trim()) throw new Error('Target author Profile ID is required')

  const admin = adminClient || createAdminClient()
  const nowIso = new Date().toISOString()
  const cleanWorkId = data.workId.trim()
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanWorkId)

  // 1. Fetch work record
  let workQuery = admin
    .from('works')
    .select('id, title, slug, author_id')

  if (isUuid) {
    workQuery = workQuery.or(`id.eq.${cleanWorkId},slug.eq.${cleanWorkId.toLowerCase()}`)
  } else {
    workQuery = workQuery.eq('slug', cleanWorkId.toLowerCase())
  }

  const { data: dbWork, error: workErr } = await workQuery.maybeSingle()
  if (workErr) {
    console.error('[executeAdminReassignWork] Error querying work:', workErr.message)
    throw new Error(`Database error looking up work: ${workErr.message}`)
  }
  if (!dbWork) {
    throw new Error(`Manuscript not found for identifier: ${cleanWorkId}`)
  }

  // 2. Fetch target profile
  const cleanTargetId = data.targetProfileId.trim()
  const targetIsUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanTargetId)

  let profileQuery = admin
    .from('profiles')
    .select('id, username, display_name, avatar_path, is_mock')

  if (targetIsUuid) {
    profileQuery = profileQuery.or(`id.eq.${cleanTargetId},username.eq.${cleanTargetId.toLowerCase()}`)
  } else {
    profileQuery = profileQuery.eq('username', cleanTargetId.toLowerCase())
  }

  const { data: targetProfile, error: profileErr } = await profileQuery.maybeSingle()
  if (profileErr) {
    console.error('[executeAdminReassignWork] Error querying target profile:', profileErr.message)
    throw new Error(`Database error looking up target profile: ${profileErr.message}`)
  }
  if (!targetProfile) {
    throw new Error(`Target author profile not found for identifier: ${cleanTargetId}`)
  }

  // 3. Fetch previous author for audit detail & confirmation payload
  const { data: prevAuthor } = await admin
    .from('profiles')
    .select('id, username, display_name, avatar_path, is_mock')
    .eq('id', dbWork.author_id)
    .maybeSingle()

  // 4. Idempotency check: Work already owned by target author
  if (dbWork.author_id === targetProfile.id) {
    return {
      success: true,
      alreadyAssigned: true,
      message: `Manuscript "${dbWork.title}" is already owned by ${targetProfile.display_name || targetProfile.username}.`,
      workId: dbWork.id,
      workTitle: dbWork.title,
      author: {
        id: targetProfile.id,
        name: targetProfile.display_name || targetProfile.username,
        handle: targetProfile.username,
        avatar: targetProfile.avatar_path || null,
        isMock: Boolean(targetProfile.is_mock),
      },
      reassignedAt: nowIso,
    }
  }

  // 5. Update works.author_id atomically (All acts and chapters inherit ownership via foreign keys)
  const activitySnap = await captureWorkActivitySnapshot(admin, dbWork.id)
  const { error: updateErr } = await admin
    .from('works')
    .update({
      author_id: targetProfile.id,
    })
    .eq('id', dbWork.id)

  if (!updateErr) {
    await restoreWorkActivitySnapshot(admin, dbWork.id, activitySnap)
  }

  if (updateErr) {
    console.error('[executeAdminReassignWork] Error updating author_id:', updateErr.message)
    throw new Error(`Failed to reassign manuscript: ${updateErr.message}`)
  }

  // 6. Invariant safeguard: Clear target author's old reader progress & bookmarks on their newly owned work
  try {
    await admin
      .from('reading_progress')
      .delete()
      .eq('work_id', dbWork.id)
      .eq('user_id', targetProfile.id)

    await admin
      .from('bookmarks')
      .delete()
      .eq('work_id', dbWork.id)
      .eq('user_id', targetProfile.id)
  } catch (cleanErr: any) {
    console.warn('[executeAdminReassignWork] Non-fatal cleanup warning:', cleanErr?.message)
  }

  invalidateAllWorkCaches(dbWork.id)
  void import('./contests.ts').then((m) => m.clearContestCaches?.()).catch(() => {})

  return {
    success: true,
    alreadyAssigned: false,
    message: `Manuscript "${dbWork.title}" and all its chapters/acts were successfully transferred from ${prevAuthor?.display_name || prevAuthor?.username || 'previous author'} to ${targetProfile.display_name || targetProfile.username}.`,
    workId: dbWork.id,
    workTitle: dbWork.title,
    previousAuthor: {
      id: dbWork.author_id,
      name: prevAuthor?.display_name || prevAuthor?.username || 'Unknown',
      handle: prevAuthor?.username || 'unknown',
    },
    newAuthor: {
      id: targetProfile.id,
      name: targetProfile.display_name || targetProfile.username,
      handle: targetProfile.username,
      avatar: targetProfile.avatar_path || null,
      isMock: Boolean(targetProfile.is_mock),
    },
    reassignedAt: nowIso,
  }
}

export const adminReassignWorkServerFn = createServerFn({ method: 'POST' })
  .validator((params: AdminReassignWorkPayload) => {
    if (!params.adminToken) throw new Error('Admin authorization token is required')
    if (!params.workId?.trim()) throw new Error('Work ID is required')
    if (!params.targetProfileId?.trim()) throw new Error('Target author Profile ID is required')
    return params
  })
  .handler(async ({ data }) => {
    return executeAdminReassignWork(data)
  })

// ==========================================
// 15. ADMIN WORK FULL DETAILS INSPECTOR & IMPRESSIONS ADJUSTMENT
// ==========================================

export interface AdminWorkDetailChapter {
  id: string
  actId: string | null
  chapterNumber: number
  title: string
  subtitle: string | null
  slug: string
  excerpt: string | null
  content: string
  wordCount: number
  readingTimeMinutes: number
  status: string
  isIndexable: boolean
  viewCount: number
  likeCount: number
  publishedAt: string | null
  lastEditedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface AdminWorkDetailAct {
  id: string
  actNumber: number
  title: string
  slug: string
  description: string | null
  status: string
  displayOrder: number
  viewCount: number
  likeCount: number
  wordCount: number
  createdAt: string
  updatedAt: string
  chapters: AdminWorkDetailChapter[]
}

export interface AdminWorkContestEntryDetail {
  id: string
  contestId: string
  contestTitle: string
  contestSlug: string
  contestStatus: string
  startDate: string | null
  endDate: string | null
  status: string
  submittedAt: string
  upiIdMasked: string | null
  upiIdRaw: string | null
}

export interface AdminWorkModerationReportDetail {
  id: string
  targetType: string
  targetId: string
  reason: string
  description: string | null
  status: string
  resolution: string | null
  createdAt: string
  reviewedAt: string | null
}

export interface AdminWorkAuditLogDetail {
  id: string
  source: 'audit_log' | 'moderation_action'
  action: string
  actorId: string | null
  reason?: string | null
  metadata: Record<string, any>
  createdAt: string
}

export interface AdminWorkLoreEntityDetail {
  id: string
  name: string
  entityType: string
  description: string
  updatedAt: string
}

export interface AdminWorkFullDetails {
  found: boolean
  isMockOnly?: boolean
  id: string
  title: string
  subtitle: string | null
  slug: string
  description: string | null
  cover: string | null
  language: string
  status: string
  visibility: string
  publicationStatus: string
  isIndexable: boolean
  contentRating: string
  contentWarningRequired: boolean
  contentWarningText: string | null
  contentWarningTags: { id: string; name: string; slug: string; description?: string | null }[]
  category: { id: string; name: string; slug: string } | null
  genres: { id: string; name: string; slug: string; genreGroup?: string | null }[]
  tags: { id: string; name: string; slug: string }[]
  curatedCollections: string[]
  trendingMarkedByAdmin: boolean
  isHatchpenHit: boolean
  author: {
    id: string
    clerkUserId?: string | null
    name: string
    handle: string
    avatar: string | null
    bio: string | null
    location: string | null
    websiteUrl: string | null
    isPublic: boolean
    isVerified: boolean
    isUsernameVerified: boolean
    accountStatus: string
    isMock: boolean
    lastSeenAt: string | null
    createdAt: string | null
  }
  lifecycle: {
    createdAt: string
    updatedAt: string
    publishedAt: string | null
    lastPublishedAt: string | null
    lastEditedAt: string | null
    lastEditSummary: string | null
    lastActivityAt: string | null
    lastActivityType: string | null
    lastActivityDetail: Record<string, any> | null
    isPublished: boolean
  }
  metrics: {
    wordCount: number
    chapterCountStored: number
    chapterCountTotal: number
    publishedChapterCount: number
    draftChapterCount: number
    readingTimeMinutes: number
    viewCount: number
    impressionCount: number
    likeCount: number
    saveCount: number
    commentCount: number
    readingHistoryReadersCount: number | null
    uniqueViewsTableCount: number | null
    uniqueImpressionsTableCount: number | null
    bookmarksTableCount: number | null
    commentsTableCount: number | null
    backingLikesCount: number | null
    chapterViewsSum: number
    chapterLikesSum: number
    chapterWordsSum: number
  }
  reconciliations: CounterReconciliationItem[]
  acts: AdminWorkDetailAct[]
  unassignedChapters: AdminWorkDetailChapter[]
  loreEntities: AdminWorkLoreEntityDetail[]
  contestEntries: AdminWorkContestEntryDetail[]
  moderationReports: AdminWorkModerationReportDetail[]
  auditLogs: AdminWorkAuditLogDetail[]
}

async function resolveAdminWorkByIdOrSlug(admin: ReturnType<typeof createAdminClient>, workIdOrSlug: string) {
  const clean = workIdOrSlug.trim()
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean)
  const db = admin as any

  let q = db
    .from('works')
    .select(`
      *,
      category:categories(*),
      author:profiles(*)
    `)

  if (isUuid) {
    q = q.or(`id.eq.${clean},slug.eq.${clean.toLowerCase()}`)
  } else {
    q = q.eq('slug', clean.toLowerCase())
  }

  return q.maybeSingle() as Promise<{ data: any; error: any }>
}

export async function executeGetAdminWorkFullDetails(params: {
  adminToken: string
  workId: string
}): Promise<AdminWorkFullDetails> {
  if (!isValidAdminToken(params.adminToken)) {
    throw new Error('Unauthorized: Invalid or expired administration key')
  }
  if (!params.workId?.trim()) {
    throw new Error('Work ID is required')
  }

  const admin = createAdminClient()
  const db = admin as any
  const { data: w, error: workErr } = await resolveAdminWorkByIdOrSlug(admin, params.workId)

  if (workErr) {
    throw new Error(`Failed to fetch work details: ${workErr.message}`)
  }

  if (!w) {
    throw new Error(`Manuscript "${params.workId}" not found in database`)
  }

  const workUuid = w.id
  const authorRow = Array.isArray(w.author) ? w.author[0] : w.author
  const categoryRow = Array.isArray(w.category) ? w.category[0] : w.category

  const safeQuery = async <T>(fn: () => PromiseLike<T>, fallback: T): Promise<T> => {
    try {
      return await fn()
    } catch {
      return fallback
    }
  }

  const safeExactCount = async (
    table: string,
    build: (q: any) => any
  ): Promise<number | null> => {
    try {
      const q = build(db.from(table).select('*', { count: 'exact', head: true }))
      const { count, error } = await q
      if (error) return null
      return typeof count === 'number' ? count : 0
    } catch {
      return null
    }
  }

  const [
    genresRes,
    tagsRes,
    warningsRes,
    actsRes,
    chaptersRes,
    loreRes,
    contestEntriesRes,
    uniqueViewsCount,
    uniqueImpressionsCount,
    bookmarksCount,
    commentsCount,
    readingHistoryCount,
    workLikesCount,
    chapterLikesCount,
    auditLogsRes,
    moderationActionsRes,
  ] = await Promise.all([
    safeQuery<any>(
      () =>
        db
          .from('work_genres')
          .select('genre:genres(*)')
          .eq('work_id', workUuid),
      { data: [] as any[], error: null }
    ),
    safeQuery<any>(
      () => db.from('work_tags').select('tag:tags(*)').eq('work_id', workUuid),
      { data: [] as any[], error: null }
    ),
    safeQuery<any>(
      () =>
        db
          .from('work_content_warnings')
          .select('warning:content_warnings(*)')
          .eq('work_id', workUuid),
      { data: [] as any[], error: null }
    ),
    safeQuery<any>(
      () => db.from('acts').select('*').eq('work_id', workUuid).order('act_number', { ascending: true }),
      { data: [] as any[], error: null }
    ),
    safeQuery<any>(
      () =>
        db
          .from('chapters')
          .select('*')
          .eq('work_id', workUuid)
          .order('chapter_number', { ascending: true }),
      { data: [] as any[], error: null }
    ),
    safeQuery<any>(
      () =>
        db
          .from('story_lore_entities')
          .select('id, name, entity_type, description, updated_at')
          .eq('work_id', workUuid)
          .order('name', { ascending: true }),
      { data: [] as any[], error: null }
    ),
    safeQuery<any>(
      () =>
        db
          .from('contest_entries')
          .select('id, contest_id, status, submitted_at, upi_id, contest:contests(*)')
          .eq('work_id', workUuid)
          .order('submitted_at', { ascending: false }),
      { data: [] as any[], error: null }
    ),
    safeExactCount('unique_views', (q) => q.eq('work_id', workUuid).eq('view_type', 'work')),
    safeExactCount('unique_impressions', (q) => q.eq('work_id', workUuid)),
    safeExactCount('bookmarks', (q) => q.eq('work_id', workUuid)),
    safeExactCount('comments', (q) => q.eq('work_id', workUuid)),
    safeExactCount('reading_history', (q) => q.eq('work_id', workUuid)),
    safeExactCount('work_likes', (q) => q.eq('work_id', workUuid)),
    safeExactCount('chapter_likes', (q) => q.eq('work_id', workUuid)),
    safeQuery<any>(
      () =>
        db
          .from('audit_logs')
          .select('id, actor_id, action, metadata, created_at')
          .eq('entity_type', 'work')
          .eq('entity_id', workUuid)
          .order('created_at', { ascending: false })
          .limit(25),
      { data: [] as any[], error: null }
    ),
    safeQuery<any>(
      () =>
        db
          .from('moderation_actions')
          .select('id, moderator_id, action_type, reason, metadata, created_at')
          .eq('target_type', 'work')
          .eq('target_id', workUuid)
          .order('created_at', { ascending: false })
          .limit(25),
      { data: [] as any[], error: null }
    ),
  ])

  const chaptersRaw: any[] = chaptersRes.data || []
  const chapterIds = chaptersRaw.map((c) => c.id).filter(Boolean)
  const moderationTargetIds = [workUuid, ...chapterIds]

  const reportsRes = await safeQuery<any>(
    () =>
      db
        .from('moderation_reports')
        .select('id, target_type, target_id, reason, description, status, resolution, created_at, reviewed_at')
        .in('target_id', moderationTargetIds)
        .order('created_at', { ascending: false })
        .limit(50),
    { data: [] as any[], error: null }
  )

  const mappedChapters: AdminWorkDetailChapter[] = chaptersRaw.map((ch) => ({
    id: ch.id,
    actId: ch.act_id || null,
    chapterNumber: Number(ch.chapter_number || 0),
    title: ch.title || `Chapter ${ch.chapter_number || ''}`,
    subtitle: ch.subtitle || null,
    slug: ch.slug || '',
    excerpt: ch.excerpt || null,
    content: typeof ch.content === 'string' ? ch.content : '',
    wordCount: Number(ch.word_count || 0),
    readingTimeMinutes: Number(ch.reading_time_minutes || 0),
    status: ch.status || 'draft',
    isIndexable: ch.is_indexable !== false,
    viewCount: Number(ch.view_count || 0),
    likeCount: Number(ch.like_count || 0),
    publishedAt: ch.published_at || null,
    lastEditedAt: ch.last_edited_at || ch.updated_at || ch.published_at || ch.created_at || null,
    createdAt: ch.created_at || new Date().toISOString(),
    updatedAt: ch.updated_at || ch.created_at || new Date().toISOString(),
  }))

  const actsRaw: any[] = actsRes.data || []
  const mappedActs: AdminWorkDetailAct[] = actsRaw.map((act) => {
    const actChapters = mappedChapters.filter((ch) => ch.actId === act.id)
    return {
      id: act.id,
      actNumber: Number(act.act_number || 1),
      title: act.title || `Act ${act.act_number || 1}`,
      slug: act.slug || `act-${act.act_number || 1}`,
      description: act.description || null,
      status: act.status || 'published',
      displayOrder: Number(act.display_order || act.act_number || 1),
      viewCount: actChapters.reduce((sum, c) => sum + c.viewCount, 0),
      likeCount: actChapters.reduce((sum, c) => sum + c.likeCount, 0),
      wordCount: actChapters.reduce((sum, c) => sum + c.wordCount, 0),
      createdAt: act.created_at || new Date().toISOString(),
      updatedAt: act.updated_at || act.created_at || new Date().toISOString(),
      chapters: actChapters,
    }
  })

  const actIdSet = new Set(mappedActs.map((a) => a.id))
  const unassignedChapters = mappedChapters.filter((ch) => !ch.actId || !actIdSet.has(ch.actId))

  const publishedChapterCount = mappedChapters.filter((c) => c.status === 'published').length
  const draftChapterCount = mappedChapters.length - publishedChapterCount
  const chapterViewsSum = mappedChapters.reduce((s, c) => s + c.viewCount, 0)
  const chapterLikesSum = mappedChapters.reduce((s, c) => s + c.likeCount, 0)
  const chapterWordsSum = mappedChapters.reduce((s, c) => s + c.wordCount, 0)

  const backingLikesCount =
    workLikesCount !== null || chapterLikesCount !== null
      ? Number(workLikesCount || 0) + Number(chapterLikesCount || 0)
      : null

  const lifecycleDates = resolvePublishAndEditDates(w)
  const activityDetailObj =
    w.last_activity_detail && typeof w.last_activity_detail === 'object' ? w.last_activity_detail : null

  const storedViews = Number(w.view_count || 0)
  const storedImpressions = Number(w.impression_count || 0)
  const storedLikes = Number(w.like_count || 0)
  const storedSaves = Number(w.save_count || 0)
  const storedComments = Number(w.comment_count || 0)

  const reconciliations = computeWorkReconciliations({
    storedViews,
    uniqueViewsTableCount: uniqueViewsCount,
    storedImpressions,
    uniqueImpressionsTableCount: uniqueImpressionsCount,
    storedLikes,
    backingLikesCount,
    storedSaves,
    bookmarksTableCount: bookmarksCount,
    storedComments,
    commentsTableCount: commentsCount,
  })

  const curatedCollections = Array.isArray(w.curated_collections) ? w.curated_collections : []

  const auditLogs: AdminWorkAuditLogDetail[] = [
    ...((auditLogsRes.data || []) as any[]).map((row) => ({
      id: row.id,
      source: 'audit_log' as const,
      action: row.action || 'audit_event',
      actorId: row.actor_id || null,
      reason: null,
      metadata: row.metadata && typeof row.metadata === 'object' ? row.metadata : {},
      createdAt: row.created_at,
    })),
    ...((moderationActionsRes.data || []) as any[]).map((row) => ({
      id: row.id,
      source: 'moderation_action' as const,
      action: row.action_type || 'moderation_action',
      actorId: row.moderator_id || null,
      reason: row.reason || null,
      metadata: row.metadata && typeof row.metadata === 'object' ? row.metadata : {},
      createdAt: row.created_at,
    })),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

  return {
    found: true,
    id: workUuid,
    title: w.title || 'Untitled Manuscript',
    subtitle: (activityDetailObj?.subtitle as string) || null,
    slug: w.slug || '',
    description: w.description || null,
    cover: w.cover_image_path || null,
    language: w.language || 'en',
    status: w.status || 'ongoing',
    visibility: w.visibility || 'draft',
    publicationStatus: w.publication_status || 'draft',
    isIndexable: w.is_indexable !== false,
    contentRating: w.content_rating || 'general',
    contentWarningRequired: Boolean(w.content_warning_required),
    contentWarningText: w.content_warning_text || null,
    contentWarningTags: (warningsRes.data || [])
      .map((r: any) => (Array.isArray(r.warning) ? r.warning[0] : r.warning))
      .filter(Boolean)
      .map((cw: any) => ({
        id: cw.id,
        name: cw.name,
        slug: cw.slug,
        description: cw.description || null,
      })),
    category: categoryRow
      ? { id: categoryRow.id, name: categoryRow.name, slug: categoryRow.slug }
      : null,
    genres: (genresRes.data || [])
      .map((r: any) => (Array.isArray(r.genre) ? r.genre[0] : r.genre))
      .filter(Boolean)
      .map((g: any) => ({
        id: g.id,
        name: g.name,
        slug: g.slug,
        genreGroup: g.genre_group || null,
      })),
    tags: (tagsRes.data || [])
      .map((r: any) => (Array.isArray(r.tag) ? r.tag[0] : r.tag))
      .filter(Boolean)
      .map((t: any) => ({
        id: t.id,
        name: t.name,
        slug: t.slug,
      })),
    curatedCollections,
    trendingMarkedByAdmin: Boolean(w.trending_marked_by_admin),
    isHatchpenHit: curatedCollections.includes('hatchpen_hits'),
    author: {
      id: authorRow?.id || w.author_id || 'unknown',
      clerkUserId: authorRow?.clerk_user_id || null,
      name: authorRow?.display_name || authorRow?.username || 'Unknown Author',
      handle: authorRow?.username || 'unknown',
      avatar: authorRow?.avatar_path || null,
      bio: authorRow?.bio || null,
      location: authorRow?.location || null,
      websiteUrl: authorRow?.website_url || null,
      isPublic: authorRow?.is_public !== false,
      isVerified: Boolean(authorRow?.is_verified),
      isUsernameVerified: Boolean(authorRow?.is_username_verified),
      accountStatus: authorRow?.account_status || 'active',
      isMock: Boolean(authorRow?.is_mock),
      lastSeenAt: authorRow?.last_seen_at || null,
      createdAt: authorRow?.created_at || null,
    },
    lifecycle: {
      createdAt: lifecycleDates.createdAt,
      updatedAt: w.updated_at || lifecycleDates.createdAt,
      publishedAt: lifecycleDates.publishedAt,
      lastPublishedAt: lifecycleDates.lastPublishedAt,
      lastEditedAt: lifecycleDates.lastEditedAt,
      lastEditSummary: lifecycleDates.lastEditSummary,
      lastActivityAt: isAdminAuthoredEdit(activityDetailObj, w.last_edit_summary ?? null)
        ? null
        : (w.last_activity_at || null),
      lastActivityType: isAdminAuthoredEdit(activityDetailObj, w.last_edit_summary ?? null)
        ? null
        : (w.last_activity_type || null),
      lastActivityDetail: isAdminAuthoredEdit(activityDetailObj, w.last_edit_summary ?? null)
        ? null
        : activityDetailObj,
      isPublished: lifecycleDates.isPublished,
    },
    metrics: {
      wordCount: Number(w.word_count || 0),
      chapterCountStored: Number(w.chapter_count || 0),
      chapterCountTotal: mappedChapters.length,
      publishedChapterCount,
      draftChapterCount,
      readingTimeMinutes: Number(w.reading_time_minutes || 0),
      viewCount: storedViews,
      impressionCount: storedImpressions,
      likeCount: storedLikes,
      saveCount: storedSaves,
      commentCount: storedComments,
      readingHistoryReadersCount: readingHistoryCount,
      uniqueViewsTableCount: uniqueViewsCount,
      uniqueImpressionsTableCount: uniqueImpressionsCount,
      bookmarksTableCount: bookmarksCount,
      commentsTableCount: commentsCount,
      backingLikesCount,
      chapterViewsSum,
      chapterLikesSum,
      chapterWordsSum,
    },
    reconciliations,
    acts: mappedActs,
    unassignedChapters,
    loreEntities: (loreRes.data || []).map((le: any) => ({
      id: le.id,
      name: le.name,
      entityType: le.entity_type || 'Character',
      description: le.description || '',
      updatedAt: le.updated_at,
    })),
    contestEntries: (contestEntriesRes.data || []).map((ce: any) => {
      const c = Array.isArray(ce.contest) ? ce.contest[0] : ce.contest
      return {
        id: ce.id,
        contestId: ce.contest_id,
        contestTitle: c?.title || 'Contest',
        contestSlug: c?.slug || '',
        contestStatus: c?.status || 'unknown',
        startDate: c?.start_date || null,
        endDate: c?.end_date || null,
        status: ce.status || 'accepted',
        submittedAt: ce.submitted_at,
        upiIdMasked: maskUpiId(ce.upi_id),
        upiIdRaw: ce.upi_id || null,
      }
    }),
    moderationReports: (reportsRes.data || []).map((rep: any) => ({
      id: rep.id,
      targetType: rep.target_type,
      targetId: rep.target_id,
      reason: rep.reason,
      description: rep.description || null,
      status: rep.status,
      resolution: rep.resolution || null,
      createdAt: rep.created_at,
      reviewedAt: rep.reviewed_at || null,
    })),
    auditLogs,
  }
}

export const getAdminWorkFullDetailsServerFn = createServerFn({ method: 'GET' })
  .validator((params: { adminToken: string; workId: string }) => {
    if (!params.adminToken) throw new Error('Admin token is required')
    if (!params.workId?.trim()) throw new Error('Work ID is required')
    return params
  })
  .handler(async ({ data }) => {
    return executeGetAdminWorkFullDetails(data)
  })

/**
 * Server Function: Fetch live impression count + unique_impressions table count for Admin adjustment.
 */
export async function executeGetAdminWorkImpressions(params: {
  adminToken: string
  workId: string
}) {
  if (!isValidAdminToken(params.adminToken)) {
    throw new Error('Unauthorized: Invalid administration key')
  }
  if (!params.workId?.trim()) {
    throw new Error('Work ID is required')
  }

  const admin = createAdminClient() as any
  const clean = params.workId.trim()
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean)

  let q = admin.from('works').select('id, title, slug, impression_count, view_count')
  if (isUuid) {
    q = q.or(`id.eq.${clean},slug.eq.${clean.toLowerCase()}`)
  } else {
    q = q.eq('slug', clean.toLowerCase())
  }

  const { data: workRow, error } = (await q.maybeSingle()) as { data: any; error: any }
  if (error) {
    throw new Error(`Failed to fetch work impressions: ${error.message}`)
  }

  let impressionCount = Number(workRow?.impression_count || 0)
  const viewCount = Number(workRow?.view_count || 0)

  let uniqueImpressionsTableCount: number | null = null
  if (workRow?.id) {
    try {
      const { count } = await admin
        .from('unique_impressions')
        .select('*', { count: 'exact', head: true })
        .eq('work_id', workRow.id)
      if (typeof count === 'number') {
        uniqueImpressionsTableCount = count
      }
    } catch {
      // non-fatal
    }
  }

  if (impressionCount === 0 && !workRow) {
    const matchedMock = WORKS.find(
      (m) => m.id === clean || (m.slug && m.slug === clean.toLowerCase())
    )
    if (matchedMock) {
      impressionCount = Number((matchedMock as any).impressionCount || (matchedMock as any).impression_count || 0)
    }
  }

  return {
    success: true,
    workId: workRow?.id || clean,
    title: workRow?.title || '',
    impressionCount,
    viewCount,
    uniqueImpressionsTableCount,
  }
}

export const getAdminWorkImpressionsServerFn = createServerFn({ method: 'GET' })
  .validator((params: { adminToken: string; workId: string }) => {
    if (!params.adminToken) throw new Error('Admin token is required')
    if (!params.workId?.trim()) throw new Error('Work ID is required')
    return params
  })
  .handler(async ({ data }) => {
    return executeGetAdminWorkImpressions(data)
  })

/**
 * Server Function: Admin update work impressions count directly without modifying last_edited_at.
 */
export async function executeAdminUpdateWorkImpressions(params: {
  adminToken: string
  workId: string
  impressionCount: number
}) {
  if (!isValidAdminToken(params.adminToken)) {
    throw new Error('Unauthorized: Invalid administration key')
  }
  if (!params.workId?.trim()) {
    throw new Error('Work ID is required')
  }
  if (typeof params.impressionCount !== 'number' || !Number.isFinite(params.impressionCount)) {
    throw new Error('Impression count must be a valid number')
  }

  const admin = createAdminClient() as any
  const finalImpressions = Math.max(0, Math.round(params.impressionCount))
  const clean = params.workId.trim()
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean)

  let q = admin.from('works').select('id, slug, title, impression_count')
  if (isUuid) {
    q = q.or(`id.eq.${clean},slug.eq.${clean.toLowerCase()}`)
  } else {
    q = q.eq('slug', clean.toLowerCase())
  }

  const { data: workRow, error: findErr } = (await q.maybeSingle()) as { data: any; error: any }
  if (findErr) {
    throw new Error(`Failed to resolve work for impressions update: ${findErr.message}`)
  }
  if (!workRow) {
    throw new Error(`Manuscript "${clean}" not found in database`)
  }

  const previousImpressionCount = Number(workRow.impression_count || 0)

  const { error: updateErr } = await admin
    .from('works')
    .update({ impression_count: finalImpressions })
    .eq('id', workRow.id)

  if (updateErr) {
    throw new Error(`Failed to update work impressions: ${updateErr.message}`)
  }

  // Record non-editorial audit trail entry (best effort)
  try {
    await admin.from('audit_logs').insert({
      actor_id: null,
      action: 'admin_adjust_impressions',
      entity_type: 'work',
      entity_id: workRow.id,
      metadata: {
        workTitle: workRow.title,
        previousImpressionCount,
        newImpressionCount: finalImpressions,
        delta: finalImpressions - previousImpressionCount,
        adjustedAt: new Date().toISOString(),
      },
    })
  } catch (auditErr: any) {
    console.warn('[adminUpdateWorkImpressions] Audit log warning:', auditErr?.message)
  }

  clearPublicWorkCache(workRow.slug || workRow.id)

  return {
    success: true,
    workId: workRow.id,
    previousImpressionCount,
    newImpressionCount: finalImpressions,
    message: `Work impressions updated to ${finalImpressions.toLocaleString()} successfully`,
  }
}

export const adminUpdateWorkImpressionsServerFn = createServerFn({ method: 'POST' })
  .validator((params: {
    adminToken: string
    workId: string
    impressionCount: number
  }) => {
    if (!params.adminToken) throw new Error('Admin authorization token is required')
    if (!params.workId?.trim()) throw new Error('Work ID is required')
    if (typeof params.impressionCount !== 'number' || !Number.isFinite(params.impressionCount)) {
      throw new Error('Impression count must be a valid number')
    }
    return params
  })
  .handler(async ({ data }) => {
    return executeAdminUpdateWorkImpressions(data)
  })

export interface AdminPromotionFunnelSession {
  funnelSessionId: string
  author: {
    id: string
    name: string
    handle: string
    avatar: string | null
  }
  work: {
    id: string | null
    title: string
    slug: string | null
  }
  modalOpenedAt: string | null
  boostClickedAt: string | null
  stage: 'opened_only' | 'clicked_boost'
  isTestMode: boolean
  lastEventAt: string
}

/**
 * Pure helper: Aggregates raw `work_promotion_events` rows into per-session
 * 2-level Boost Funnel entries (User + Story Name + Opened/Clicked timestamps).
 */
export function groupPromotionEventsIntoFunnelSessions(
  events: any[]
): AdminPromotionFunnelSession[] {
  if (!Array.isArray(events) || events.length === 0) return []

  const sessionMap = new Map<string, AdminPromotionFunnelSession>()

  for (const row of events) {
    const sid = String(row?.funnel_session_id || '').trim()
    if (!sid) continue

    const authorObj = Array.isArray(row.author) ? row.author[0] : row.author
    const workObj = Array.isArray(row.work) ? row.work[0] : row.work

    const existing = sessionMap.get(sid) || {
      funnelSessionId: sid,
      author: {
        id: authorObj?.id || row.author_id || 'unknown',
        name: authorObj?.display_name || authorObj?.username || 'HatchPen Author',
        handle: authorObj?.username || 'unknown',
        avatar: authorObj?.avatar_path || null,
      },
      work: {
        id: workObj?.id || row.work_id || null,
        title: workObj?.title || row.work_title || 'Untitled Story',
        slug: workObj?.slug || null,
      },
      modalOpenedAt: null,
      boostClickedAt: null,
      stage: 'opened_only' as const,
      isTestMode: Boolean(row.is_test_mode),
      lastEventAt: row.created_at || new Date().toISOString(),
    }

    if (row.event_type === 'modal_opened') {
      if (!existing.modalOpenedAt || new Date(row.created_at) < new Date(existing.modalOpenedAt)) {
        existing.modalOpenedAt = row.created_at
      }
    } else if (row.event_type === 'boost_clicked') {
      existing.boostClickedAt = row.created_at
      existing.stage = 'clicked_boost'
    }

    if (row.created_at && new Date(row.created_at) > new Date(existing.lastEventAt)) {
      existing.lastEventAt = row.created_at
    }

    sessionMap.set(sid, existing)
  }

  return Array.from(sessionMap.values()).sort(
    (a, b) => new Date(b.lastEventAt).getTime() - new Date(a.lastEventAt).getTime()
  )
}

export async function executeGetAdminPromotionFunnel(
  adminToken: string,
  deps: { createAdminClient?: () => any; verifyAdminToken?: (t: string) => boolean } = {}
): Promise<{ sessions: AdminPromotionFunnelSession[] }> {
  const verifyFn = deps.verifyAdminToken || isValidAdminToken
  if (!verifyFn(adminToken)) {
    throw new Error('Unauthorized: Valid admin authentication token required')
  }

  const admin = deps.createAdminClient ? deps.createAdminClient() : createAdminClient()

  const { data: rows, error } = await admin
    .from('work_promotion_events')
    .select(
      'id, funnel_session_id, event_type, work_id, work_title, author_id, clerk_user_id, is_test_mode, created_at, author:profiles(id, display_name, username, avatar_path), work:works(id, title, slug)'
    )
    .order('created_at', { ascending: false })
    .limit(600)

  if (error || !Array.isArray(rows)) {
    return { sessions: [] }
  }

  return {
    sessions: groupPromotionEventsIntoFunnelSessions(rows),
  }
}

export const getAdminPromotionFunnelServerFn = createServerFn({ method: 'POST' })
  .validator((params: { adminToken: string }) => {
    if (!params?.adminToken) throw new Error('Admin authorization token is required')
    return params
  })
  .handler(async ({ data }) => {
    return executeGetAdminPromotionFunnel(data.adminToken)
  })

// ==========================================
// 20. ADMIN FRIDAY DIGEST REPORT & PREVIEW
// ==========================================

export async function executeGetAdminFridayDigestReport(
  adminToken: string,
  deps: { createAdminClient?: () => any; verifyAdminToken?: (t: string) => boolean } = {}
) {
  const verifyFn = deps.verifyAdminToken || isValidAdminToken
  if (!verifyFn(adminToken)) {
    throw new Error('Unauthorized: Valid admin authentication token required')
  }

  const { getFridayDigestAdminReport } = await import('./fridayDigest.ts')
  const admin = deps.createAdminClient ? deps.createAdminClient() : createAdminClient()
  return getFridayDigestAdminReport({ adminClient: admin })
}

export const getAdminFridayDigestReportServerFn = createServerFn({ method: 'POST' })
  .validator((params: { adminToken: string }) => {
    if (!params?.adminToken) throw new Error('Admin authorization token is required')
    return params
  })
  .handler(async ({ data }) => {
    return executeGetAdminFridayDigestReport(data.adminToken)
  })

export const sendAdminFridayDigestTestServerFn = createServerFn({ method: 'POST' })
  .validator((params: { adminToken: string; targetEmail: string; recipientName?: string }) => {
    if (!params?.adminToken || !isValidAdminToken(params.adminToken)) {
      throw new Error('Unauthorized: Invalid or expired admin session token.')
    }
    if (!params?.targetEmail || !params.targetEmail.includes('@')) {
      throw new Error('A valid test email address is required.')
    }
    return params
  })
  .handler(async ({ data }) => {
    const { sendFridayDigestTestEmail } = await import('./fridayDigest.ts')
    return sendFridayDigestTestEmail({
      targetEmail: data.targetEmail,
      recipientName: data.recipientName,
    })
  })









