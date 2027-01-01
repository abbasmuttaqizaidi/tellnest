import test from 'node:test'
import assert from 'node:assert/strict'
import { parseTelegramCommand, handleTelegramBotCommand } from '../src/server/telegramBot.ts'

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
