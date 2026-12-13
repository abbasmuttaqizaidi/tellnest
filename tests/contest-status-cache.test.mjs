import test from 'node:test'
import assert from 'node:assert/strict'
import {
  executeGetWriterContestStatus,
  clearContestCaches,
} from '../src/server/contests.ts'
import {
  getOrFetchWriterContestStatus,
  clearWriterContestStatusCache,
  clearClientStoryCache,
} from '../src/lib/storyClientCache.ts'

test('Server Contest Status Cache: caches writer eligibility/entry banner queries and clears on clearContestCaches', async () => {
  clearContestCaches()
  let dbCalls = 0
  const mockClient = {
    from(table) {
      dbCalls++
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { id: 'prof-1' }, error: null }),
            }),
          }),
        }
      }
      if (table === 'contests') {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: 'contest-1',
                      title: 'Monthly Contest',
                      prize_inr: 2000,
                      start_date: '2026-12-01T00:00:00Z',
                      end_date: '2026-12-31T23:59:59Z',
                      status: 'active',
                    },
                    error: null,
                  }),
                }),
              }),
            }),
          }),
        }
      }
      if (table === 'contest_entries') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
          }),
        }
      }
      if (table === 'works') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                eq: () => ({
                  gte: () => ({
                    lte: async () => ({ count: 2, error: null }),
                  }),
                }),
              }),
            }),
          }),
        }
      }
      throw new Error(`Unexpected table ${table}`)
    },
  }

  const deps = {
    useCache: true,
    getAuthState: async () => ({ userId: 'clerk-cache-test' }),
    createAdminClient: () => mockClient,
  }

  const first = await executeGetWriterContestStatus(deps)
  assert.equal(first.hasEligibleUnsubmittedWorks, true)
  assert.equal(first.eligibleWorksCount, 2)
  const callsAfterFirst = dbCalls
  assert.ok(callsAfterFirst >= 4)

  const second = await executeGetWriterContestStatus(deps)
  assert.equal(second.eligibleWorksCount, 2)
  assert.equal(dbCalls, callsAfterFirst, 'Repeat call within TTL must hit server cache without querying DB')

  clearContestCaches()
  await executeGetWriterContestStatus(deps)
  assert.ok(dbCalls > callsAfterFirst, 'clearContestCaches must invalidate server writer contest cache')
  clearContestCaches()
})

test('Client Contest Status Cache: deduplicates concurrent requests, isolates users, and clears on story mutation', async () => {
  clearWriterContestStatusCache()
  let networkFetches = 0
  const fetcher = async () => {
    networkFetches++
    return {
      contest: { id: 'c1', prize_inr: 2000 },
      entry: null,
      hasEligibleUnsubmittedWorks: true,
      eligibleWorksCount: 1,
    }
  }

  // Concurrent calls from Home and /write deduplicate into 1 network request
  const [a, b] = await Promise.all([
    getOrFetchWriterContestStatus('user_A', fetcher),
    getOrFetchWriterContestStatus('user_A', fetcher),
  ])
  assert.equal(networkFetches, 1)
  assert.equal(a.hasEligibleUnsubmittedWorks, true)
  assert.equal(b.eligibleWorksCount, 1)

  // Repeat call hits warm cache
  await getOrFetchWriterContestStatus('user_A', fetcher)
  assert.equal(networkFetches, 1)

  // Different user bypasses user_A cache cleanly
  await getOrFetchWriterContestStatus('user_B', fetcher)
  assert.equal(networkFetches, 2)

  // Clearing story cache invalidates writer contest banner cache too
  clearClientStoryCache('work-123')
  await getOrFetchWriterContestStatus('user_B', fetcher)
  assert.equal(networkFetches, 3)

  clearWriterContestStatusCache()
})
