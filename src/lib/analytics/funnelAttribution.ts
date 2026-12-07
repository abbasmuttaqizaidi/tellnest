import { truncateAnalyticsString } from '../googleAnalytics.ts'

export const FUNNEL_ATTRIBUTION_STORAGE_KEY = 'hatchpen_ga_funnel_attribution'
export const PENDING_AUTH_METHOD_STORAGE_KEY = 'hatchpen_ga_pending_auth_method'
export const PENDING_AUTH_STARTED_AT_KEY = 'hatchpen_ga_pending_auth_started_at'
export const SIGNUP_TRACKED_KEY_PREFIX = 'hatchpen_ga_signup_tracked_'
export const POST_SIGNUP_RESUME_TRACKED_PREFIX = 'hatchpen_ga_resume_tracked_'

const ATTRIBUTION_TTL_MS = 24 * 60 * 60 * 1000 // 24 hours
const PENDING_AUTH_TTL_MS = 30 * 60 * 1000 // 30 minutes
const NEW_ACCOUNT_WINDOW_MS = 5 * 60 * 1000 // 5 minutes
const FIRST_SESSION_DELTA_MS = 120 * 1000 // 2 minutes between createdAt and lastSignInAt

const trackedSignupUserIdsMemory = new Set<string>()
const trackedResumeKeysMemory = new Set<string>()

export interface FunnelAttribution {
  storyId?: string
  storyTitle?: string
  storySlug?: string
  genre?: string
  contentType?: string
  language?: string
  authorId?: string
  chapterId?: string
  chapterNumber?: number
  chapterTitle?: string
  isFreeChapter?: boolean
  targetPath?: string
  signupSource: string
  signupMethod?: string
  promptedAt: number
  awaitingPostSignupResume?: boolean
}

export interface SaveFunnelAttributionInput {
  storyId?: string
  storyTitle?: string
  storySlug?: string
  genre?: string
  contentType?: string
  language?: string
  authorId?: string
  chapterId?: string
  chapterNumber?: number
  chapterTitle?: string
  isFreeChapter?: boolean
  targetPath?: string
  signupSource: string
  signupMethod?: string
  awaitingPostSignupResume?: boolean
}

function readStorageItem(key: string): string | null {
  if (typeof window === 'undefined') return null
  try {
    return window.sessionStorage?.getItem(key) || window.localStorage?.getItem(key) || null
  } catch {
    return null
  }
}

function writeStorageItem(key: string, value: string): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage?.setItem(key, value)
  } catch {}
  try {
    window.localStorage?.setItem(key, value)
  } catch {}
}

function removeStorageItem(key: string): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage?.removeItem(key)
  } catch {}
  try {
    window.localStorage?.removeItem(key)
  } catch {}
}

function sanitizeTargetPathForStorage(path?: string | null): string | undefined {
  if (!path || typeof path !== 'string') return undefined
  const clean = path.split('#')[0]?.split('?')[0]?.trim()
  if (!clean || !clean.startsWith('/')) return undefined
  return truncateAnalyticsString(clean, 200)
}

export function saveFunnelAttribution(
  input: SaveFunnelAttributionInput,
  now = Date.now()
): FunnelAttribution {
  const attribution: FunnelAttribution = {
    ...(input.storyId ? { storyId: truncateAnalyticsString(input.storyId, 80) } : {}),
    ...(input.storyTitle ? { storyTitle: truncateAnalyticsString(input.storyTitle, 100) } : {}),
    ...(input.storySlug ? { storySlug: truncateAnalyticsString(input.storySlug, 100) } : {}),
    ...(input.genre ? { genre: truncateAnalyticsString(input.genre, 60) } : {}),
    ...(input.contentType ? { contentType: truncateAnalyticsString(input.contentType, 40) } : {}),
    ...(input.language ? { language: truncateAnalyticsString(input.language, 40) } : {}),
    ...(input.authorId ? { authorId: truncateAnalyticsString(input.authorId, 80) } : {}),
    ...(input.chapterId ? { chapterId: truncateAnalyticsString(input.chapterId, 80) } : {}),
    ...(typeof input.chapterNumber === 'number' && Number.isFinite(input.chapterNumber)
      ? { chapterNumber: input.chapterNumber }
      : {}),
    ...(input.chapterTitle ? { chapterTitle: truncateAnalyticsString(input.chapterTitle, 100) } : {}),
    ...(typeof input.isFreeChapter === 'boolean' ? { isFreeChapter: input.isFreeChapter } : {}),
    ...(sanitizeTargetPathForStorage(input.targetPath)
      ? { targetPath: sanitizeTargetPathForStorage(input.targetPath) }
      : {}),
    signupSource: truncateAnalyticsString(input.signupSource || 'standard', 50),
    ...(input.signupMethod ? { signupMethod: truncateAnalyticsString(input.signupMethod, 40) } : {}),
    promptedAt: now,
    ...(input.awaitingPostSignupResume ? { awaitingPostSignupResume: true } : {}),
  }

  writeStorageItem(FUNNEL_ATTRIBUTION_STORAGE_KEY, JSON.stringify(attribution))
  return attribution
}

export function getFunnelAttribution(now = Date.now()): FunnelAttribution | null {
  const raw = readStorageItem(FUNNEL_ATTRIBUTION_STORAGE_KEY)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as FunnelAttribution
    if (!parsed || typeof parsed !== 'object') return null
    if (!parsed.promptedAt || now - parsed.promptedAt > ATTRIBUTION_TTL_MS) {
      clearFunnelAttribution()
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export function markPostSignupResumePending(
  method?: string,
  now = Date.now()
): FunnelAttribution | null {
  const existing = getFunnelAttribution(now)
  if (!existing) return null
  const updated: FunnelAttribution = {
    ...existing,
    ...(method ? { signupMethod: truncateAnalyticsString(method, 40) } : {}),
    awaitingPostSignupResume: true,
  }
  writeStorageItem(FUNNEL_ATTRIBUTION_STORAGE_KEY, JSON.stringify(updated))
  return updated
}

export function clearFunnelAttribution(): void {
  removeStorageItem(FUNNEL_ATTRIBUTION_STORAGE_KEY)
}

export function setPendingAuthMethod(method: 'google' | 'email' | string, now = Date.now()): void {
  writeStorageItem(PENDING_AUTH_METHOD_STORAGE_KEY, truncateAnalyticsString(method, 40))
  writeStorageItem(PENDING_AUTH_STARTED_AT_KEY, String(now))
}

export function getPendingAuthContext(now = Date.now()): {
  method: string | null
  isActive: boolean
} {
  const method = readStorageItem(PENDING_AUTH_METHOD_STORAGE_KEY)
  const startedRaw = readStorageItem(PENDING_AUTH_STARTED_AT_KEY)
  const startedAt = startedRaw ? Number(startedRaw) : 0
  const isFresh = Number.isFinite(startedAt) && startedAt > 0 && now - startedAt <= PENDING_AUTH_TTL_MS
  const hasOAuthFlag =
    readStorageItem('hatchpen_oauth_in_flight') === 'true' ||
    readStorageItem('hatchpen_just_signed_up_google') === 'true'

  if (!isFresh && !hasOAuthFlag) {
    return { method: null, isActive: false }
  }
  return {
    method: method || (hasOAuthFlag ? 'google' : null),
    isActive: true,
  }
}

export function clearPendingAuthMethod(): void {
  removeStorageItem(PENDING_AUTH_METHOD_STORAGE_KEY)
  removeStorageItem(PENDING_AUTH_STARTED_AT_KEY)
}

export function hasTrackedSignupForUser(userId: string): boolean {
  if (!userId) return false
  if (trackedSignupUserIdsMemory.has(userId)) return true
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage?.getItem(`${SIGNUP_TRACKED_KEY_PREFIX}${userId}`) === 'true'
  } catch {
    return false
  }
}

export function markSignupTrackedForUser(userId: string): void {
  if (!userId) return
  trackedSignupUserIdsMemory.add(userId)
  if (typeof window === 'undefined') return
  try {
    window.localStorage?.setItem(`${SIGNUP_TRACKED_KEY_PREFIX}${userId}`, 'true')
  } catch {}
}

export function hasTrackedPostSignupResume(userId: string, chapterId: string): boolean {
  const key = `${userId}:${chapterId}`
  if (trackedResumeKeysMemory.has(key)) return true
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage?.getItem(`${POST_SIGNUP_RESUME_TRACKED_PREFIX}${key}`) === 'true'
  } catch {
    return false
  }
}

export function markPostSignupResumeTracked(userId: string, chapterId: string): void {
  const key = `${userId}:${chapterId}`
  trackedResumeKeysMemory.add(key)
  if (typeof window === 'undefined') return
  try {
    window.localStorage?.setItem(`${POST_SIGNUP_RESUME_TRACKED_PREFIX}${key}`, 'true')
  } catch {}
}

function toTimestampMs(value?: Date | string | number | null): number {
  if (value === undefined || value === null) return 0
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  const parsed = new Date(value).getTime()
  return Number.isFinite(parsed) ? parsed : 0
}

export interface ClerkLikeUser {
  id: string
  createdAt?: Date | string | number | null
  lastSignInAt?: Date | string | number | null
  externalAccounts?: Array<{ provider?: string | null }> | null
  primaryEmailAddress?: { emailAddress?: string | null } | null
}

export function resolveSignupMethod(
  user: ClerkLikeUser | null | undefined,
  pendingMethod?: string | null
): string {
  const providers = Array.isArray(user?.externalAccounts) ? user.externalAccounts : []
  for (const acc of providers) {
    const provider = String(acc?.provider || '').toLowerCase()
    if (provider.includes('google')) return 'google'
    if (provider) return truncateAnalyticsString(provider.replace(/^oauth_/, ''), 40)
  }
  if (pendingMethod) return truncateAnalyticsString(pendingMethod, 40)
  if (user?.primaryEmailAddress?.emailAddress) return 'email'
  return 'google'
}

export function isNewlyRegisteredUser(
  user: ClerkLikeUser | null | undefined,
  options?: {
    serverIsNewUser?: boolean
    hasPendingAuthFlow?: boolean
    nowMs?: number
  }
): boolean {
  if (!user?.id) return false
  if (hasTrackedSignupForUser(user.id)) return false
  if (options?.serverIsNewUser === true) return true

  const nowMs = options?.nowMs ?? Date.now()
  const createdMs = toTimestampMs(user.createdAt)
  const lastSignInMs = toTimestampMs(user.lastSignInAt)

  // Clerk server-side comparison avoids client clock skew:
  // If user signed in within 2 minutes of account creation AND an auth flow was active
  if (
    createdMs > 0 &&
    lastSignInMs > 0 &&
    Math.abs(lastSignInMs - createdMs) <= FIRST_SESSION_DELTA_MS &&
    options?.hasPendingAuthFlow
  ) {
    return true
  }

  // Fallback: account was created within the last 5 minutes
  if (createdMs > 0 && nowMs - createdMs >= -60_000 && nowMs - createdMs <= NEW_ACCOUNT_WINDOW_MS) {
    return true
  }

  return false
}

export function matchesIntendedChapter(
  attribution: FunnelAttribution | null,
  workId: string,
  chapterId: string,
  workSlug?: string
): boolean {
  if (!attribution || !attribution.awaitingPostSignupResume) return false
  if (attribution.chapterId && attribution.chapterId === chapterId) {
    if (!attribution.storyId || attribution.storyId === workId) return true
  }
  if (attribution.targetPath && attribution.targetPath.startsWith('/read/')) {
    if (attribution.targetPath.includes(`/${chapterId}`)) return true
    if (workSlug && attribution.targetPath.includes(`/${workSlug}/`)) return true
  }
  return false
}
