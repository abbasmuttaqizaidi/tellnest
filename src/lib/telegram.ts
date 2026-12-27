export interface TelegramDispatchDeps {
  fetchImpl?: typeof fetch
  env?: Record<string, string | undefined>
}

export function escapeTelegramHtml(value: string | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/**
 * Returns true only in live Production (VERCEL_ENV === 'production' or sk_live_ outside test mode),
 * unless explicitly overridden with TELEGRAM_ALLOW_NON_PROD=true.
 */
export function isProductionNotificationEnv(
  env: Record<string, string | undefined> = typeof process !== 'undefined' ? process.env : {}
): boolean {
  if (env.TELEGRAM_ALLOW_NON_PROD === 'true') return true
  if (env.NODE_ENV === 'test') return false

  const vercelEnv = String(env.VERCEL_ENV || '').trim().toLowerCase()
  if (vercelEnv) {
    return vercelEnv === 'production'
  }

  const clerkKey = String(env.CLERK_SECRET_KEY || '').trim()
  if (clerkKey) {
    return clerkKey.startsWith('sk_live_')
  }

  return false
}

/**
 * Sends a non-blocking HTML message to configured Telegram chat(s) via Bot API.
 * Strictly gated to Production so dev/staging/test traffic never sends alert noise.
 */
export async function sendTelegramNotification(
  messageHtml: string,
  deps: TelegramDispatchDeps = {}
): Promise<{ sent: boolean; reason?: string }> {
  const env = deps.env || (typeof process !== 'undefined' ? process.env : {})
  if (!isProductionNotificationEnv(env)) {
    return { sent: false, reason: 'non-production environment' }
  }

  const botToken = String(env.TELEGRAM_BOT_TOKEN || '').trim()
  const rawChatIds = String(env.TELEGRAM_CHAT_ID || '').trim()
  if (!botToken || !rawChatIds) {
    return { sent: false, reason: 'TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not configured' }
  }

  const chatIds = rawChatIds
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)

  if (chatIds.length === 0) {
    return { sent: false, reason: 'no valid TELEGRAM_CHAT_ID' }
  }

  const fetchFn = deps.fetchImpl || fetch
  const endpoint = `https://api.telegram.org/bot${botToken}/sendMessage`
  let anySent = false

  for (const chatId of chatIds) {
    try {
      const res = await fetchFn(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: messageHtml,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        }),
        signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
          ? AbortSignal.timeout(4500)
          : undefined,
      })

      if (!res.ok) {
        const bodyText = await res.text().catch(() => '')
        console.warn(`[telegram] Bot API returned HTTP ${res.status} for chat ${chatId}:`, bodyText.slice(0, 200))
      } else {
        anySent = true
      }
    } catch (err: any) {
      console.warn(`[telegram] Failed sending notification to chat ${chatId}:`, err?.message || err)
    }
  }

  return anySent ? { sent: true } : { sent: false, reason: 'telegram api request failed' }
}

export async function notifyNewUserSignupTelegram(
  params: {
    clerkUserId: string
    displayName?: string | null
    username?: string | null
    email?: string | null
    signupSource?: string | null
  },
  deps: TelegramDispatchDeps = {}
): Promise<{ sent: boolean; reason?: string }> {
  const name = escapeTelegramHtml(params.displayName?.trim() || 'HatchPen Author')
  const handle = params.username?.trim() ? `@${escapeTelegramHtml(params.username.trim())}` : '—'
  const email = params.email?.trim() ? escapeTelegramHtml(params.email.trim()) : 'Not provided'
  const source = escapeTelegramHtml(params.signupSource?.trim() || 'standard')
  const clerkId = escapeTelegramHtml(params.clerkUserId)

  const message = [
    '🟢 <b>New User Signed Up (HatchPen Prod)</b>',
    `• <b>Name:</b> ${name}`,
    `• <b>Username:</b> ${handle}`,
    `• <b>Email:</b> ${email}`,
    `• <b>Source:</b> ${source}`,
    `• <b>Clerk ID:</b> <code>${clerkId}</code>`,
  ].join('\n')

  return await sendTelegramNotification(message, deps)
}

export async function notifyStoryPublishedTelegram(
  params: {
    workId: string
    title: string
    slug?: string | null
    authorName?: string | null
    authorUsername?: string | null
    visibility?: string | null
    chapterCount?: number | null
  },
  deps: TelegramDispatchDeps = {}
): Promise<{ sent: boolean; reason?: string }> {
  const title = escapeTelegramHtml(params.title?.trim() || 'Untitled Story')
  const authorDisplay = escapeTelegramHtml(params.authorName?.trim() || 'HatchPen Author')
  const authorHandle = params.authorUsername?.trim()
    ? ` (@${escapeTelegramHtml(params.authorUsername.trim())})`
    : ''
  const visibility = escapeTelegramHtml(params.visibility || 'public')
  const chapters = typeof params.chapterCount === 'number' ? String(params.chapterCount) : '1'
  const handle = params.slug?.trim() || params.workId
  const storyUrl = `https://hatchpen.com/works/${encodeURIComponent(handle)}`

  const message = [
    '📖 <b>New Story Published (HatchPen Prod)</b>',
    `• <b>Title:</b> ${title}`,
    `• <b>Author:</b> ${authorDisplay}${authorHandle}`,
    `• <b>Visibility:</b> ${visibility}`,
    `• <b>Chapters:</b> ${chapters}`,
    `• <b>Link:</b> ${escapeTelegramHtml(storyUrl)}`,
  ].join('\n')

  return await sendTelegramNotification(message, deps)
}

/**
 * Sends a direct HTML reply to an authorized Telegram chat (used by webhook commands).
 */
export async function sendTelegramReply(
  params: {
    chatId: string | number
    textHtml: string
    replyToMessageId?: number
  },
  deps: TelegramDispatchDeps = {}
): Promise<{ sent: boolean; reason?: string }> {
  const env = deps.env || (typeof process !== 'undefined' ? process.env : {})
  const botToken = String(env.TELEGRAM_BOT_TOKEN || '').trim()
  if (!botToken) {
    return { sent: false, reason: 'TELEGRAM_BOT_TOKEN not configured' }
  }

  const text =
    params.textHtml.length > 3950
      ? `${params.textHtml.slice(0, 3920)}\n\n<i>…truncated</i>`
      : params.textHtml

  const fetchFn = deps.fetchImpl || fetch
  const endpoint = `https://api.telegram.org/bot${botToken}/sendMessage`

  try {
    const res = await fetchFn(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: params.chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        ...(params.replyToMessageId ? { reply_to_message_id: params.replyToMessageId } : {}),
      }),
      signal:
        typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
          ? AbortSignal.timeout(4500)
          : undefined,
    })

    if (!res.ok) {
      const bodyText = await res.text().catch(() => '')
      console.warn(`[telegram] Reply API returned HTTP ${res.status}:`, bodyText.slice(0, 200))
      return { sent: false, reason: `HTTP ${res.status}` }
    }
    return { sent: true }
  } catch (err: any) {
    console.warn('[telegram] Failed sending reply:', err?.message || err)
    return { sent: false, reason: err?.message || 'request failed' }
  }
}
