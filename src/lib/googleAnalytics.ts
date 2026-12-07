export const DEFAULT_GA_MEASUREMENT_ID = 'G-VXTF1YFZ8Q'

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
    __hatchpenConsent?: {
      analytics?: boolean
    }
    [key: `ga-disable-${string}`]: boolean | undefined
  }
}

export type AnalyticsEventName =
  | 'page_view'
  | 'story_view'
  | 'chapter_start'
  | 'chapter_progress'
  | 'chapter_complete'
  | 'next_chapter_click'
  | 'signup_prompt_view'
  | 'sign_up'
  | 'post_signup_reading_resume'
  | 'story_bookmark'

export type ChapterProgressMilestone = 25 | 50 | 75 | 90 | 100

export interface StoryMetadataParams {
  story_id: string
  story_title?: string
  story_slug?: string
  genre?: string
  content_type?: string
  language?: string
  author_id?: string
  is_logged_in: boolean
}

export interface ChapterMetadataParams extends StoryMetadataParams {
  chapter_id: string
  chapter_number?: number
  chapter_title?: string
  is_free_chapter: boolean
}

export interface PageViewParams {
  page_path: string
  page_location?: string
  page_title?: string
  send_to?: string
}

export interface StoryViewParams extends StoryMetadataParams {}

export interface ChapterStartParams extends ChapterMetadataParams {}

export interface ChapterProgressParams extends ChapterMetadataParams {
  reading_progress_percent: ChapterProgressMilestone
  reading_time_seconds: number
}

export interface ChapterCompleteParams extends ChapterMetadataParams {
  reading_progress_percent: 100
  reading_time_seconds: number
}

export interface NextChapterClickParams extends ChapterMetadataParams {
  reading_time_seconds?: number
  reading_progress_percent?: number
}

export interface SignupPromptViewParams extends ChapterMetadataParams {
  signup_source: string
}

export interface SignUpParams {
  method?: string
  signup_source?: string
  is_logged_in: boolean
  story_id?: string
  story_title?: string
  story_slug?: string
  genre?: string
  content_type?: string
  language?: string
  author_id?: string
  chapter_id?: string
  chapter_number?: number
  chapter_title?: string
  is_free_chapter?: boolean
}

export interface PostSignupReadingResumeParams extends ChapterMetadataParams {
  signup_source?: string
  method?: string
}

export interface StoryBookmarkParams extends StoryMetadataParams {}

export interface AnalyticsEventParamsMap {
  page_view: PageViewParams
  story_view: StoryViewParams
  chapter_start: ChapterStartParams
  chapter_progress: ChapterProgressParams
  chapter_complete: ChapterCompleteParams
  next_chapter_click: NextChapterClickParams
  signup_prompt_view: SignupPromptViewParams
  sign_up: SignUpParams
  post_signup_reading_resume: PostSignupReadingResumeParams
  story_bookmark: StoryBookmarkParams
}

export interface AnalyticsWorkInput {
  id: string
  title?: string | null
  slug?: string | null
  genre?: string | null
  category?: string | null
  categorySlug?: string | null
  language?: string | null
  author?: {
    id?: string | null
  } | null
}

export interface AnalyticsChapterInput {
  id: string
  number?: number | null
  title?: string | null
}

const CONTENT_TYPE_MAP: Record<string, string> = {
  novels: 'novel',
  novel: 'novel',
  'short-stories': 'short_story',
  'short-story': 'short_story',
  'flash-fiction': 'flash_fiction',
  'serialized-fiction': 'serialized_fiction',
  poetry: 'poem',
  poem: 'poem',
  essays: 'essay',
  essay: 'essay',
  'non-fiction': 'non_fiction',
  'memoir-autobiography': 'memoir',
  'childrens-fiction': 'childrens_fiction',
  'middle-grade': 'middle_grade',
  'young-adult': 'young_adult',
  articles: 'article',
  article: 'article',
}

const FORBIDDEN_PII_KEYS = new Set([
  'email',
  'user_email',
  'phone',
  'phone_number',
  'real_name',
  'full_name',
  'display_name',
  'first_name',
  'last_name',
  'username',
  'password',
  'token',
  'access_token',
  'refresh_token',
  'id_token',
  'auth_token',
  'session_token',
  'content',
  'chapter_content',
  'body',
  'synopsis',
])

const SENSITIVE_QUERY_PARAM_RE =
  /^(?:__clerk.*|.*token.*|code|state|oauth.*|email|password|secret|key|auth)$/i

const recentEventTimestamps = new Map<string, number>()

export function isLocalAnalyticsHost(hostname?: string | null): boolean {
  const host = String(hostname || '').trim().toLowerCase()
  if (!host) return true
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]' ||
    host.endsWith('.local')
  )
}

export function hasAnalyticsConsent(measurementId?: string | null): boolean {
  if (typeof window === 'undefined') return true
  try {
    const cleanId = String(measurementId || getResolvedGaMeasurementId()).trim()
    if (cleanId && window[`ga-disable-${cleanId}`] === true) {
      return false
    }
    if (window.__hatchpenConsent?.analytics === false) {
      return false
    }
    const storedConsent =
      window.localStorage?.getItem('hatchpen_analytics_consent') ||
      window.localStorage?.getItem('cookie_consent')
    if (storedConsent === 'denied' || storedConsent === 'rejected' || storedConsent === 'false') {
      return false
    }
  } catch {
    // Ignore storage access errors in restricted privacy contexts
  }
  return true
}

export function shouldTrackWithGoogleAnalytics(
  hostname: string | null | undefined,
  pathname: string | null | undefined,
  measurementId: string | null | undefined
): boolean {
  const cleanId = String(measurementId || '').trim()
  if (!cleanId || !/^G-[A-Z0-9]+$/i.test(cleanId)) return false
  if (isLocalAnalyticsHost(hostname)) return false
  if (String(pathname || '').startsWith('/secret-adminpanel')) return false
  if (!hasAnalyticsConsent(cleanId)) return false
  return true
}

export function getResolvedGaMeasurementId(): string {
  const envId =
    typeof import.meta !== 'undefined' ? (import.meta as any).env?.VITE_GA_MEASUREMENT_ID : undefined
  const clean = String(envId || DEFAULT_GA_MEASUREMENT_ID).trim()
  return clean || DEFAULT_GA_MEASUREMENT_ID
}

export function isAnalyticsDebugEnabled(): boolean {
  if (typeof window === 'undefined') return false
  try {
    const envDebug =
      typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_GA_DEBUG === 'true'
    if (envDebug) return true
    if (window.localStorage?.getItem('hatchpen_ga_debug') === 'true') return true
    if (window.location?.search?.includes('ga_debug=1')) return true
  } catch {
    // Ignore restricted environment checks
  }
  return false
}

export function ensureGoogleAnalyticsScript(measurementId: string): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false
  const cleanId = String(measurementId || '').trim()
  if (!cleanId) return false
  if (!hasAnalyticsConsent(cleanId)) return false

  try {
    window.dataLayer = window.dataLayer || []
    if (typeof window.gtag !== 'function') {
      window.gtag = function gtag() {
        // eslint-disable-next-line prefer-rest-params
        window.dataLayer!.push(arguments)
      }
      window.gtag('js', new Date())
      window.gtag('config', cleanId, {
        send_page_view: false,
        ...(isAnalyticsDebugEnabled() ? { debug_mode: true } : {}),
      })
    }

    const scriptId = 'hatchpen-ga4-script'
    if (!document.getElementById(scriptId)) {
      const script = document.createElement('script')
      script.id = scriptId
      script.async = true
      script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(cleanId)}`
      script.onerror = () => {
        // Gracefully tolerate ad-blockers or network failures without breaking UX
      }
      document.head.appendChild(script)
    }

    return true
  } catch {
    return false
  }
}

export function trackGoogleAnalyticsEvent(eventName: string, params?: Record<string, unknown>) {
  if (typeof window === 'undefined' || typeof window.gtag !== 'function') return
  try {
    window.gtag('event', eventName, params || {})
  } catch {
    // Never interrupt reading experience on analytics failure
  }
}

export function truncateAnalyticsString(value: string, maxLength = 100): string {
  const trimmed = value.trim()
  if (trimmed.length <= maxLength) return trimmed
  return trimmed.slice(0, maxLength)
}

export function normalizeContentType(
  category?: string | null,
  categorySlug?: string | null
): string | undefined {
  const rawSlug = String(categorySlug || '')
    .trim()
    .toLowerCase()
  if (rawSlug && CONTENT_TYPE_MAP[rawSlug]) {
    return CONTENT_TYPE_MAP[rawSlug]
  }
  const rawCat = String(category || '')
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s-]+/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/^-|-$/g, '')
  if (!rawCat) return undefined
  if (CONTENT_TYPE_MAP[rawCat]) return CONTENT_TYPE_MAP[rawCat]
  return truncateAnalyticsString(rawCat.replace(/-/g, '_'), 40)
}

export function computeWorkSlugForAnalytics(work: AnalyticsWorkInput): string | undefined {
  const slug = String(work.slug || '').trim()
  if (slug) return slug
  const title = String(work.title || '').trim()
  if (!title) return work.id || undefined
  const base = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
  if (!base) return work.id || undefined
  const id = String(work.id || '').trim()
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  if (isUuid) return `${base}-${id.slice(0, 4).toLowerCase()}`
  return base
}

export function buildStoryAnalyticsParams(
  work: AnalyticsWorkInput,
  isLoggedIn: boolean
): StoryMetadataParams {
  const storySlug = computeWorkSlugForAnalytics(work)
  const contentType = normalizeContentType(work.category, work.categorySlug)
  const authorId = String(work.author?.id || '').trim()

  return {
    story_id: String(work.id),
    ...(work.title ? { story_title: truncateAnalyticsString(work.title, 100) } : {}),
    ...(storySlug ? { story_slug: truncateAnalyticsString(storySlug, 100) } : {}),
    ...(work.genre ? { genre: truncateAnalyticsString(work.genre, 60) } : {}),
    ...(contentType ? { content_type: contentType } : {}),
    ...(work.language ? { language: truncateAnalyticsString(work.language, 40) } : {}),
    ...(authorId ? { author_id: truncateAnalyticsString(authorId, 80) } : {}),
    is_logged_in: Boolean(isLoggedIn),
  }
}

export function buildChapterAnalyticsParams(
  work: AnalyticsWorkInput,
  chapter: AnalyticsChapterInput,
  options: {
    chapterNumber?: number
    isLoggedIn: boolean
    isFreeChapter: boolean
  }
): ChapterMetadataParams {
  const storyParams = buildStoryAnalyticsParams(work, options.isLoggedIn)
  const resolvedNumber =
    typeof options.chapterNumber === 'number' && Number.isFinite(options.chapterNumber)
      ? options.chapterNumber
      : typeof chapter.number === 'number' && Number.isFinite(chapter.number)
      ? chapter.number
      : undefined

  return {
    ...storyParams,
    chapter_id: String(chapter.id),
    ...(resolvedNumber !== undefined ? { chapter_number: resolvedNumber } : {}),
    ...(chapter.title ? { chapter_title: truncateAnalyticsString(chapter.title, 100) } : {}),
    is_free_chapter: Boolean(options.isFreeChapter),
  }
}

export function sanitizeAnalyticsPath(pathname: string, searchStr = ''): string {
  const cleanPath = String(pathname || '/').split('#')[0] || '/'
  if (!searchStr || searchStr === '?') return cleanPath
  try {
    const params = new URLSearchParams(searchStr.startsWith('?') ? searchStr.slice(1) : searchStr)
    const safeParams = new URLSearchParams()
    for (const [k, v] of params.entries()) {
      if (!SENSITIVE_QUERY_PARAM_RE.test(k)) {
        safeParams.append(k, truncateAnalyticsString(v, 100))
      }
    }
    const qs = safeParams.toString()
    return qs ? `${cleanPath}?${qs}` : cleanPath
  } catch {
    return cleanPath
  }
}

export function sanitizeAnalyticsUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl)
    const safePath = sanitizeAnalyticsPath(parsed.pathname, parsed.search)
    return `${parsed.origin}${safePath}`
  } catch {
    return sanitizeAnalyticsPath(rawUrl)
  }
}

export function sanitizeAnalyticsParams(
  params?: Record<string, unknown>
): Record<string, string | number | boolean> {
  if (!params || typeof params !== 'object') return {}
  const sanitized: Record<string, string | number | boolean> = {}

  for (const [rawKey, rawVal] of Object.entries(params)) {
    const key = rawKey.trim()
    if (!key) continue
    if (FORBIDDEN_PII_KEYS.has(key.toLowerCase())) continue
    if (rawVal === undefined || rawVal === null) continue

    if (typeof rawVal === 'boolean') {
      sanitized[key] = rawVal
    } else if (typeof rawVal === 'number') {
      if (!Number.isFinite(rawVal) || Number.isNaN(rawVal)) continue
      sanitized[key] =
        key === 'reading_time_seconds' ||
        key === 'reading_progress_percent' ||
        key === 'chapter_number'
          ? Math.max(0, Math.round(rawVal))
          : rawVal
    } else if (typeof rawVal === 'string') {
      const trimmed = rawVal.trim()
      if (!trimmed) continue
      // Guard against accidental email values in any string parameter
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) continue
      const maxLen = key === 'page_location' || key === 'page_path' ? 300 : 100
      sanitized[key] = truncateAnalyticsString(trimmed, maxLen)
    }
  }

  return sanitized
}

export function resetAnalyticsDedupeCache(): void {
  recentEventTimestamps.clear()
}

export function trackAnalyticsEvent<E extends AnalyticsEventName>(
  eventName: E,
  params: AnalyticsEventParamsMap[E],
  options?: {
    dedupeKey?: string
    dedupeWindowMs?: number
    measurementId?: string
  }
): boolean {
  if (typeof window === 'undefined') return false

  try {
    const resolvedId = (options?.measurementId || getResolvedGaMeasurementId()).trim()
    if (!shouldTrackWithGoogleAnalytics(window.location.hostname, window.location.pathname, resolvedId)) {
      return false
    }

    if (!ensureGoogleAnalyticsScript(resolvedId)) {
      return false
    }

    if (options?.dedupeKey) {
      const now = Date.now()
      const windowMs = options.dedupeWindowMs ?? 2000
      const lastFiredAt = recentEventTimestamps.get(options.dedupeKey)
      if (lastFiredAt !== undefined && now - lastFiredAt < windowMs) {
        return false
      }
      recentEventTimestamps.set(options.dedupeKey, now)

      if (recentEventTimestamps.size > 200) {
        for (const [k, ts] of recentEventTimestamps.entries()) {
          if (now - ts > 60_000) recentEventTimestamps.delete(k)
        }
      }
    }

    const cleanParams = sanitizeAnalyticsParams(params as unknown as Record<string, unknown>)
    if (isAnalyticsDebugEnabled()) {
      cleanParams.debug_mode = true
      // eslint-disable-next-line no-console
      console.debug(`[GA4] ${eventName}`, cleanParams)
    }

    trackGoogleAnalyticsEvent(eventName, cleanParams)
    return true
  } catch {
    return false
  }
}
