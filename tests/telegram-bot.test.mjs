import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseTelegramCommand,
  handleTelegramBotCommand,
  TELEGRAM_BOT_MENU_COMMANDS,
} from '../src/server/telegramBot.ts'
import { notifyFreeBoostRequestTelegram } from '../src/lib/telegram.ts'
import { handleTelegramWebhookRequest } from '../src/server/telegram-webhook-handler.ts'

function createContestAdminMock({ contest, entries = [], onUpdate = null }) {
  const createChainable = (resolvedValue) => {
    const chain = () => chain
    chain.select = () => chain
    chain.eq = () => chain
    chain.order = () => chain
    chain.limit = () => chain
    chain.maybeSingle = async () => resolvedValue
    chain.single = async () => resolvedValue
    chain.then = (onfulfilled) => Promise.resolve(resolvedValue).then(onfulfilled)
    return chain
  }

  return {
    from: (table) => {
      if (table === 'contests') {
        return {
          ...createChainable({ data: contest, error: null }),
          update: (patch) => {
            if (onUpdate) onUpdate(patch)
            if (contest && patch && typeof patch.participant_boost_count === 'number') {
              contest.participant_boost_count = patch.participant_boost_count
            }
            return {
              eq: async () => ({ error: null }),
            }
          },
        }
      }
      if (table === 'contest_entries') {
        return createChainable({ data: entries, error: null })
      }
      throw new Error(`Unexpected table: ${table}`)
    },
  }
}

test('Telegram Bot: parses contestants and increase_participants command aliases', () => {
  assert.deepEqual(parseTelegramCommand('contestants'), { type: 'contestants' })
  assert.deepEqual(parseTelegramCommand('/contestants@hatchpen_bots'), { type: 'contestants' })
  assert.deepEqual(parseTelegramCommand('contest-works'), { type: 'contestants' })
  assert.deepEqual(parseTelegramCommand('/contest-entries'), { type: 'contestants' })

  assert.deepEqual(parseTelegramCommand('contest-add 5'), {
    type: 'increase_participants',
    delta: 5,
  })
  assert.deepEqual(parseTelegramCommand('/contest-add +12@hatchpen_bots'), {
    type: 'increase_participants',
    delta: 12,
  })
  assert.deepEqual(parseTelegramCommand('increase-participants 8'), {
    type: 'increase_participants',
    delta: 8,
  })
  assert.deepEqual(parseTelegramCommand('participants-add 3'), {
    type: 'increase_participants',
    delta: 3,
  })
  assert.deepEqual(parseTelegramCommand('contest-add'), {
    type: 'increase_participants',
    delta: 0,
  })
  assert.deepEqual(parseTelegramCommand('contest-add -4'), {
    type: 'increase_participants',
    delta: -4,
  })
})

test('Telegram Bot: help message documents contestants and contest-add commands', async () => {
  const res = await handleTelegramBotCommand('hatchpen-comm')
  assert.equal(res.handled, true)
  assert.equal(res.commandType, 'help')
  assert.ok(res.replyHtml?.includes('contestants'))
  assert.ok(res.replyHtml?.includes('contest-add'))
})

test('Telegram Bot: contestants command returns registered authors, works, metrics, and totals without UPI PII', async () => {
  const mockAdmin = createContestAdminMock({
    contest: {
      id: 'contest_1',
      title: 'The HatchPen Indie Writer Contest',
      status: 'active',
      participant_boost_count: 14,
    },
    entries: [
      {
        id: 'entry_1',
        work_id: 'work_1',
        author_id: 'auth_1',
        status: 'accepted',
        upi_id: 'secret@okhdfcbank',
        submitted_at: '2027-01-01T10:00:00.000Z',
        author: { id: 'auth_1', username: 'ananya', display_name: 'Ananya Rao' },
        work: {
          id: 'work_1',
          title: 'Echoes of Monsoon',
          slug: 'echoes-of-monsoon',
          like_count: 42,
          view_count: 310,
          publication_status: 'published',
          visibility: 'public',
          category: { id: 'cat_1', name: 'Literary Fiction' },
        },
      },
      {
        id: 'entry_2',
        work_id: 'work_2',
        author_id: 'auth_2',
        status: 'accepted',
        submitted_at: '2027-01-01T09:00:00.000Z',
        author: { id: 'auth_2', username: 'rohan', display_name: 'Rohan Mehta' },
        work: {
          id: 'work_2',
          title: 'Draft Tale',
          slug: 'draft-tale',
          like_count: 5,
          view_count: 12,
          publication_status: 'draft',
          visibility: 'private',
          category: { id: 'cat_2', name: 'Mystery' },
        },
      },
    ],
  })

  const res = await handleTelegramBotCommand('/contestants', { adminClient: mockAdmin })
  assert.equal(res.handled, true)
  assert.equal(res.commandType, 'contestants')
  assert.ok(res.replyHtml?.includes('Echoes of Monsoon'))
  assert.ok(res.replyHtml?.includes('Ananya Rao (@ananya)'))
  assert.ok(res.replyHtml?.includes('42 likes'))
  assert.ok(res.replyHtml?.includes('310 views'))
  assert.ok(res.replyHtml?.includes('https://hatchpen.com/works/echoes-of-monsoon'))
  assert.ok(res.replyHtml?.includes('Registered Entries:</b> 2 (1 active/public)'))
  assert.ok(res.replyHtml?.includes('Displayed Total:</b> 15'))
  assert.equal(res.replyHtml?.includes('secret@okhdfcbank'), false)
})

test('Telegram Bot: contest-add increases participant_boost_count and rejects invalid deltas', async () => {
  const contestState = {
    id: 'contest_1',
    title: 'Monthly Contest',
    status: 'active',
    participant_boost_count: 10,
  }
  const updates = []

  const mockAdmin = createContestAdminMock({
    contest: contestState,
    entries: [
      {
        id: 'entry_1',
        status: 'accepted',
        work: { publication_status: 'published', visibility: 'public' },
      },
      {
        id: 'entry_2',
        status: 'winner',
        work: { publication_status: 'published', visibility: 'public' },
      },
    ],
    onUpdate: (patch) => updates.push(patch),
  })

  const badRes = await handleTelegramBotCommand('contest-add 0', { adminClient: mockAdmin })
  assert.equal(badRes.handled, true)
  assert.equal(badRes.commandType, 'increase_participants')
  assert.equal(updates.length, 0)
  assert.ok(badRes.replyHtml?.includes('Positive participant count'))

  const okRes = await handleTelegramBotCommand('contest-add 5', { adminClient: mockAdmin })
  assert.equal(okRes.handled, true)
  assert.equal(okRes.commandType, 'increase_participants')
  assert.equal(updates.length, 1)
  assert.equal(updates[0].participant_boost_count, 15)
  assert.ok(okRes.replyHtml?.includes('Added:</b> +5'))
  assert.ok(okRes.replyHtml?.includes('10 → <b>15</b>'))
  assert.ok(okRes.replyHtml?.includes('Displayed Total:</b> 12 → <b>17</b>'))
})

test('Telegram Bot: menu commands list includes all 8 valid Telegram commands', () => {
  const names = TELEGRAM_BOT_MENU_COMMANDS.map((c) => c.command)
  assert.deepEqual(names, [
    'hatchpen_comm',
    'story_metrics',
    'update_metrics',
    'total_users',
    'users_details',
    'user_lookup',
    'contestants',
    'contest_add',
  ])
  for (const cmd of TELEGRAM_BOT_MENU_COMMANDS) {
    assert.match(cmd.command, /^[a-z0-9_]{1,32}$/)
    assert.ok(cmd.description.length > 0 && cmd.description.length <= 256)
  }
})

test('Telegram Bot: parses slash menu commands and update_metrics single/multi adjustments', () => {
  assert.deepEqual(parseTelegramCommand('/story_metrics@hatchpen_bots apartment-407'), {
    type: 'story_metrics',
    query: 'apartment-407',
  })
  assert.deepEqual(parseTelegramCommand('/story_metrics'), {
    type: 'story_metrics',
    query: '',
  })
  assert.deepEqual(parseTelegramCommand('/user_lookup shreya'), {
    type: 'user_lookup',
    query: 'shreya',
  })
  assert.deepEqual(parseTelegramCommand('/update_metrics'), {
    type: 'update_metrics',
    query: '',
    adjustments: [],
  })
  assert.deepEqual(parseTelegramCommand('/update_metrics apartment-407 views +50'), {
    type: 'update_metrics',
    query: 'apartment-407',
    adjustments: [{ metric: 'views', field: 'view_count', mode: 'delta', value: 50 }],
  })
  assert.deepEqual(
    parseTelegramCommand('/update_metrics mahira unbecoming views +20 likes -5 saves +3 impressions =200'),
    {
      type: 'update_metrics',
      query: 'mahira unbecoming',
      adjustments: [
        { metric: 'views', field: 'view_count', mode: 'delta', value: 20 },
        { metric: 'likes', field: 'like_count', mode: 'delta', value: -5 },
        { metric: 'saves', field: 'save_count', mode: 'delta', value: 3 },
        { metric: 'impressions', field: 'impression_count', mode: 'set', value: 200 },
      ],
    }
  )
})

test('Telegram Bot: update_metrics adjusts DB counts, clamps at 0, avoids last_edited_at, and handles bare usage', async () => {
  const usageRes = await handleTelegramBotCommand('/update_metrics')
  assert.equal(usageRes.handled, true)
  assert.equal(usageRes.commandType, 'update_metrics')
  assert.ok(usageRes.replyHtml?.includes('Update Story Metrics Usage'))

  const storyUsage = await handleTelegramBotCommand('/story_metrics')
  assert.equal(storyUsage.handled, true)
  assert.ok(storyUsage.replyHtml?.includes('/story_metrics'))

  const userUsage = await handleTelegramBotCommand('/user_lookup')
  assert.equal(userUsage.handled, true)
  assert.ok(userUsage.replyHtml?.includes('/user_lookup'))

  const workRow = {
    id: 'work_407',
    title: 'Apartment 407',
    slug: 'apartment-407',
    view_count: 100,
    impression_count: 500,
    save_count: 2,
    like_count: 10,
    profiles: { display_name: 'Aria Sen', username: 'aria' },
  }
  let capturedUpdate = null
  let capturedAudit = null

  const mockAdmin = {
    from: (table) => {
      if (table === 'works') {
        const chain = {
          select: () => chain,
          or: () => chain,
          order: () => chain,
          limit: async () => ({ data: [workRow], error: null }),
          update: (patch) => {
            capturedUpdate = patch
            return {
              eq: async () => ({ error: null }),
            }
          },
        }
        return chain
      }
      if (table === 'audit_logs') {
        return {
          insert: async (row) => {
            capturedAudit = row
            return { error: null }
          },
        }
      }
      throw new Error(`Unexpected table: ${table}`)
    },
  }

  const res = await handleTelegramBotCommand(
    '/update_metrics apartment-407 views +50 impressions -100 saves -99 likes =25',
    { adminClient: mockAdmin }
  )
  assert.equal(res.handled, true)
  assert.equal(res.commandType, 'update_metrics')
  assert.deepEqual(capturedUpdate, {
    view_count: 150,
    impression_count: 400,
    save_count: 0,
    like_count: 25,
  })
  assert.equal('last_edited_at' in capturedUpdate, false)
  assert.equal('updated_at' in capturedUpdate, false)
  assert.equal(capturedAudit?.action, 'telegram_admin_adjust_metrics')
  assert.ok(res.replyHtml?.includes('Views:</b> 100 → <b>150</b> (+50)'))
  assert.ok(res.replyHtml?.includes('Impressions:</b> 500 → <b>400</b> (-100)'))
  assert.ok(res.replyHtml?.includes('Saves:</b> 2 → <b>0</b> (-2)'))
  assert.ok(res.replyHtml?.includes('Likes:</b> 10 → <b>25</b> (+15)'))
})

test('Telegram Free Boost Alert: sends inline Approve/Reject buttons and webhook handles admin callback securely', async () => {
  let sentBody = null
  const alertRes = await notifyFreeBoostRequestTelegram(
    {
      orderId: 'order-free-123',
      workTitle: 'Midnight Postcards',
      workSlug: 'midnight-postcards',
      placement: 'bingeable',
      authorName: 'Aarav',
      authorHandle: 'aarav',
      authorEmail: 'aarav@example.com',
    },
    {
      env: {
        TELEGRAM_ALLOW_NON_PROD: 'true',
        TELEGRAM_BOT_TOKEN: 'bot-token-test',
        TELEGRAM_CHAT_ID: '999000',
      },
      fetchImpl: async (_url, init) => {
        sentBody = JSON.parse(String(init?.body || '{}'))
        return new Response(JSON.stringify({ ok: true }), { status: 200 })
      },
    }
  )

  assert.equal(alertRes.sent, true)
  const buttons = sentBody?.reply_markup?.inline_keyboard?.[0] || []
  assert.equal(buttons[0]?.callback_data, 'approve_free_boost:order-free-123')
  assert.equal(buttons[1]?.callback_data, 'reject_free_boost:order-free-123')

  // Unauthorized chat blocked
  const answers = []
  const edits = []
  const unauthRes = await handleTelegramWebhookRequest(
    new Request('https://hatchpen.com/api/telegram/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-telegram-bot-api-secret-token': 'secret-1',
      },
      body: JSON.stringify({
        callback_query: {
          id: 'cb-unauth',
          data: 'approve_free_boost:order-free-123',
          from: { id: 12345 },
          message: { message_id: 50, chat: { id: 12345 }, text: 'Free boost alert' },
        },
      }),
    }),
    {
      env: { TELEGRAM_WEBHOOK_SECRET: 'secret-1', TELEGRAM_CHAT_ID: '999000' },
      answerCallback: async (p) => { answers.push(p); return { ok: true } },
      editMessage: async (p) => { edits.push(p); return { ok: true } },
      approveFreeBoost: async () => { throw new Error('Must NOT approve from unauthorized chat') },
    }
  )
  assert.equal(unauthRes.status, 200)
  assert.equal(answers[0]?.showAlert, true)
  assert.equal(edits.length, 0)

  // Authorized admin chat approves directly from Telegram
  let approvedOrderId = null
  const authRes = await handleTelegramWebhookRequest(
    new Request('https://hatchpen.com/api/telegram/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-telegram-bot-api-secret-token': 'secret-1',
      },
      body: JSON.stringify({
        callback_query: {
          id: 'cb-ok',
          data: 'approve_free_boost:order-free-123',
          from: { id: 999000 },
          message: { message_id: 51, chat: { id: 999000 }, text: 'Free boost alert' },
        },
      }),
    }),
    {
      env: { TELEGRAM_WEBHOOK_SECRET: 'secret-1', TELEGRAM_CHAT_ID: '999000' },
      answerCallback: async (p) => { answers.push(p); return { ok: true } },
      editMessage: async (p) => { edits.push(p); return { ok: true } },
      approveFreeBoost: async (_tok, id) => {
        approvedOrderId = id
        return { success: true, message: 'Approved', emailSent: true }
      },
    }
  )
  assert.equal(authRes.status, 200)
  assert.equal(approvedOrderId, 'order-free-123')
  assert.ok(edits[0]?.textHtml?.includes('APPROVED LIVE (via Telegram)'))
  assert.ok(edits[0]?.textHtml?.includes('Congrats email sent'))
})
