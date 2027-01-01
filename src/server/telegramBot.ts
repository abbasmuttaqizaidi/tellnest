import { escapeTelegramHtml } from '../lib/telegram.ts'
import { createAdminClient } from '../lib/supabase/server.ts'
import { formatRelativeTimestamp } from '../lib/utils.ts'

export type StoryMetricField = 'view_count' | 'impression_count' | 'save_count' | 'like_count'

export interface StoryMetricAdjustment {
  metric: 'views' | 'impressions' | 'saves' | 'likes'
  field: StoryMetricField
  mode: 'delta' | 'set'
  value: number
}

export interface TelegramBotMenuCommand {
  command: string
  description: string
}

/**
 * Canonical list of Telegram left-side menu commands (registered via Bot API `setMyCommands`).
 * Note: Telegram only allows lowercase a-z, 0-9, and underscores in menu command names.
 */
export const TELEGRAM_BOT_MENU_COMMANDS: TelegramBotMenuCommand[] = [
  { command: 'hatchpen_comm', description: 'Show all HatchPen admin commands & examples' },
  { command: 'story_metrics', description: 'Get story views, impressions, likes & saves' },
  { command: 'update_metrics', description: 'Add, subtract, or set story views/impressions/saves/likes' },
  { command: 'total_users', description: 'Show total Prod/Staging/Mock users & stories' },
  { command: 'users_details', description: 'List latest Prod users with emails & activity' },
  { command: 'user_lookup', description: 'Search a user by name, handle, or email' },
  { command: 'contestants', description: 'List active contest contestants & their works' },
  { command: 'contest_add', description: 'Increase active contest participant count' },
]

export type ParsedTelegramCommand =
  | { type: 'help' }
  | { type: 'total_users' }
  | { type: 'users_details' }
  | { type: 'story_metrics'; query: string }
  | { type: 'user_lookup'; query: string }
  | { type: 'contestants' }
  | { type: 'increase_participants'; delta: number }
  | { type: 'update_metrics'; query: string; adjustments: StoryMetricAdjustment[] }

const METRIC_ALIAS_MAP: Record<string, { metric: StoryMetricAdjustment['metric']; field: StoryMetricField }> = {
  view: { metric: 'views', field: 'view_count' },
  views: { metric: 'views', field: 'view_count' },
  impression: { metric: 'impressions', field: 'impression_count' },
  impressions: { metric: 'impressions', field: 'impression_count' },
  imp: { metric: 'impressions', field: 'impression_count' },
  imps: { metric: 'impressions', field: 'impression_count' },
  save: { metric: 'saves', field: 'save_count' },
  saves: { metric: 'saves', field: 'save_count' },
  bookmark: { metric: 'saves', field: 'save_count' },
  bookmarks: { metric: 'saves', field: 'save_count' },
  like: { metric: 'likes', field: 'like_count' },
  likes: { metric: 'likes', field: 'like_count' },
  heart: { metric: 'likes', field: 'like_count' },
  hearts: { metric: 'likes', field: 'like_count' },
}

function parseStoryMetricAdjustments(rawArgs: string): { query: string; adjustments: StoryMetricAdjustment[] } {
  let remaining = rawArgs.trim()
  const parsedAdjustments: StoryMetricAdjustment[] = []
  const tailPattern = /(?:^|\s)(views?|impressions?|imps?|saves?|bookmarks?|likes?|hearts?)\s*([+-=])?(\d+)$/i

  while (remaining) {
    const match = remaining.match(tailPattern)
    if (!match) break
    const alias = match[1].toLowerCase()
    const op = match[2] || '='
    const num = Number.parseInt(match[3], 10)
    const mapping = METRIC_ALIAS_MAP[alias]
    if (!mapping || !Number.isFinite(num)) break

    parsedAdjustments.push({
      metric: mapping.metric,
      field: mapping.field,
      mode: op === '+' || op === '-' ? 'delta' : 'set',
      value: op === '-' ? -num : num,
    })

    remaining = remaining.slice(0, match.index ?? 0).trim()
  }

  return {
    query: remaining.replace(/[,:;]+$/, '').trim(),
    adjustments: parsedAdjustments.reverse(),
  }
}

/**
 * Parses incoming Telegram messages strictly by explicit command syntax.
 * Supports both left-menu slash commands (`/story_metrics ...`, `/update_metrics ...`)
 * and classic shorthand (`<story>-metrics`, `<name>-user`).
 */
export function parseTelegramCommand(rawText: string | null | undefined): ParsedTelegramCommand | null {
  const trimmed = String(rawText || '').trim()
  if (!trimmed) return null

  // Strip optional Telegram bot mention suffix (e.g. `/cmd@hatchpen_bots args` or `/cmd args@hatchpen_bots`)
  // while preserving email addresses like `user@gmail.com` (which contain a dot after `@`).
  const withoutMention = trimmed
    .replace(/^(\/[a-z0-9_-]+|[a-z0-9_-]+)@[a-z0-9_]+(?=\s|$)/i, '$1')
    .replace(/@[a-z0-9_]+$/i, '')
    .trim()
  const lower = withoutMention.toLowerCase()

  if (
    lower === 'hatchpen-comm' ||
    lower === '/hatchpen-comm' ||
    lower === '/hatchpen_comm' ||
    lower === '/commands' ||
    lower === '/help' ||
    lower === '/start'
  ) {
    return { type: 'help' }
  }

  if (
    lower === 'total-users' ||
    lower === '/total-users' ||
    lower === '/total_users' ||
    lower === 'users-total'
  ) {
    return { type: 'total_users' }
  }

  if (
    lower === 'users-details' ||
    lower === '/users-details' ||
    lower === '/users_details' ||
    lower === 'users-list' ||
    lower === 'prod-users'
  ) {
    return { type: 'users_details' }
  }

  if (
    lower === 'contestants' ||
    lower === '/contestants' ||
    lower === 'contest-entries' ||
    lower === '/contest-entries' ||
    lower === 'contest_entries' ||
    lower === '/contest_entries' ||
    lower === 'contest-works' ||
    lower === '/contest-works' ||
    lower === 'contest_works' ||
    lower === '/contest_works' ||
    lower === 'contestants-works' ||
    lower === '/contestants-works'
  ) {
    return { type: 'contestants' }
  }

  const normalizedLeading = withoutMention.replace(/^\/+/, '').trim()

  const updateMetricsMatch = normalizedLeading.match(
    /^(?:update[-_ ]?metrics|set[-_ ]?metrics|edit[-_ ]?metrics|metrics?[-_ ]?update|adjust[-_ ]?metrics)(?:\s+([\s\S]+))?$/i
  )
  if (updateMetricsMatch) {
    const rawArgs = (updateMetricsMatch[1] || '').trim()
    if (!rawArgs) {
      return { type: 'update_metrics', query: '', adjustments: [] }
    }
    const { query, adjustments } = parseStoryMetricAdjustments(rawArgs)
    return { type: 'update_metrics', query, adjustments }
  }

  const storyMetricsSlashMatch = normalizedLeading.match(/^story[-_ ]metrics(?:\s+([\s\S]+))?$/i)
  if (storyMetricsSlashMatch) {
    return {
      type: 'story_metrics',
      query: (storyMetricsSlashMatch[1] || '').trim(),
    }
  }

  const userLookupSlashMatch = normalizedLeading.match(/^user[-_ ]lookup(?:\s+([\s\S]+))?$/i)
  if (userLookupSlashMatch) {
    return {
      type: 'user_lookup',
      query: (userLookupSlashMatch[1] || '').trim(),
    }
  }

  const increaseMatch = normalizedLeading.match(
    /^(?:contest[-_ ]?add|add[-_ ]?participants|participants[-_ ]?add|increase[-_ ]?participants|contest[-_ ]?boost)(?:\s+([+-]?\d+))?$/i
  )
  if (increaseMatch) {
    const parsedDelta = increaseMatch[1] ? Number.parseInt(increaseMatch[1], 10) : NaN
    return {
      type: 'increase_participants',
      delta: Number.isFinite(parsedDelta) ? parsedDelta : 0,
    }
  }

  const metricsMatch = normalizedLeading.match(/^(.+?)-metrics$/i)
  if (metricsMatch && metricsMatch[1]?.trim()) {
    return {
      type: 'story_metrics',
      query: metricsMatch[1].trim(),
    }
  }

  const userMatch = normalizedLeading.match(/^(.+?)-user$/i)
  if (userMatch && userMatch[1]?.trim()) {
    return {
      type: 'user_lookup',
      query: userMatch[1].trim(),
    }
  }

  return null
}

function buildUpdateMetricsUsageMessage(): string {
  return [
    '✏️ <b>Update Story Metrics Usage</b>',
    '',
    '<code>/update_metrics &lt;story-name-or-slug&gt; &lt;metric&gt; &lt;+N | -N | =N&gt;</code>',
    '',
    '• <b>Metrics:</b> <code>views</code>, <code>impressions</code>, <code>saves</code>, <code>likes</code>',
    '• <b>Modes:</b> <code>+N</code> add · <code>-N</code> subtract · <code>=N</code> set exact',
    '',
    '<b>Examples:</b>',
    '• <code>/update_metrics apartment-407 views +50</code>',
    '• <code>/update_metrics mahira unbecoming likes -5</code>',
    '• <code>/update_metrics apartment-407 views +20 likes +5 saves +2 impressions +100</code>',
    '• <code>/update_metrics apartment-407 saves =40</code>',
  ].join('\n')
}

function buildHelpMessage(): string {
  return [
    '🛠 <b>HatchPen Admin Bot Commands</b>',
    '',
    '1. <code>/hatchpen_comm</code>',
    '   Show all available bot commands.',
    '',
    '2. <code>/story_metrics &lt;story-name&gt;</code> <i>(or <code>&lt;story&gt;-metrics</code>)</i>',
    '   Get Views, Impressions, Likes, Saves, Comments &amp; Chapters for a story.',
    '   <i>Example:</i> <code>/story_metrics apartment-407</code>',
    '',
    '3. <code>/update_metrics &lt;story&gt; &lt;metric&gt; &lt;+N|-N|=N&gt;</code>',
    '   Increase, decrease, or set Views, Impressions, Saves &amp; Likes.',
    '   <i>Example:</i> <code>/update_metrics apartment-407 views +50 likes -2</code>',
    '',
    '4. <code>/total_users</code>',
    '   Total users breakdown (Prod, Staging, Mock, Online/Today, Stories).',
    '',
    '5. <code>/users_details</code>',
    '   List latest Prod users with name, @username, email &amp; activity.',
    '',
    '6. <code>/user_lookup &lt;name-or-email&gt;</code> <i>(or <code>&lt;name&gt;-user</code>)</i>',
    '   Search specific user details &amp; their published stories.',
    '   <i>Example:</i> <code>/user_lookup shreya</code>',
    '',
    '7. <code>/contestants</code> <i>(or <code>contest-works</code>)</i>',
    '   Show all registered contestants, their works, likes &amp; status for the active contest.',
    '',
    '8. <code>/contest_add &lt;count&gt;</code> <i>(or <code>contest-add &lt;count&gt;</code>)</i>',
    '   Increase the displayed participant count for the active contest.',
    '   <i>Example:</i> <code>/contest_add 5</code>',
  ].join('\n')
}

async function fetchClerkUsersByKey(fetchImpl: typeof fetch, secretKey: string): Promise<{ ok: boolean; users: any[] }> {
  const users: any[] = []
  const pageSize = 100
  let anyOk = false

  for (let page = 0; page < 10; page++) {
    try {
      const res = await fetchImpl(
        `https://api.clerk.com/v1/users?limit=${pageSize}&offset=${page * pageSize}&order_by=-created_at`,
        {
          headers: {
            Authorization: `Bearer ${secretKey}`,
            'Content-Type': 'application/json',
          },
          signal:
            typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
              ? AbortSignal.timeout(4500)
              : undefined,
        }
      )
      if (!res.ok) break
      anyOk = true
      const batch = await res.json()
      if (!Array.isArray(batch) || batch.length === 0) break
      users.push(...batch)
      if (batch.length < pageSize) break
    } catch {
      break
    }
  }

  return { ok: anyOk, users }
}

async function handleStoryMetricsCommand(admin: any, rawQuery: string): Promise<string> {
  const cleanQuery = rawQuery.replace(/\s+/g, ' ').trim()
  const spacedPattern = cleanQuery.replace(/[-_]+/g, ' ').replace(/[%_,]/g, ' ').trim()
  const slugPattern = cleanQuery
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

  const orClauses = [`title.ilike.%${spacedPattern || cleanQuery}%`]
  if (slugPattern) {
    orClauses.push(`slug.ilike.%${slugPattern}%`)
  }

  const { data: rows, error } = await admin
    .from('works')
    .select(
      'id, title, slug, status, visibility, publication_status, chapter_count, word_count, view_count, impression_count, like_count, save_count, comment_count, published_at, profiles:author_id(display_name, username)'
    )
    .or(orClauses.join(','))
    .order('view_count', { ascending: false })
    .limit(5)

  if (error) {
    return `❌ Story metrics fetch failed: ${escapeTelegramHtml(error.message)}`
  }

  if (!Array.isArray(rows) || rows.length === 0) {
    return `❌ Koi story nahi mili <code>${escapeTelegramHtml(cleanQuery)}</code> naam se.`
  }

  // Prefer exact title or slug matches first
  const sorted = [...rows].sort((a: any, b: any) => {
    const aExact =
      String(a.title || '').toLowerCase() === spacedPattern.toLowerCase() ||
      String(a.slug || '').toLowerCase() === slugPattern
    const bExact =
      String(b.title || '').toLowerCase() === spacedPattern.toLowerCase() ||
      String(b.slug || '').toLowerCase() === slugPattern
    if (aExact !== bExact) return aExact ? -1 : 1
    return Number(b.view_count || 0) - Number(a.view_count || 0)
  })

  const topMatches = sorted.slice(0, 3)
  const blocks = topMatches.map((w: any) => {
    const title = escapeTelegramHtml(w.title || 'Untitled')
    const authorName = escapeTelegramHtml(w.profiles?.display_name || 'HatchPen Author')
    const authorHandle = w.profiles?.username ? ` (@${escapeTelegramHtml(w.profiles.username)})` : ''
    const statusLabel = `${escapeTelegramHtml(w.publication_status || 'draft')} · ${escapeTelegramHtml(w.visibility || 'private')}`
    const views = Number(w.view_count || 0).toLocaleString('en-IN')
    const impressions = Number(w.impression_count || 0).toLocaleString('en-IN')
    const likes = Number(w.like_count || 0).toLocaleString('en-IN')
    const saves = Number(w.save_count || 0).toLocaleString('en-IN')
    const comments = Number(w.comment_count || 0).toLocaleString('en-IN')
    const chapters = Number(w.chapter_count || 0)
    const words = Number(w.word_count || 0).toLocaleString('en-IN')
    const handle = w.slug || w.id
    const link = `https://hatchpen.com/works/${encodeURIComponent(handle)}`

    return [
      `📊 <b>${title}</b>`,
      `• <b>Author:</b> ${authorName}${authorHandle}`,
      `• <b>Status:</b> ${statusLabel}`,
      `• <b>Views:</b> ${views}  |  <b>Impressions:</b> ${impressions}`,
      `• <b>Likes:</b> ${likes}  |  <b>Saves:</b> ${saves}  |  <b>Comments:</b> ${comments}`,
      `• <b>Chapters:</b> ${chapters}  |  <b>Words:</b> ${words}`,
      `• <b>Link:</b> ${escapeTelegramHtml(link)}`,
    ].join('\n')
  })

  return blocks.join('\n\n')
}

async function resolveUsersSnapshot(admin: any, env: Record<string, string | undefined>, fetchImpl: typeof fetch) {
  const [{ data: profiles }, { data: works }] = await Promise.all([
    admin.from('profiles').select('id, clerk_user_id, username, display_name, is_mock, account_status, created_at, last_seen_at, onboarding_completed'),
    admin.from('works').select('id, author_id, title, slug, publication_status, visibility, view_count, impression_count, like_count'),
  ])

  const liveKey = [env.CLERK_SECRET_KEY, env.CLERK_LIVE_SECRET_KEY].find((k) => k && k.startsWith('sk_live_')) || ''
  const testKey = [env.CLERK_SECRET_KEY, env.CLERK_TEST_SECRET_KEY, env.CLERK_STAGING_SECRET_KEY].find((k) => k && k.startsWith('sk_test_')) || ''

  const [liveRes, testRes] = await Promise.all([
    liveKey ? fetchClerkUsersByKey(fetchImpl, liveKey) : Promise.resolve({ ok: false, users: [] }),
    testKey ? fetchClerkUsersByKey(fetchImpl, testKey) : Promise.resolve({ ok: false, users: [] }),
  ])

  const clerkById = new Map<string, { env: 'production' | 'staging'; email: string | null; lastSignInAt: string | null }>()
  for (const u of liveRes.users) {
    if (!u?.id) continue
    const primary = Array.isArray(u.email_addresses)
      ? u.email_addresses.find((e: any) => e.id === u.primary_email_address_id) || u.email_addresses[0]
      : null
    clerkById.set(u.id, {
      env: 'production',
      email: primary?.email_address || null,
      lastSignInAt: u.last_sign_in_at ? new Date(u.last_sign_in_at).toISOString() : null,
    })
  }
  for (const u of testRes.users) {
    if (!u?.id || clerkById.has(u.id)) continue
    const primary = Array.isArray(u.email_addresses)
      ? u.email_addresses.find((e: any) => e.id === u.primary_email_address_id) || u.email_addresses[0]
      : null
    clerkById.set(u.id, {
      env: 'staging',
      email: primary?.email_address || null,
      lastSignInAt: u.last_sign_in_at ? new Date(u.last_sign_in_at).toISOString() : null,
    })
  }

  const allProfiles = Array.isArray(profiles) ? profiles : []
  const allWorks = Array.isArray(works) ? works : []

  const classified = allProfiles.map((p: any) => {
    const isMock = Boolean(p.is_mock) || !String(p.clerk_user_id || '').startsWith('user_')
    const clerkMeta = p.clerk_user_id ? clerkById.get(p.clerk_user_id) : null
    let userEnv: 'production' | 'staging' | 'mock' | 'unknown' = 'unknown'
    if (isMock) {
      userEnv = 'mock'
    } else if (clerkMeta) {
      userEnv = clerkMeta.env
    } else if (liveRes.ok && !testRes.ok) {
      userEnv = 'staging'
    } else if (testRes.ok && !liveRes.ok) {
      userEnv = 'production'
    }

    const userWorks = allWorks.filter((w: any) => w.author_id === p.id)
    return {
      profileId: p.id,
      clerkId: p.clerk_user_id,
      displayName: p.display_name || p.username || 'HatchPen Author',
      username: p.username || 'user',
      email: clerkMeta?.email || null,
      lastSignInAt: clerkMeta?.lastSignInAt || null,
      lastSeenAt: p.last_seen_at || null,
      createdAt: p.created_at,
      accountStatus: p.account_status || 'active',
      onboardingCompleted: Boolean(p.onboarding_completed),
      userEnv,
      isMock,
      works: userWorks,
    }
  })

  return { classified, allWorks }
}

async function handleTotalUsersCommand(admin: any, env: Record<string, string | undefined>, fetchImpl: typeof fetch): Promise<string> {
  const { classified, allWorks } = await resolveUsersSnapshot(admin, env, fetchImpl)
  const prodUsers = classified.filter((u) => u.userEnv === 'production')
  const stagingUsers = classified.filter((u) => u.userEnv === 'staging')
  const mockUsers = classified.filter((u) => u.userEnv === 'mock')
  const realUsers = classified.filter((u) => !u.isMock)

  const nowMs = Date.now()
  const online5m = realUsers.filter((u) => u.lastSeenAt && nowMs - new Date(u.lastSeenAt).getTime() <= 5 * 60_000).length
  const active24h = realUsers.filter((u) => {
    const seen = u.lastSeenAt ? new Date(u.lastSeenAt).getTime() : 0
    const login = u.lastSignInAt ? new Date(u.lastSignInAt).getTime() : 0
    return Math.max(seen, login) > nowMs - 24 * 60 * 60_000
  }).length

  const publishedStories = allWorks.filter((w: any) => w.publication_status === 'published' && w.visibility === 'public').length

  return [
    '👥 <b>HatchPen Users Summary</b>',
    `• <b>Prod Users:</b> ${prodUsers.length}`,
    `• <b>Staging Users:</b> ${stagingUsers.length}`,
    `• <b>Total Real Users:</b> ${realUsers.length}`,
    `• <b>Mock Personas:</b> ${mockUsers.length}`,
    `• <b>Total Profiles:</b> ${classified.length}`,
    '',
    `🟢 <b>Online (5m):</b> ${online5m}  |  <b>Active (24h):</b> ${active24h}`,
    `📚 <b>Stories:</b> ${publishedStories} published / ${allWorks.length} total`,
  ].join('\n')
}

async function handleUsersDetailsCommand(admin: any, env: Record<string, string | undefined>, fetchImpl: typeof fetch): Promise<string> {
  const { classified } = await resolveUsersSnapshot(admin, env, fetchImpl)
  const prodUsers = classified
    .filter((u) => u.userEnv === 'production')
    .sort((a, b) => {
      const aTs = new Date(a.lastSignInAt || a.lastSeenAt || a.createdAt || 0).getTime()
      const bTs = new Date(b.lastSignInAt || b.lastSeenAt || b.createdAt || 0).getTime()
      return bTs - aTs
    })

  const fallbackReal = prodUsers.length > 0 ? prodUsers : classified.filter((u) => !u.isMock)
  const slice = fallbackReal.slice(0, 15)

  if (slice.length === 0) {
    return '❌ Koi registered user nahi mila.'
  }

  const lines = [
    `👤 <b>Prod Users (${slice.length} of ${fallbackReal.length})</b>`,
    '',
  ]

  slice.forEach((u, idx) => {
    const name = escapeTelegramHtml(u.displayName)
    const handle = escapeTelegramHtml(u.username)
    const email = u.email ? escapeTelegramHtml(u.email) : 'No email in current Clerk env'
    const lastSeen = u.lastSignInAt
      ? `Login ${escapeTelegramHtml(formatRelativeTimestamp(u.lastSignInAt))}`
      : u.lastSeenAt
        ? `Seen ${escapeTelegramHtml(formatRelativeTimestamp(u.lastSeenAt))}`
        : 'Never active'
    const worksCount = u.works.length
    lines.push(`${idx + 1}. <b>${name}</b> (@${handle})`)
    lines.push(`   ${email} · ${lastSeen} · ${worksCount} ${worksCount === 1 ? 'story' : 'stories'}`)
  })

  if (fallbackReal.length > slice.length) {
    lines.push('')
    lines.push('<i>Specific user dekhne ke liye bhejo:</i> <code>&lt;name&gt;-user</code>')
  }

  return lines.join('\n')
}

async function handleUserLookupCommand(
  admin: any,
  rawQuery: string,
  env: Record<string, string | undefined>,
  fetchImpl: typeof fetch
): Promise<string> {
  const q = rawQuery.replace(/^@/, '').toLowerCase().trim()
  const { classified } = await resolveUsersSnapshot(admin, env, fetchImpl)

  const matches = classified
    .filter((u) => {
      return (
        String(u.displayName || '').toLowerCase().includes(q) ||
        String(u.username || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q) ||
        String(u.clerkId || '').toLowerCase().includes(q)
      )
    })
    .slice(0, 3)

  if (matches.length === 0) {
    return `❌ Koi user nahi mila <code>${escapeTelegramHtml(rawQuery)}</code> ke liye.`
  }

  return matches
    .map((u) => {
      const joined = u.createdAt ? new Date(u.createdAt).toLocaleDateString('en-IN') : '—'
      const lastLogin = u.lastSignInAt ? formatRelativeTimestamp(u.lastSignInAt) : 'Never'
      const lastSeen = u.lastSeenAt ? formatRelativeTimestamp(u.lastSeenAt) : 'Never'
      const publishedCount = u.works.filter((w: any) => w.publication_status === 'published').length
      const totalViews = u.works.reduce((sum: number, w: any) => sum + Number(w.view_count || 0), 0)

      return [
        `👤 <b>${escapeTelegramHtml(u.displayName)}</b> (@${escapeTelegramHtml(u.username)})`,
        `• <b>Env:</b> ${escapeTelegramHtml(u.userEnv)}  |  <b>Status:</b> ${escapeTelegramHtml(u.accountStatus)}`,
        `• <b>Email:</b> ${escapeTelegramHtml(u.email || 'Not in active Clerk key')}`,
        `• <b>Clerk ID:</b> <code>${escapeTelegramHtml(u.clerkId)}</code>`,
        `• <b>Joined:</b> ${escapeTelegramHtml(joined)}  |  <b>Onboarding:</b> ${u.onboardingCompleted ? 'Done' : 'Pending'}`,
        `• <b>Last Login:</b> ${escapeTelegramHtml(lastLogin)}  |  <b>Last Seen:</b> ${escapeTelegramHtml(lastSeen)}`,
        `• <b>Stories:</b> ${publishedCount} published / ${u.works.length} total (${totalViews.toLocaleString('en-IN')} views)`,
      ].join('\n')
    })
    .join('\n\n')
}

function isLiveContestEntry(entry: any): boolean {
  const work = Array.isArray(entry?.work) ? entry.work[0] : entry?.work || entry?.works
  if (!work) return false
  const status = String(entry?.status || '').toLowerCase()
  if (status !== 'accepted' && status !== 'winner') return false
  return (
    String(work.visibility || '').toLowerCase() === 'public' &&
    String(work.publication_status || '').toLowerCase() === 'published'
  )
}

async function resolveTargetContest(admin: any): Promise<any | null> {
  const { data: active } = await admin
    .from('contests')
    .select('id, title, status, participant_boost_count')
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (active) return active

  const { data: latest } = await admin
    .from('contests')
    .select('id, title, status, participant_boost_count')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  return latest || null
}

async function handleContestantsCommand(admin: any): Promise<string> {
  const contest = await resolveTargetContest(admin)
  if (!contest) {
    return '❌ Koi active contest nahi mila.'
  }

  const { data: rawEntries, error } = await admin
    .from('contest_entries')
    .select(
      'id, work_id, author_id, status, submitted_at, author:author_id(id, username, display_name), work:work_id(id, title, slug, like_count, view_count, publication_status, visibility, category:categories(id, name))'
    )
    .eq('contest_id', contest.id)
    .order('submitted_at', { ascending: false })

  if (error) {
    return `❌ Contestants fetch failed: ${escapeTelegramHtml(error.message)}`
  }

  const entries = (Array.isArray(rawEntries) ? rawEntries : []).map((entry: any) => {
    const author = Array.isArray(entry.author) ? entry.author[0] : entry.author
    const work = Array.isArray(entry.work) ? entry.work[0] : entry.work
    const catObj = work?.category ? (Array.isArray(work.category) ? work.category[0] : work.category) : null
    return {
      ...entry,
      author,
      work,
      categoryName: catObj?.name || 'Fiction',
      isActive: isLiveContestEntry(entry),
    }
  })

  entries.sort((a: any, b: any) => Number(b.work?.like_count || 0) - Number(a.work?.like_count || 0))

  const activeCount = entries.filter((e: any) => e.isActive).length
  const boostCount = Math.max(0, Number(contest.participant_boost_count) || 0)
  const displayedTotal = activeCount + boostCount

  const headerLines = [
    `🏆 <b>Contestants — ${escapeTelegramHtml(contest.title || 'Active Contest')}</b>`,
    `• <b>Registered Entries:</b> ${entries.length} (${activeCount} active/public)`,
    `• <b>Boost Count:</b> +${boostCount}  |  <b>Displayed Total:</b> ${displayedTotal}`,
    '',
  ]

  if (entries.length === 0) {
    headerLines.push('Abhi tak is contest mein koi story register nahi hui hai.')
    headerLines.push('')
    headerLines.push('<i>Participants badhane ke liye bhejo:</i> <code>contest-add 5</code>')
    return headerLines.join('\n')
  }

  const MAX_TELEGRAM_CHARS = 3700
  const blocks: string[] = []
  let currentLength = headerLines.join('\n').length
  let shownCount = 0

  for (let i = 0; i < entries.length; i++) {
    const item = entries[i]
    const authorName = escapeTelegramHtml(
      item.author?.display_name || item.author?.username || 'HatchPen Author'
    )
    const authorHandle = item.author?.username ? ` (@${escapeTelegramHtml(item.author.username)})` : ''
    const title = escapeTelegramHtml(item.work?.title || 'Untitled Story')
    const likes = Number(item.work?.like_count || 0).toLocaleString('en-IN')
    const views = Number(item.work?.view_count || 0).toLocaleString('en-IN')
    const statusBadge = item.status === 'winner'
      ? '🏆 winner'
      : item.isActive
        ? escapeTelegramHtml(item.status || 'accepted')
        : `${escapeTelegramHtml(item.status || 'pending')} · ${escapeTelegramHtml(item.work?.publication_status || 'draft')}`
    const handle = item.work?.slug || item.work_id
    const link = handle ? `https://hatchpen.com/works/${encodeURIComponent(handle)}` : ''

    const block = [
      `${i + 1}. <b>${title}</b>`,
      `   👤 ${authorName}${authorHandle} · <i>${escapeTelegramHtml(item.categoryName)}</i>`,
      `   ❤️ ${likes} likes · 👁 ${views} views · [${statusBadge}]`,
      ...(link ? [`   🔗 ${escapeTelegramHtml(link)}`] : []),
    ].join('\n')

    if (currentLength + block.length + 120 > MAX_TELEGRAM_CHARS) {
      break
    }
    blocks.push(block)
    currentLength += block.length + 2
    shownCount++
  }

  const footer: string[] = []
  if (entries.length > shownCount) {
    footer.push('', `<i>…and ${entries.length - shownCount} more entries in Admin Panel.</i>`)
  }
  footer.push('', '<i>Participants badhane ke liye bhejo:</i> <code>contest-add 5</code>')

  return [...headerLines, blocks.join('\n\n'), ...footer].join('\n')
}

async function handleIncreaseParticipantsCommand(admin: any, delta: number): Promise<string> {
  if (!Number.isInteger(delta) || delta < 1 || delta > 10000) {
    return [
      '❌ Positive participant count chahiye (1 se 10000 ke beech).',
      '<i>Example:</i> <code>contest-add 5</code> ya <code>increase-participants 10</code>',
    ].join('\n')
  }

  const contest = await resolveTargetContest(admin)
  if (!contest) {
    return '❌ Koi active contest nahi mila.'
  }

  const { data: rawEntries } = await admin
    .from('contest_entries')
    .select('id, status, work:work_id(publication_status, visibility)')
    .eq('contest_id', contest.id)

  const activeEntriesCount = (Array.isArray(rawEntries) ? rawEntries : []).filter((e: any) =>
    isLiveContestEntry(e)
  ).length

  const prevBoost = Math.max(0, Number(contest.participant_boost_count) || 0)
  const nextBoost = prevBoost + delta

  const { error } = await admin
    .from('contests')
    .update({
      participant_boost_count: nextBoost,
      updated_at: new Date().toISOString(),
    })
    .eq('id', contest.id)

  if (error) {
    return `❌ Participants update failed: ${escapeTelegramHtml(error.message)}`
  }

  try {
    const contestsMod = await import('./contests.ts')
    contestsMod.clearContestCaches?.()
  } catch {}

  const prevTotal = activeEntriesCount + prevBoost
  const nextTotal = activeEntriesCount + nextBoost

  return [
    '✅ <b>Contest Participants Increased</b>',
    `• <b>Contest:</b> ${escapeTelegramHtml(contest.title || 'Active Contest')}`,
    `• <b>Added:</b> +${delta}`,
    `• <b>Boost Count:</b> ${prevBoost} → <b>${nextBoost}</b>`,
    `• <b>Real Active Entries:</b> ${activeEntriesCount}`,
    `• <b>Displayed Total:</b> ${prevTotal} → <b>${nextTotal}</b>`,
  ].join('\n')
}

async function handleUpdateMetricsCommand(
  admin: any,
  rawQuery: string,
  adjustments: StoryMetricAdjustment[]
): Promise<string> {
  const cleanQuery = rawQuery.replace(/\s+/g, ' ').trim()
  if (!cleanQuery || !Array.isArray(adjustments) || adjustments.length === 0) {
    return buildUpdateMetricsUsageMessage()
  }

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanQuery)
  const spacedPattern = cleanQuery.replace(/[-_]+/g, ' ').replace(/[%_,]/g, ' ').trim()
  const slugPattern = cleanQuery
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

  const orClauses: string[] = []
  if (isUuid) {
    orClauses.push(`id.eq.${cleanQuery}`)
  }
  orClauses.push(`title.ilike.%${spacedPattern || cleanQuery}%`)
  if (slugPattern) {
    orClauses.push(`slug.ilike.%${slugPattern}%`)
  }

  const { data: rows, error: findErr } = await admin
    .from('works')
    .select('id, title, slug, view_count, impression_count, save_count, like_count, profiles:author_id(display_name, username)')
    .or(orClauses.join(','))
    .order('view_count', { ascending: false })
    .limit(5)

  if (findErr) {
    return `❌ Story lookup failed: ${escapeTelegramHtml(findErr.message)}`
  }
  if (!Array.isArray(rows) || rows.length === 0) {
    return `❌ Koi story nahi mili <code>${escapeTelegramHtml(cleanQuery)}</code> naam se.`
  }

  // Prefer exact ID, exact title, or exact slug match first
  const sorted = [...rows].sort((a: any, b: any) => {
    const aExact =
      a.id === cleanQuery ||
      String(a.title || '').toLowerCase() === spacedPattern.toLowerCase() ||
      String(a.slug || '').toLowerCase() === slugPattern
    const bExact =
      b.id === cleanQuery ||
      String(b.title || '').toLowerCase() === spacedPattern.toLowerCase() ||
      String(b.slug || '').toLowerCase() === slugPattern
    if (aExact !== bExact) return aExact ? -1 : 1
    return Number(b.view_count || 0) - Number(a.view_count || 0)
  })

  const target = sorted[0]
  const nextValues: Record<StoryMetricField, number> = {
    view_count: Math.max(0, Number(target.view_count || 0)),
    impression_count: Math.max(0, Number(target.impression_count || 0)),
    save_count: Math.max(0, Number(target.save_count || 0)),
    like_count: Math.max(0, Number(target.like_count || 0)),
  }
  const previousSnapshot: Record<string, number> = {}
  const updatePayload: Partial<Record<StoryMetricField, number>> = {}
  const changedFields = new Set<StoryMetricField>()

  for (const adj of adjustments) {
    if (!(adj.field in previousSnapshot)) {
      previousSnapshot[adj.field] = nextValues[adj.field]
    }
    const base = nextValues[adj.field]
    const computed = adj.mode === 'set' ? adj.value : base + adj.value
    const clamped = Math.max(0, Math.round(computed))
    nextValues[adj.field] = clamped
    updatePayload[adj.field] = clamped
    changedFields.add(adj.field)
  }

  const MAX_METRIC = 100_000_000
  for (const [k, v] of Object.entries(updatePayload)) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v > MAX_METRIC) {
      return `❌ Value out of range for ${escapeTelegramHtml(k)} (max ${MAX_METRIC.toLocaleString('en-IN')}).`
    }
  }

  // Update ONLY metric columns so last_edited_at / updated_at remain untouched
  const { error: updateErr } = await admin
    .from('works')
    .update(updatePayload)
    .eq('id', target.id)

  if (updateErr) {
    return `❌ Metrics update failed: ${escapeTelegramHtml(updateErr.message)}`
  }

  try {
    await admin.from('audit_logs').insert({
      actor_id: null,
      action: 'telegram_admin_adjust_metrics',
      entity_type: 'work',
      entity_id: target.id,
      metadata: {
        workTitle: target.title,
        previous: previousSnapshot,
        next: updatePayload,
        adjustedAt: new Date().toISOString(),
      },
    })
  } catch {}

  try {
    const worksMod = await import('./works.ts')
    worksMod.clearPublicWorkCache?.(target.slug || target.id)
    worksMod.invalidateAllWorkCaches?.(target.id)
  } catch {}

  const labels: Record<StoryMetricField, string> = {
    view_count: 'Views',
    impression_count: 'Impressions',
    save_count: 'Saves',
    like_count: 'Likes',
  }

  const authorName = escapeTelegramHtml(target.profiles?.display_name || 'HatchPen Author')
  const authorHandle = target.profiles?.username ? ` (@${escapeTelegramHtml(target.profiles.username)})` : ''
  const handle = target.slug || target.id
  const link = `https://hatchpen.com/works/${encodeURIComponent(handle)}`

  const changeLines = Array.from(changedFields).map((field) => {
    const prev = previousSnapshot[field] ?? 0
    const next = nextValues[field]
    const diff = next - prev
    const diffLabel = diff >= 0 ? `+${diff.toLocaleString('en-IN')}` : diff.toLocaleString('en-IN')
    return `• <b>${labels[field]}:</b> ${prev.toLocaleString('en-IN')} → <b>${next.toLocaleString('en-IN')}</b> (${diffLabel})`
  })

  return [
    `✅ <b>Metrics Updated — ${escapeTelegramHtml(target.title || 'Untitled')}</b>`,
    `• <b>Author:</b> ${authorName}${authorHandle}`,
    ...changeLines,
    `• <b>Link:</b> ${escapeTelegramHtml(link)}`,
  ].join('\n')
}

export async function handleTelegramBotCommand(
  rawText: string,
  deps: {
    adminClient?: any
    fetchImpl?: typeof fetch
    env?: Record<string, string | undefined>
  } = {}
): Promise<{ handled: boolean; commandType?: ParsedTelegramCommand['type']; replyHtml?: string }> {
  const parsed = parseTelegramCommand(rawText)
  if (!parsed) {
    return { handled: false }
  }

  if (parsed.type === 'help') {
    return {
      handled: true,
      commandType: 'help',
      replyHtml: buildHelpMessage(),
    }
  }

  if (parsed.type === 'update_metrics' && (!parsed.query || parsed.adjustments.length === 0)) {
    return {
      handled: true,
      commandType: 'update_metrics',
      replyHtml: buildUpdateMetricsUsageMessage(),
    }
  }

  if (parsed.type === 'story_metrics' && !parsed.query) {
    return {
      handled: true,
      commandType: 'story_metrics',
      replyHtml: 'ℹ️ Usage: <code>/story_metrics &lt;story-name-or-slug&gt;</code>\n<i>Example:</i> <code>/story_metrics apartment-407</code>',
    }
  }

  if (parsed.type === 'user_lookup' && !parsed.query) {
    return {
      handled: true,
      commandType: 'user_lookup',
      replyHtml: 'ℹ️ Usage: <code>/user_lookup &lt;name-username-or-email&gt;</code>\n<i>Example:</i> <code>/user_lookup shreya</code>',
    }
  }

  const admin = deps.adminClient || createAdminClient()
  const env = deps.env || (typeof process !== 'undefined' ? process.env : {})
  const fetchImpl = deps.fetchImpl || fetch

  if (parsed.type === 'update_metrics') {
    return {
      handled: true,
      commandType: 'update_metrics',
      replyHtml: await handleUpdateMetricsCommand(admin, parsed.query, parsed.adjustments),
    }
  }

  if (parsed.type === 'contestants') {
    return {
      handled: true,
      commandType: 'contestants',
      replyHtml: await handleContestantsCommand(admin),
    }
  }

  if (parsed.type === 'increase_participants') {
    return {
      handled: true,
      commandType: 'increase_participants',
      replyHtml: await handleIncreaseParticipantsCommand(admin, parsed.delta),
    }
  }

  if (parsed.type === 'story_metrics') {
    return {
      handled: true,
      commandType: 'story_metrics',
      replyHtml: await handleStoryMetricsCommand(admin, parsed.query),
    }
  }

  if (parsed.type === 'total_users') {
    return {
      handled: true,
      commandType: 'total_users',
      replyHtml: await handleTotalUsersCommand(admin, env, fetchImpl),
    }
  }

  if (parsed.type === 'users_details') {
    return {
      handled: true,
      commandType: 'users_details',
      replyHtml: await handleUsersDetailsCommand(admin, env, fetchImpl),
    }
  }

  return {
    handled: true,
    commandType: 'user_lookup',
    replyHtml: await handleUserLookupCommand(admin, parsed.query, env, fetchImpl),
  }
}
