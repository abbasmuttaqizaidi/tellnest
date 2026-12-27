import crypto from 'node:crypto'
import { defineHandler } from 'nitro'
import { sendTelegramReply } from '../lib/telegram.ts'
import { handleTelegramBotCommand } from './telegramBot.ts'

export interface TelegramWebhookDeps {
  env?: Record<string, string | undefined>
  fetchImpl?: typeof fetch
  adminClient?: any
  handleCommand?: typeof handleTelegramBotCommand
  sendReply?: typeof sendTelegramReply
}

function isAuthorizedWebhookSecret(req: Request, expectedSecret: string): boolean {
  if (!expectedSecret) return true
  const provided = req.headers.get('x-telegram-bot-api-secret-token') || ''
  if (!provided || provided.length !== expectedSecret.length) return false
  try {
    return crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expectedSecret))
  } catch {
    return false
  }
}

function getAllowedAdminChatIds(env: Record<string, string | undefined>): Set<string> {
  const raw = String(env.TELEGRAM_CHAT_ID || '').trim()
  if (!raw) return new Set()
  return new Set(
    raw
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean)
  )
}

export async function handleTelegramWebhookRequest(
  req: Request,
  deps: TelegramWebhookDeps = {}
): Promise<Response> {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ ok: false, error: 'Method Not Allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  const env = deps.env || (typeof process !== 'undefined' ? process.env : {})
  const expectedSecret = String(env.TELEGRAM_WEBHOOK_SECRET || '').trim()
  if (!isAuthorizedWebhookSecret(req, expectedSecret)) {
    return new Response(JSON.stringify({ ok: false, error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  let update: any = null
  try {
    update = await req.json()
  } catch {
    return new Response(JSON.stringify({ ok: false, error: 'Invalid JSON' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  const message = update?.message || update?.edited_message
  const text = typeof message?.text === 'string' ? message.text : ''
  const chatId = message?.chat?.id !== undefined ? String(message.chat.id) : ''
  const fromId = message?.from?.id !== undefined ? String(message.from.id) : ''

  if (!text || !chatId) {
    return new Response(JSON.stringify({ ok: true, ignored: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  // Strictly restrict bot responses to configured admin Telegram chat IDs
  const allowedChatIds = getAllowedAdminChatIds(env)
  const isAuthorizedChat =
    allowedChatIds.size > 0 && (allowedChatIds.has(chatId) || (fromId && allowedChatIds.has(fromId)))

  if (!isAuthorizedChat) {
    console.warn('[telegram-webhook] Ignored message from unauthorized chat:', chatId)
    return new Response(JSON.stringify({ ok: true, ignored: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  try {
    const commandHandler = deps.handleCommand || handleTelegramBotCommand
    const result = await commandHandler(text, {
      adminClient: deps.adminClient,
      fetchImpl: deps.fetchImpl,
      env,
    })

    if (!result.handled || !result.replyHtml) {
      return new Response(JSON.stringify({ ok: true, handled: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    const replyFn = deps.sendReply || sendTelegramReply
    const replyStatus = await replyFn(
      {
        chatId,
        textHtml: result.replyHtml,
        replyToMessageId: typeof message.message_id === 'number' ? message.message_id : undefined,
      },
      { env, fetchImpl: deps.fetchImpl }
    )

    return new Response(
      JSON.stringify({
        ok: true,
        handled: true,
        commandType: result.commandType,
        sent: replyStatus.sent,
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    )
  } catch (err: any) {
    console.error('[telegram-webhook] Error handling Telegram command:', err?.message || err)
    return new Response(JSON.stringify({ ok: true, error: err?.message || 'Internal error' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }
}

export default defineHandler({
  fetch: async (req: Request) => handleTelegramWebhookRequest(req),
})
