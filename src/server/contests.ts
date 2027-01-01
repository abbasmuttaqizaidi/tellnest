import { createServerFn } from '@tanstack/react-start'
import { auth } from '@clerk/tanstack-react-start/server'
import { createAdminClient } from '../lib/supabase/server.ts'
import { isValidAdminToken } from './admin.ts'
import { evaluateStoryHealth, type StoryHealthResult } from '../lib/storyHealth.ts'
import type { SupabaseClient } from '@supabase/supabase-js'

function extractPrimaryGenreName(workObj: any): string | null {
  if (!workObj) return null
  if (typeof workObj.genre === 'string' && workObj.genre.trim()) return workObj.genre.trim()
  if (Array.isArray(workObj.work_genres)) {
    for (const wg of workObj.work_genres) {
      const gObj = Array.isArray(wg?.genres) ? wg.genres[0] : wg?.genres
      const name = typeof gObj?.name === 'string' ? gObj.name.trim() : ''
      if (name) return name
    }
  }
  return null
}

function extractTagNames(workObj: any): string[] {
  if (!workObj) return []
  if (Array.isArray(workObj.tags)) {
    return workObj.tags
      .map((t: any) => (typeof t === 'string' ? t : t?.name))
      .filter((t: any): t is string => Boolean(typeof t === 'string' && t.trim()))
  }
  if (Array.isArray(workObj.work_tags)) {
    return workObj.work_tags
      .map((wt: any) => {
        const tagObj = Array.isArray(wt?.tags) ? wt.tags[0] : wt?.tags
        return typeof tagObj?.name === 'string' ? tagObj.name.trim() : ''
      })
      .filter(Boolean)
  }
  return []
}

function buildWorkStoryHealth(workObj: any, categoryOverride?: string | null): StoryHealthResult {
  const catObj = workObj?.category
    ? Array.isArray(workObj.category)
      ? workObj.category[0]
      : workObj.category
    : null
  const categoryName =
    categoryOverride ??
    (typeof workObj?.category === 'string' ? workObj.category : catObj?.name || null)
  return evaluateStoryHealth({
    cover: workObj?.cover_image_path ?? workObj?.cover_image ?? workObj?.cover ?? null,
    synopsis: workObj?.description ?? workObj?.synopsis ?? null,
    category: categoryName,
    genre: extractPrimaryGenreName(workObj),
    tags: extractTagNames(workObj),
  })
}

export interface ContestInfo {
  id: string
  title: string
  slug: string
  contest_type: 'monthly' | 'quarterly'
  theme: string
  category_restriction: string | null
  prize_inr: number
  start_date: string
  end_date: string
  status: 'upcoming' | 'active' | 'evaluating' | 'completed'
  winner_work_id?: string | null
  winner_month?: string | null
  winner_visible_until?: string | null
  participant_boost_count?: number
  genre?: string | null
  rules_notes?: string | null
}

export interface ContestLeaderboardItem {
  id: string
  work_id: string
  submitted_at: string
  rank: number
  work: {
    id: string
    title: string
    slug: string
    cover_image?: string | null
    genre?: string | null
    category?: string | null
    synopsis?: string | null
    like_count: number
    published_at: string
    author: {
      id: string
      username: string
      name?: string | null
      avatar_url?: string | null
    }
  }
}

export interface ContestWinnerWork {
  id: string
  title: string
  slug: string
  cover_image?: string | null
  genre?: string | null
  category?: string | null
  like_count: number
  publication_status?: string | null
  visibility?: string | null
  isRegisteredEntry: boolean
  upi_id?: string | null
  contestTitle?: string | null
  contestMonthLabel?: string | null
  winnerMonth?: string | null
  visibleUntil?: string | null
  storyHealth?: StoryHealthResult
  author: {
    id: string
    username: string
    name?: string | null
    avatar_url?: string | null
  }
}

export interface ContestPublicPageData {
  contest: ContestInfo | null
  leaderboard: ContestLeaderboardItem[]
  totalEntries: number
  totalContestants: number
  winnerWork?: ContestWinnerWork | null
}

export interface SubmitContestEntryPayload {
  contestId: string
  workId: string
  upiId?: string | null
}

export interface ContestDependencies {
  createAdminClient?: () => SupabaseClient<any>
  getAuthState?: () => Promise<{ userId: string | null } | null>
  verifyAdminToken?: (token: string) => boolean
  useCache?: boolean
  now?: Date
}

/**
 * Computes whether a contest's previous-month winner banner is still within
 * the visibility window (strictly through the 10th of the following month UTC).
 */
export function computeWinnerVisibility(
  contest: {
    winner_month?: string | null
    winner_visible_until?: string | null
    start_date?: string | null
    end_date?: string | null
  } | null | undefined,
  now: Date = new Date()
) {
  let year: number | null = null
  let monthIdx: number | null = null

  const rawWinnerMonth = typeof contest?.winner_month === 'string' ? contest.winner_month.trim() : ''
  if (/^\d{4}-\d{2}$/.test(rawWinnerMonth)) {
    const [yStr, mStr] = rawWinnerMonth.split('-')
    const y = Number(yStr)
    const m = Number(mStr) - 1
    if (!Number.isNaN(y) && m >= 0 && m <= 11) {
      year = y
      monthIdx = m
    }
  }

  if (year === null || monthIdx === null) {
    const fallbackDate = contest?.end_date || contest?.start_date
    if (fallbackDate) {
      const parsed = new Date(fallbackDate)
      if (!Number.isNaN(parsed.getTime())) {
        year = parsed.getUTCFullYear()
        monthIdx = parsed.getUTCMonth()
      }
    }
  }

  const parsedExplicitUntil =
    contest?.winner_visible_until ? new Date(contest.winner_visible_until) : null
  const visibleUntilDate =
    parsedExplicitUntil && !Number.isNaN(parsedExplicitUntil.getTime())
      ? parsedExplicitUntil
      : year !== null && monthIdx !== null
        ? new Date(Date.UTC(year, monthIdx + 1, 10, 23, 59, 59, 999))
        : null

  const winnerMonth =
    year !== null && monthIdx !== null
      ? `${year}-${String(monthIdx + 1).padStart(2, '0')}`
      : null

  const winnerMonthLabel =
    year !== null && monthIdx !== null
      ? new Date(Date.UTC(year, monthIdx, 1)).toLocaleDateString('en-US', {
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        })
      : null

  const isVisible = visibleUntilDate ? now.getTime() <= visibleUntilDate.getTime() : false

  return {
    isVisible,
    winnerMonth,
    winnerMonthLabel,
    visibleUntilIso: visibleUntilDate ? visibleUntilDate.toISOString() : null,
  }
}

// Fast in-memory cache for author's eligible contest works, writer contest status banner & public leaderboard
const eligibleWorksCache = new Map<string, { data: any; timestamp: number }>()
const ELIGIBLE_WORKS_CACHE_TTL_MS = 30_000 // 30 seconds TTL
const activeContestCache = new Map<string, { data: ContestPublicPageData; timestamp: number }>()
const ACTIVE_CONTEST_CACHE_TTL_MS = 60_000 // 60 seconds TTL
const writerContestStatusCache = new Map<string, { data: any; timestamp: number }>()
const WRITER_CONTEST_STATUS_CACHE_TTL_MS = 60_000 // 60 seconds TTL

export function clearContestEligibleWorksCache(profileId?: string, contestId?: string) {
  if (profileId && contestId) {
    eligibleWorksCache.delete(`${profileId}:${contestId}`)
  } else if (profileId) {
    for (const key of eligibleWorksCache.keys()) {
      if (key.startsWith(`${profileId}:`)) eligibleWorksCache.delete(key)
    }
  } else {
    eligibleWorksCache.clear()
  }
}

export function clearContestCaches(profileId?: string, contestId?: string) {
  clearContestEligibleWorksCache(profileId, contestId)
  activeContestCache.clear()
  writerContestStatusCache.clear()
}

async function resolveContestWinnerWork(
  client: SupabaseClient<any>,
  winnerWorkId?: string | null,
  entries: any[] = []
): Promise<ContestWinnerWork | null> {
  const cleanId = typeof winnerWorkId === 'string' ? winnerWorkId.trim() : ''
  if (!cleanId) return null

  const matchedEntry = (entries || []).find(
    (e: any) => e?.work_id === cleanId || e?.work?.id === cleanId
  )
  if (matchedEntry?.work) {
    const w = matchedEntry.work
    const author = matchedEntry.author || w.author || {}
    return {
      id: w.id || cleanId,
      title: w.title || 'Untitled Work',
      slug: w.slug || w.id || cleanId,
      cover_image: w.cover_image || w.cover_image_path || null,
      genre: w.genre || null,
      category: typeof w.category === 'string' ? w.category : w.category?.name || null,
      like_count: Number(w.like_count || 0),
      publication_status: w.publication_status || null,
      visibility: w.visibility || null,
      isRegisteredEntry: true,
      upi_id: matchedEntry.upi_id || null,
      storyHealth: w.storyHealth || buildWorkStoryHealth(w),
      author: {
        id: author.id || '',
        username: author.username || 'author',
        name: author.name || author.display_name || author.full_name || author.username || 'HatchPen Author',
        avatar_url: author.avatar_url || author.avatar_path || null,
      },
    }
  }

  try {
    const { data: workRow, error } = await client
      .from('works')
      .select(
        'id, title, slug, cover_image_path, description, like_count, publication_status, visibility, category:categories(id, name), work_genres(genres(id, name)), work_tags(tags(id, name)), author:author_id(id, username, display_name, avatar_path)'
      )
      .eq('id', cleanId)
      .maybeSingle()

    if (error || !workRow) return null
    const catObj = Array.isArray((workRow as any).category)
      ? (workRow as any).category[0]
      : (workRow as any).category
    const authorObj = Array.isArray((workRow as any).author)
      ? (workRow as any).author[0]
      : (workRow as any).author
    const genreName = extractPrimaryGenreName(workRow)

    return {
      id: (workRow as any).id,
      title: (workRow as any).title || 'Untitled Work',
      slug: (workRow as any).slug || (workRow as any).id,
      cover_image: (workRow as any).cover_image_path || null,
      genre: genreName,
      category: catObj?.name || null,
      like_count: Number((workRow as any).like_count || 0),
      publication_status: (workRow as any).publication_status || null,
      visibility: (workRow as any).visibility || null,
      isRegisteredEntry: false,
      upi_id: null,
      storyHealth: buildWorkStoryHealth(workRow, catObj?.name || null),
      author: {
        id: authorObj?.id || '',
        username: authorObj?.username || 'author',
        name: authorObj?.display_name || authorObj?.username || 'HatchPen Author',
        avatar_url: authorObj?.avatar_path || null,
      },
    }
  } catch {
    return null
  }
}

/**
 * Canonical rule determining whether a contest entry counts as a live active participant
 * across both the public contest hub and Admin overview metrics.
 */
export function isActiveContestParticipantEntry(entry: any): boolean {
  const work = entry?.works || entry?.work
  if (!work) return false
  const status = String(entry?.status || '').toLowerCase()
  if (status !== 'accepted' && status !== 'winner') return false
  return (
    String(work.visibility || '').toLowerCase() === 'public' &&
    String(work.publication_status || '').toLowerCase() === 'published'
  )
}

// UPI ID strict syntax regex (e.g. name@okhdfcbank, mobile@upi, username@axl)
export const UPI_ID_REGEX = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/

export function validateUpiId(upi: string): boolean {
  if (!upi || typeof upi !== 'string') return false
  return UPI_ID_REGEX.test(upi.trim())
}

/**
 * Returns canonical active monthly contest data and the live verified leaderboard.
 * STRICT PRIVACY INVARIANT: upi_id is NEVER projected or returned in public responses.
 */
export async function executeGetActiveContest(
  slug = 'monthly-indie-contest',
  deps: ContestDependencies = {}
): Promise<ContestPublicPageData> {
  // Check short server cache only when using live DB (not mocked test dependencies)
  const useCache = !deps.createAdminClient && !deps.now
  if (useCache) {
    const cached = activeContestCache.get(slug)
    if (cached && Date.now() - cached.timestamp < ACTIVE_CONTEST_CACHE_TTL_MS) {
      return cached.data
    }
  }

  const getClient = deps.createAdminClient || createAdminClient
  const client = getClient()

  // Default fallback dates for the current calendar month
  const now = deps.now || new Date()
  const currentMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0)).toISOString()
  const currentMonthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59)).toISOString()

  const defaultContest: ContestInfo = {
    id: 'default-monthly-contest',
    title: 'The HatchPen Indie Writer Contest — ₹2,000 Cash Prize',
    slug: 'monthly-indie-contest',
    contest_type: 'monthly',
    theme: 'Open Theme — Original Fiction & Web Serials',
    category_restriction: 'all',
    genre: 'All Genres',
    prize_inr: 2000,
    start_date: currentMonthStart,
    end_date: currentMonthEnd,
    status: 'active',
    participant_boost_count: 0,
    rules_notes:
      'Maximum verified reader likes wins. Story must be published during the active contest month. Open to all indie writers in India & Asia.',
  }

  try {
    const { data: contestData, error: contestErr } = await client
      .from('contests')
      .select('*')
      .or(`slug.eq.${slug},status.eq.active`)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    // Dynamic month/year rollover invariant:
    // If a DB contest exists, ensure its active window has not expired.
    // If expired, smoothly roll over to defaultContest for the active calendar month/year.
    let activeContest: ContestInfo = defaultContest
    if (contestData && !contestErr) {
      const contestEnd = contestData.end_date ? new Date(contestData.end_date).getTime() : Infinity
      const isStillActiveWindow = contestEnd >= now.getTime()
      if (contestData.status === 'active' && isStillActiveWindow) {
        activeContest = contestData
      } else if (contestData.slug === slug && isStillActiveWindow) {
        activeContest = contestData
      }
    }

    // Determine previous-month winner source and enforce 10th-of-next-month visibility rule
    const winnerSourceContest =
      activeContest.winner_work_id
        ? activeContest
        : contestData && !contestErr && contestData.winner_work_id
          ? contestData
          : null

    const resolveVisibleWinner = async (candidateEntries: any[]) => {
      if (!winnerSourceContest?.winner_work_id) return null
      const visibility = computeWinnerVisibility(winnerSourceContest, now)
      if (!visibility.isVisible) return null
      const resolved = await resolveContestWinnerWork(
        client,
        winnerSourceContest.winner_work_id,
        candidateEntries
      )
      if (resolved) {
        resolved.contestTitle = winnerSourceContest.title || null
        resolved.contestMonthLabel = visibility.winnerMonthLabel
        resolved.winnerMonth = visibility.winnerMonth
        resolved.visibleUntil = visibility.visibleUntilIso
      }
      return resolved
    }

    // Fetch accepted entries with work and author details (skip UUID query for fallback default-monthly-contest ID)
    let entries: any[] | null = null
    let entriesErr: any = null
    if (activeContest.id !== 'default-monthly-contest') {
      const res = await client
        .from('contest_entries')
        .select(
          'id, work_id, submitted_at, status, works:work_id(id, title, slug, cover_image_path, like_count, published_at, visibility, publication_status, profiles:author_id(id, username, display_name, avatar_path))'
        )
        .eq('contest_id', activeContest.id)
        .eq('status', 'accepted')
      entries = res.data
      entriesErr = res.error
    }

    const boostCount = Math.max(0, Number(activeContest.participant_boost_count) || 0)

    if (entriesErr || !Array.isArray(entries)) {
      const resolvedFallbackWinner = await resolveVisibleWinner([])
      const fallbackPayload: ContestPublicPageData = {
        contest: activeContest,
        leaderboard: [],
        totalEntries: 0,
        totalContestants: boostCount,
        ...(resolvedFallbackWinner ? { winnerWork: resolvedFallbackWinner } : {}),
      }
      if (useCache) {
        activeContestCache.set(slug, { data: fallbackPayload, timestamp: Date.now() })
      }
      return fallbackPayload
    }

    // Rank stories by verified like_count descending (strictly public + published works)
    const items: ContestLeaderboardItem[] = entries
      .filter((e: any) => isActiveContestParticipantEntry(e))
      .map((e: any) => {
        const w = e.works
        const authorProfile = w.profiles || {}
        return {
          id: e.id,
          work_id: e.work_id,
          submitted_at: e.submitted_at,
          rank: 0,
          work: {
            id: w.id,
            title: w.title,
            slug: w.slug || w.id,
            cover_image: w.cover_image_path || w.cover_image,
            genre: w.genre,
            category: w.category,
            synopsis: w.description || w.synopsis,
            like_count: Number(w.like_count || 0),
            published_at: w.published_at,
            author: {
              id: authorProfile.id || '',
              username: authorProfile.username || 'author',
              name: authorProfile.display_name || authorProfile.full_name || authorProfile.username || 'HatchPen Author',
              avatar_url: authorProfile.avatar_path || authorProfile.avatar_url,
            },
          },
        }
      })
      .sort((a, b) => b.work.like_count - a.work.like_count)
      .map((item, idx) => ({ ...item, rank: idx + 1 }))

    const realEntries = items.length
    const winnerWork = await resolveVisibleWinner(items)

    const responsePayload: ContestPublicPageData = {
      contest: activeContest,
      leaderboard: items,
      totalEntries: realEntries,
      totalContestants: realEntries + boostCount,
      ...(winnerWork ? { winnerWork } : {}),
    }
    if (useCache) {
      activeContestCache.set(slug, { data: responsePayload, timestamp: Date.now() })
    }
    return responsePayload
  } catch (err) {
    console.warn('[executeGetActiveContest] Fallback triggered:', err)
    return {
      contest: defaultContest,
      leaderboard: [],
      totalEntries: 0,
      totalContestants: 0,
    }
  }
}

/**
 * Validates and registers a writer's manuscript into the active monthly contest.
 */
export async function executeSubmitContestEntry(
  payload: SubmitContestEntryPayload,
  deps: ContestDependencies = {}
): Promise<{ success: boolean; message: string; entryId?: string }> {
  const getClient = deps.createAdminClient || createAdminClient
  const client = getClient()

  // 1. Authenticate user
  const authFn = deps.getAuthState || (async () => await auth())
  const authState = await authFn()
  const clerkUserId = authState?.userId
  if (!clerkUserId) {
    return { success: false, message: 'You must be signed in to enter the contest.' }
  }

  // 2. Validate UPI ID only if explicitly provided (UPI is optional at entry, collected from winner)
  const rawUpi = payload.upiId ? String(payload.upiId).trim() : ''
  if (rawUpi && !validateUpiId(rawUpi)) {
    return {
      success: false,
      message: 'Please provide a valid UPI ID (e.g. yourname@okhdfcbank or 9876543210@upi).',
    }
  }
  const cleanUpi = rawUpi || null

  // 3. Resolve user profile
  const { data: profile, error: profErr } = await client
    .from('profiles')
    .select('id, username')
    .eq('clerk_user_id', clerkUserId)
    .maybeSingle()

  if (profErr || !profile) {
    return { success: false, message: 'Author profile could not be found. Please complete profile setup.' }
  }

  // 4. Resolve Contest (avoid querying non-UUID default placeholder against UUID column)
  let contest: ContestInfo | null = null
  if (payload.contestId && payload.contestId !== 'default-monthly-contest') {
    const res = await client
      .from('contests')
      .select('*')
      .eq('id', payload.contestId)
      .maybeSingle()
    if (!res.error && res.data) {
      contest = res.data
    }
  }

  if (!contest) {
    const { data: activeContest } = await client
      .from('contests')
      .select('*')
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    contest = activeContest
  }

  if (!contest) {
    return { success: false, message: 'Active contest not found or submissions are closed.' }
  }

  if (contest.status !== 'active') {
    return { success: false, message: `Submissions are currently ${contest.status} for this contest.` }
  }

  // 5. Check if author already submitted an entry this month (1 story per writer per month)
  const { data: existingAuthorEntry } = await client
    .from('contest_entries')
    .select('id, status')
    .eq('contest_id', contest.id)
    .eq('author_id', profile.id)
    .maybeSingle()

  if (existingAuthorEntry) {
    const prevStatus = String((existingAuthorEntry as any).status || 'accepted').toLowerCase()
    if (prevStatus === 'rejected' || prevStatus === 'disqualified') {
      return {
        success: false,
        message: 'Your previous entry for this contest was removed or disqualified.',
      }
    }
    return {
      success: false,
      message: 'You have already submitted an entry for this month’s contest. Only 1 manuscript is allowed per writer.',
    }
  }

  // 6. Resolve Work & Verify Eligibility
  const { data: work, error: workErr } = await client
    .from('works')
    .select('id, title, author_id, publication_status, visibility, published_at, category_id, categories:category_id (name)')
    .eq('id', payload.workId)
    .maybeSingle()

  if (workErr || !work) {
    return { success: false, message: 'Selected manuscript could not be found.' }
  }

  if (work.author_id !== profile.id) {
    return { success: false, message: 'You can only enter manuscripts authored by your account.' }
  }

  if ((work.publication_status || '').toLowerCase() !== 'published' || (work.visibility || '').toLowerCase() !== 'public') {
    return { success: false, message: 'Your manuscript must be publicly published to participate in the contest.' }
  }

  // Date Check: Work published_at must fall within contest start and end date
  const workPubDate = work.published_at ? new Date(work.published_at).getTime() : 0
  const contestStart = new Date(contest.start_date).getTime()
  const contestEnd = new Date(contest.end_date).getTime()

  if (workPubDate < contestStart || workPubDate > contestEnd) {
    return {
      success: false,
      message: 'This manuscript was not published during the current contest month. Only stories published this month are eligible.',
    }
  }

  // Category restriction check
  if (contest.category_restriction && contest.category_restriction !== 'all') {
    const categoryName = (work as any)?.categories?.name || (work as any)?.category || ''
    const workCat = categoryName.toLowerCase()
    const reqCat = contest.category_restriction.toLowerCase()
    if (!workCat.includes(reqCat)) {
      return {
        success: false,
        message: `This month’s contest is restricted to the "${contest.category_restriction}" category.`,
      }
    }
  }

  // 7. Save Entry (UPI is optional at entry time, collected strictly from winner)
  let insertPayload: any = {
    contest_id: contest.id,
    work_id: work.id,
    author_id: profile.id,
    upi_id: cleanUpi,
    status: 'accepted',
  }

  let { data: inserted, error: insertErr } = await client
    .from('contest_entries')
    .insert(insertPayload)
    .select('id')
    .single()

  // Defensive fallback if live database table has not yet applied the nullable upi_id migration
  if (insertErr && (insertErr.message?.toLowerCase().includes('upi_id') || insertErr.message?.includes('not-null'))) {
    insertPayload.upi_id = 'pending_winner_payout'
    const fallbackRes = await client
      .from('contest_entries')
      .insert(insertPayload)
      .select('id')
      .single()
    inserted = fallbackRes.data
    insertErr = fallbackRes.error
  }

  if (insertErr || !inserted) {
    if (
      insertErr?.code === '23505' ||
      insertErr?.message?.toLowerCase().includes('duplicate key')
    ) {
      clearContestCaches(profile.id, contest.id)
      return {
        success: false,
        message: 'You have already submitted an entry for this month’s contest. Only 1 manuscript is allowed per writer.',
      }
    }
    return { success: false, message: insertErr?.message || 'Failed to submit contest entry. Please try again.' }
  }

  // Invalidate cached eligible works, leaderboard & public work badges immediately
  clearContestCaches(profile.id, contest.id)
  void import('./works.ts').then((m) => m.invalidateAllWorkCaches?.(work.id)).catch(() => {})

  return {
    success: true,
    message: `"${work.title}" has been successfully entered into the contest! Share your story with readers to collect likes.`,
    entryId: inserted.id,
  }
}

/**
 * Fetches user's own published works that qualify for the current active contest.
 */
export async function executeGetEligibleUserWorksForContest(
  contestId: string,
  deps: ContestDependencies = {}
): Promise<{ works: Array<{ id: string; title: string; category: string; published_at: string; isEligible: boolean; reason?: string }>; alreadyEnteredWorkId?: string | null }> {
  const getClient = deps.createAdminClient || createAdminClient
  const client = getClient()

  const authFn = deps.getAuthState || (async () => await auth())
  const authState = await authFn()
  const clerkUserId = authState?.userId
  if (!clerkUserId) return { works: [], alreadyEnteredWorkId: null }

  const { data: profile } = await client
    .from('profiles')
    .select('id')
    .eq('clerk_user_id', clerkUserId)
    .maybeSingle()

  if (!profile) return { works: [], alreadyEnteredWorkId: null }

  let { data: contest } = await client
    .from('contests')
    .select('id, start_date, end_date, category_restriction')
    .eq('id', contestId)
    .maybeSingle()

  if (!contest) {
    const { data: activeContest } = await client
      .from('contests')
      .select('id, start_date, end_date, category_restriction')
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    contest = activeContest
  }

  if (!contest) return { works: [], alreadyEnteredWorkId: null }

  // 1. Check in-memory cache
  const cacheKey = `${profile.id}:${contest.id}`
  const cached = eligibleWorksCache.get(cacheKey)
  if (cached && Date.now() - cached.timestamp < ELIGIBLE_WORKS_CACHE_TTL_MS) {
    return cached.data
  }

  // 2. Check if author already entered a work
  const { data: existingEntry } = await client
    .from('contest_entries')
    .select('work_id, works:work_id(id, title, slug, like_count)')
    .eq('contest_id', contest.id)
    .eq('author_id', profile.id)
    .maybeSingle()

  const enteredWork = existingEntry?.works
    ? {
        id: existingEntry.work_id,
        title: (existingEntry.works as any).title,
        slug: (existingEntry.works as any).slug,
        like_count: Number((existingEntry.works as any).like_count || 0),
      }
    : null

  // 3. Lean query: Select strictly necessary fields (id, title, published_at, category) filtered directly by publication window
  const { data: userWorks } = await client
    .from('works')
    .select('id, title, published_at, categories:category_id(name)')
    .eq('author_id', profile.id)
    .eq('publication_status', 'published')
    .eq('visibility', 'public')
    .gte('published_at', contest.start_date)
    .lte('published_at', contest.end_date)
    .order('published_at', { ascending: false })

  const reqCat =
    contest.category_restriction && contest.category_restriction !== 'all'
      ? String(contest.category_restriction).toLowerCase()
      : null

  const worksList = (userWorks || [])
    .map((w: any) => {
      const catName = w?.categories?.name || w?.category || ''
      const matchesCat = !reqCat || String(catName).toLowerCase().includes(reqCat)
      return {
        id: w.id,
        title: w.title,
        published_at: w.published_at,
        category: catName || undefined,
        isEligible: matchesCat,
        ...(matchesCat
          ? {}
          : { reason: `Restricted to "${contest.category_restriction}"` }),
      }
    })
    .filter((w: any) => w.isEligible)

  const responseData = {
    works: worksList,
    alreadyEnteredWorkId: existingEntry?.work_id || null,
    alreadyEnteredWork: enteredWork,
  }

  // Cache response for 30 seconds
  eligibleWorksCache.set(cacheKey, { data: responseData, timestamp: Date.now() })

  return responseData
}

/**
 * Dedicated Writer Status: Fetches the logged-in writer's active monthly contest submission
 * and count of eligible manuscripts so they can review entry details in their studio.
 */
export async function executeGetWriterContestStatus(
  deps: ContestDependencies = {}
): Promise<{
  contest: ContestInfo | null
  entry: {
    id: string
    workId: string
    title: string
    slug: string
    like_count: number
    submitted_at: string
    status: string
    cover_image_path?: string | null
    published_at?: string
    rank?: number | null
    totalEntries?: number
    leaderLikes?: number
  } | null
  hasEligibleUnsubmittedWorks: boolean
  eligibleWorksCount: number
}> {
  const authFn = deps.getAuthState || (async () => await auth())
  const authState = await authFn()
  const clerkUserId = authState?.userId
  if (!clerkUserId) {
    return { contest: null, entry: null, hasEligibleUnsubmittedWorks: false, eligibleWorksCount: 0 }
  }

  const useCache = deps.useCache ?? (!deps.createAdminClient && !deps.getAuthState)
  if (useCache) {
    const cached = writerContestStatusCache.get(clerkUserId)
    if (cached && Date.now() - cached.timestamp < WRITER_CONTEST_STATUS_CACHE_TTL_MS) {
      return cached.data
    }
  }

  const getClient = deps.createAdminClient || createAdminClient
  const client = getClient()

  const { data: profile } = await client
    .from('profiles')
    .select('id')
    .eq('clerk_user_id', clerkUserId)
    .maybeSingle()

  if (!profile) {
    return { contest: null, entry: null, hasEligibleUnsubmittedWorks: false, eligibleWorksCount: 0 }
  }

  // Active contest in DB or current month fallback
  const { data: contestData } = await client
    .from('contests')
    .select('*')
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  const contest: ContestInfo | null = contestData || null
  if (!contest) {
    return { contest: null, entry: null, hasEligibleUnsubmittedWorks: false, eligibleWorksCount: 0 }
  }

  // Check if author entered a work this month
  const { data: existingEntry } = await client
    .from('contest_entries')
    .select('id, work_id, submitted_at, status, works:work_id(id, title, slug, like_count, published_at, cover_image_path)')
    .eq('contest_id', contest.id)
    .eq('author_id', profile.id)
    .maybeSingle()

  const isActiveParticipantStatus = ['accepted', 'pending', 'winner'].includes(
    String(existingEntry?.status || 'accepted')
  )
  const entryData =
    existingEntry?.works && isActiveParticipantStatus
      ? {
          id: existingEntry.id,
          workId: existingEntry.work_id,
          title: (existingEntry.works as any).title,
          slug: (existingEntry.works as any).slug,
          like_count: Number((existingEntry.works as any).like_count || 0),
          submitted_at: existingEntry.submitted_at,
          status: existingEntry.status,
          cover_image_path: (existingEntry.works as any).cover_image_path,
          published_at: (existingEntry.works as any).published_at,
        }
      : null

  // Count eligible published works this month
  const { count: eligibleCount } = await client
    .from('works')
    .select('id', { count: 'exact', head: true })
    .eq('author_id', profile.id)
    .eq('publication_status', 'published')
    .eq('visibility', 'public')
    .gte('published_at', contest.start_date)
    .lte('published_at', contest.end_date)

  const count = Number(eligibleCount || 0)

  let entryRank: number | null = null
  let totalAcceptedEntries = 0
  let leaderLikes = entryData?.like_count || 0

  if (entryData) {
    try {
      const { data: rankRows } = await client
        .from('contest_entries')
        .select('work_id, works:work_id(like_count, visibility, publication_status)')
        .eq('contest_id', contest.id)
        .eq('status', 'accepted')

      if (Array.isArray(rankRows)) {
        const publicRanked = rankRows
          .filter(
            (r: any) =>
              r.works &&
              (r.works.visibility || '').toLowerCase() === 'public' &&
              (r.works.publication_status || '').toLowerCase() === 'published'
          )
          .sort((a: any, b: any) => Number(b.works?.like_count || 0) - Number(a.works?.like_count || 0))

        totalAcceptedEntries = publicRanked.length
        leaderLikes = Number(publicRanked[0]?.works?.like_count || entryData.like_count || 0)
        const idx = publicRanked.findIndex((r: any) => r.work_id === entryData.workId)
        if (idx >= 0) {
          entryRank = idx + 1
        }
      }
    } catch {
      // non-fatal rank lookup
    }
  }

  const responsePayload = {
    contest,
    entry: entryData
      ? {
          ...entryData,
          rank: entryRank,
          totalEntries: totalAcceptedEntries,
          leaderLikes,
        }
      : null,
    hasEligibleUnsubmittedWorks: !entryData && count > 0,
    eligibleWorksCount: count,
  }

  if (useCache) {
    writerContestStatusCache.set(clerkUserId, {
      data: responsePayload,
      timestamp: Date.now(),
    })
  }

  return responsePayload
}

/**
 * Admin: Fetches full contest registry with UPI IDs and entries for winner declaration.
 */
export async function executeGetAdminContestOverview(
  adminToken: string,
  deps: ContestDependencies = {}
) {
  const verifyFn = deps.verifyAdminToken || isValidAdminToken
  if (!verifyFn(adminToken)) {
    throw new Error('Unauthorized admin access.')
  }

  const getClient = deps.createAdminClient || createAdminClient
  const client = getClient()

  // Prefer currently active contest so Admin always matches live public participation metrics
  let { data: contest } = await client
    .from('contests')
    .select('*')
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!contest) {
    const fallbackRes = await client
      .from('contests')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    contest = fallbackRes.data
  }

  if (!contest) {
    return {
      contest: null,
      entries: [],
      activeEntriesCount: 0,
      totalEntriesCount: 0,
      boostCount: 0,
      totalContestants: 0,
    }
  }

  const { data: rawEntries } = await client
    .from('contest_entries')
    .select(
      'id, work_id, author_id, upi_id, submitted_at, status, author:author_id(id, username, display_name), work:work_id(id, title, slug, cover_image_path, description, like_count, published_at, visibility, publication_status, status, category:categories(id, name), work_genres(genres(id, name)), work_tags(tags(id, name)))'
    )
    .eq('contest_id', contest.id)
    .order('submitted_at', { ascending: false })

  const entries = (rawEntries || []).map((entry: any) => {
    const authorObj = Array.isArray(entry.author) ? entry.author[0] : entry.author
    const workObj = Array.isArray(entry.work) ? entry.work[0] : entry.work
    const catObj = workObj?.category ? (Array.isArray(workObj.category) ? workObj.category[0] : workObj.category) : null
    const categoryName = catObj?.name || (typeof workObj?.category === 'string' ? workObj.category : 'Fiction')
    const genreName = extractPrimaryGenreName(workObj)
    const tagNames = extractTagNames(workObj)
    const storyHealth = workObj
      ? evaluateStoryHealth({
          cover: workObj.cover_image_path ?? workObj.cover_image ?? null,
          synopsis: workObj.description ?? workObj.synopsis ?? null,
          category: catObj?.name || (typeof workObj?.category === 'string' ? workObj.category : null),
          genre: genreName,
          tags: tagNames,
        })
      : undefined
    const normalizedEntry = {
      ...entry,
      storyHealth,
      author: authorObj
        ? {
            ...authorObj,
            full_name: authorObj.display_name || authorObj.full_name || authorObj.username || 'Author',
          }
        : null,
      work: workObj
        ? {
            ...workObj,
            category: categoryName,
            genre: genreName,
            tags: tagNames,
            storyHealth,
          }
        : null,
    }
    return {
      ...normalizedEntry,
      isActiveParticipant: isActiveContestParticipantEntry(normalizedEntry),
    }
  })

  const activeEntriesCount = entries.filter((e: any) => e.isActiveParticipant).length
  const totalEntriesCount = entries.length
  const boostCount = Math.max(0, Number(contest.participant_boost_count) || 0)
  const winnerWork = contest.winner_work_id
    ? await resolveContestWinnerWork(client, contest.winner_work_id, entries)
    : null
  if (winnerWork) {
    const vis = computeWinnerVisibility(contest)
    winnerWork.contestTitle = contest.title || null
    winnerWork.contestMonthLabel = vis.winnerMonthLabel
    winnerWork.winnerMonth = vis.winnerMonth
    winnerWork.visibleUntil = vis.visibleUntilIso
  }

  return {
    contest,
    entries,
    winnerWork,
    activeEntriesCount,
    totalEntriesCount,
    boostCount,
    totalContestants: activeEntriesCount + boostCount,
  }
}

/**
 * Returns ISO timestamps spanning the current UTC calendar month.
 */
function getCurrentUtcMonthWindow(now: Date = new Date()) {
  const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0))
  const endOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999))
  return {
    startIso: startOfMonth.toISOString(),
    endIso: endOfMonth.toISOString(),
  }
}

/**
 * Admin: Searches all platform stories so an admin can declare ANY story as winner,
 * even if the story was not registered in contest_entries.
 */
export async function executeSearchAdminContestWorks(
  adminToken: string,
  query = '',
  deps: ContestDependencies = {}
) {
  const verifyFn = deps.verifyAdminToken || isValidAdminToken
  if (!verifyFn(adminToken)) {
    throw new Error('Unauthorized admin access.')
  }

  const getClient = deps.createAdminClient || createAdminClient
  const client = getClient()
  const clean = String(query || '').replace(/[,()]/g, ' ').trim()

  let worksQuery = client
    .from('works')
    .select(
      'id, title, slug, cover_image_path, description, like_count, view_count, publication_status, visibility, status, created_at, category:categories(id, name), work_genres(genres(id, name)), work_tags(tags(id, name)), author:author_id(id, username, display_name)'
    )
    .order('like_count', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(25)

  if (clean.length > 0) {
    let matchedAuthorIds: string[] = []
    try {
      const { data: profileMatches } = await client
        .from('profiles')
        .select('id')
        .or(`username.ilike.%${clean}%,display_name.ilike.%${clean}%`)
        .limit(20)
      if (Array.isArray(profileMatches)) {
        matchedAuthorIds = profileMatches.map((p: any) => p.id).filter(Boolean)
      }
    } catch {}

    const orParts = [`title.ilike.%${clean}%`, `slug.ilike.%${clean}%`]
    if (matchedAuthorIds.length > 0) {
      orParts.push(`author_id.in.(${matchedAuthorIds.join(',')})`)
    }
    worksQuery = worksQuery.or(orParts.join(','))
  }

  const { data: rows, error } = await worksQuery
  if (error) {
    throw new Error(error.message)
  }

  return (rows || []).map((w: any) => {
    const catObj = Array.isArray(w.category) ? w.category[0] : w.category
    const authorObj = Array.isArray(w.author) ? w.author[0] : w.author
    const storyHealth = buildWorkStoryHealth(w, catObj?.name || null)
    return {
      id: w.id,
      title: w.title || 'Untitled Work',
      slug: w.slug || w.id,
      like_count: Number(w.like_count || 0),
      view_count: Number(w.view_count || 0),
      publication_status: w.publication_status || 'draft',
      visibility: w.visibility || 'public',
      status: w.status || 'ongoing',
      category: catObj?.name || 'Fiction',
      storyHealth,
      author: {
        id: authorObj?.id || '',
        username: authorObj?.username || 'author',
        display_name: authorObj?.display_name || authorObj?.username || 'HatchPen Author',
      },
    }
  })
}

/**
 * Admin: Updates contest configuration or selects/clears a winner (registered or any platform work).
 */
export async function executeSaveAdminContestConfig(
  adminToken: string,
  config: Partial<ContestInfo> & { winnerWorkId?: string | null },
  deps: ContestDependencies = {}
) {
  const verifyFn = deps.verifyAdminToken || isValidAdminToken
  if (!verifyFn(adminToken)) {
    throw new Error('Unauthorized admin access.')
  }

  const getClient = deps.createAdminClient || createAdminClient
  const client = getClient()

  const normalizedWinnerWorkId =
    config.winnerWorkId === null
      ? null
      : typeof config.winnerWorkId === 'string' && config.winnerWorkId.trim()
        ? config.winnerWorkId.trim()
        : undefined

  if (typeof normalizedWinnerWorkId === 'string') {
    const { data: targetWork, error: targetWorkErr } = await client
      .from('works')
      .select('id, title')
      .eq('id', normalizedWinnerWorkId)
      .maybeSingle()

    if (targetWorkErr) {
      throw new Error(targetWorkErr.message)
    }
    if (!targetWork) {
      throw new Error('Selected manuscript could not be found.')
    }
  }

  // Resolve target contest ID: either explicit UUID or active DB contest fallback
  let targetId = config.id && config.id !== 'default-monthly-contest' ? config.id : null

  if (!targetId) {
    const { data: existingActive } = await client
      .from('contests')
      .select('id, participant_boost_count')
      .or(`slug.eq.monthly-indie-contest,status.eq.active`)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (existingActive?.id) {
      targetId = existingActive.id
    }
  }

  if (targetId) {
    const now = new Date()
    const { data: existingWindow } = await client
      .from('contests')
      .select('start_date, end_date, status')
      .eq('id', targetId)
      .maybeSingle()

    const nextStatus = config.status || existingWindow?.status || 'active'
    const existingEndMs = existingWindow?.end_date ? new Date(existingWindow.end_date).getTime() : NaN
    const configEndMs = config.end_date ? new Date(config.end_date).getTime() : NaN

    let resolvedStartDate = config.start_date
    let resolvedEndDate = config.end_date

    // If saving an active contest whose existing or submitted end_date has already expired,
    // automatically roll the active window forward to the current UTC calendar month
    // so executeGetActiveContest and submission eligibility reflect the update immediately.
    if (nextStatus === 'active') {
      const hasValidFutureConfigEnd = !Number.isNaN(configEndMs) && configEndMs >= now.getTime()
      const hasExpiredConfigEnd = !Number.isNaN(configEndMs) && configEndMs < now.getTime()
      const hasExpiredExistingEnd = !Number.isNaN(existingEndMs) && existingEndMs < now.getTime()

      if (!hasValidFutureConfigEnd && (hasExpiredConfigEnd || (!config.end_date && hasExpiredExistingEnd))) {
        const monthWindow = getCurrentUtcMonthWindow(now)
        resolvedStartDate = monthWindow.startIso
        resolvedEndDate = monthWindow.endIso
      }
    }

    let winnerVisibilityUpdate: Record<string, any> = {}
    if (typeof normalizedWinnerWorkId === 'string') {
      // Determine the won contest month: if window already expired use its month; if within first 10 days of a new month use previous month; else contest window month
      let wYear = now.getUTCFullYear()
      let wMonthIdx = now.getUTCMonth()
      if (!Number.isNaN(existingEndMs) && existingEndMs < now.getTime()) {
        const d = new Date(existingEndMs)
        wYear = d.getUTCFullYear()
        wMonthIdx = d.getUTCMonth()
      } else if (now.getUTCDate() <= 10) {
        const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
        wYear = prev.getUTCFullYear()
        wMonthIdx = prev.getUTCMonth()
      } else if (existingWindow?.end_date || existingWindow?.start_date) {
        const d = new Date(existingWindow.end_date || existingWindow.start_date)
        if (!Number.isNaN(d.getTime())) {
          wYear = d.getUTCFullYear()
          wMonthIdx = d.getUTCMonth()
        }
      }
      const winnerMonth = `${wYear}-${String(wMonthIdx + 1).padStart(2, '0')}`
      const winnerVisibleUntil = new Date(
        Date.UTC(wYear, wMonthIdx + 1, 10, 23, 59, 59, 999)
      ).toISOString()
      winnerVisibilityUpdate = {
        winner_work_id: normalizedWinnerWorkId,
        winner_month: winnerMonth,
        winner_visible_until: winnerVisibleUntil,
      }
    } else if (normalizedWinnerWorkId === null) {
      winnerVisibilityUpdate = {
        winner_work_id: null,
        winner_month: null,
        winner_visible_until: null,
      }
    }

    const updatePayload: any = {
      ...(config.title ? { title: config.title } : {}),
      ...(config.theme ? { theme: config.theme } : {}),
      ...(config.category_restriction !== undefined ? { category_restriction: config.category_restriction } : {}),
      ...(config.genre !== undefined ? { genre: config.genre } : {}),
      ...(config.rules_notes !== undefined ? { rules_notes: config.rules_notes } : {}),
      ...(resolvedStartDate ? { start_date: resolvedStartDate } : {}),
      ...(resolvedEndDate ? { end_date: resolvedEndDate } : {}),
      ...(config.prize_inr ? { prize_inr: config.prize_inr } : {}),
      ...(config.status ? { status: config.status } : {}),
      ...(config.participant_boost_count !== undefined
        ? { participant_boost_count: Math.max(0, Number(config.participant_boost_count) || 0) }
        : {}),
      ...winnerVisibilityUpdate,
      updated_at: now.toISOString(),
    }
    const { error } = await client.from('contests').update(updatePayload).eq('id', targetId)
    if (error) throw new Error(error.message)

    // Keep contest_entries statuses tidy when entries exist, without requiring winner to be registered
    if (normalizedWinnerWorkId !== undefined) {
      try {
        await client
          .from('contest_entries')
          .update({ status: 'accepted' })
          .eq('contest_id', targetId)
          .eq('status', 'winner')

        if (typeof normalizedWinnerWorkId === 'string') {
          await client
            .from('contest_entries')
            .update({ status: 'winner' })
            .eq('contest_id', targetId)
            .eq('work_id', normalizedWinnerWorkId)
        }
      } catch {}
    }

    clearContestCaches()
    void import('./works.ts').then((m) => m.invalidateAllWorkCaches?.()).catch(() => {})
    return { success: true, contestId: targetId }
  }

  // Create new contest defaulting to active current calendar month window
  const monthWindow = getCurrentUtcMonthWindow()
  const { data, error } = await client.from('contests').insert({
    title: config.title || `The HatchPen Indie Writer Contest — ₹${(config.prize_inr || 2000).toLocaleString()} Cash Prize`,
    slug: config.slug || 'monthly-indie-contest',
    contest_type: config.contest_type || 'monthly',
    theme: config.theme || 'Open Theme',
    category_restriction: config.category_restriction === undefined ? null : config.category_restriction,
    genre: config.genre || 'All Genres',
    rules_notes: config.rules_notes ?? null,
    prize_inr: config.prize_inr || 2000,
    participant_boost_count: Math.max(0, Number(config.participant_boost_count) || 0),
    start_date: config.start_date || monthWindow.startIso,
    end_date: config.end_date || monthWindow.endIso,
    status: config.status || 'active',
  }).select().single()

  if (error) throw new Error(error.message)
  clearContestCaches()
  return { success: true, contestId: data.id }
}

// ==============================================================================
// Server Functions (TanStack Start RPC Endpoints)
// ==============================================================================

export const getActiveContestServerFn = createServerFn({ method: 'GET' })
  .validator((slug?: string) => String(slug || 'monthly-indie-contest'))
  .handler(async ({ data }) => {
    return await executeGetActiveContest(data)
  })

export const submitContestEntryServerFn = createServerFn({ method: 'POST' })
  .validator((payload: SubmitContestEntryPayload) => payload)
  .handler(async ({ data }) => {
    return await executeSubmitContestEntry(data)
  })

export const getEligibleUserWorksForContestServerFn = createServerFn({ method: 'GET' })
  .validator((contestId: string) => String(contestId || ''))
  .handler(async ({ data }) => {
    return await executeGetEligibleUserWorksForContest(data)
  })

export const getWriterContestStatusServerFn = createServerFn({ method: 'GET' })
  .handler(async () => {
    return await executeGetWriterContestStatus()
  })

export const getAdminContestOverviewServerFn = createServerFn({ method: 'POST' })
  .validator((data: { adminToken: string }) => data)
  .handler(async ({ data }) => {
    return await executeGetAdminContestOverview(data.adminToken)
  })

export const saveAdminContestConfigServerFn = createServerFn({ method: 'POST' })
  .validator((data: { adminToken: string; config: any }) => data)
  .handler(async ({ data }) => {
    return await executeSaveAdminContestConfig(data.adminToken, data.config)
  })

export const searchAdminContestWorksServerFn = createServerFn({ method: 'POST' })
  .validator((data: { adminToken: string; query?: string }) => data)
  .handler(async ({ data }) => {
    return await executeSearchAdminContestWorks(data.adminToken, data.query || '')
  })
