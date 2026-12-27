import { escapeTelegramHtml } from '../lib/telegram.ts'
import { createAdminClient } from '../lib/supabase/server.ts'
import { formatRelativeTimestamp } from '../lib/utils.ts'

export type ParsedTelegramCommand =
  | { type: 'help' }
  | { type: 'total_users' }
  | { type: 'users_details' }
  | { type: 'story_metrics'; query: string }
  | { type: 'user_lookup'; query: string }

/**
 * Parses incoming Telegram messages strictly by explicit command syntax.
 * Story metrics only match when the text ends with `-metrics`.
 * User details lookup matches when ending with `-user`.
 */
export function parseTelegramCommand(rawText: string | null | undefined): ParsedTelegramCommand | null {
  const trimmed = String(rawText || '').trim()
  if (!trimmed) return null

  // Strip optional Telegram bot mention suffix like `/hatchpen_comm@hatchpen_bots`
  const withoutMention = trimmed.replace(/@[a-z0-9_]+$/i, '').trim()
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

  const normalizedLeading = withoutMention.replace(/^\/+/, '').trim()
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

function buildHelpMessage(): string {
  return [
    '🛠 <b>HatchPen Admin Bot Commands</b>',
    '',
    '1. <code>hatchpen-comm</code>',
    '   Show all available bot commands.',
    '',
    '2. <code>&lt;story-name&gt;-metrics</code>',
    '   Get Views, Impressions, Likes, Saves, Comments &amp; Chapters for a story.',
    '   <i>Example:</i> <code>mahira unbecoming-metrics</code> or <code>apartment-407-metrics</code>',
    '',
    '3. <code>total-users</code>',
    '   Total users breakdown (Prod, Staging, Mock, Online/Today, Stories).',
    '',
    '4. <code>users-details</code>',
    '   List latest Prod users with name, @username, email &amp; activity.',
    '',
    '5. <code>&lt;name-or-email&gt;-user</code>',
    '   Search specific user details &amp; their published stories.',
    '   <i>Example:</i> <code>shreya-user</code>',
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

  const admin = deps.adminClient || createAdminClient()
  const env = deps.env || (typeof process !== 'undefined' ? process.env : {})
  const fetchImpl = deps.fetchImpl || fetch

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
