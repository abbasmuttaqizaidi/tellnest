import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { executeGetWriterWorks } from '../src/server/writer.ts'

function createMockAdminClient({ profileRow, worksRows, contestRows = [], worksSelectLog = [] }) {
  return {
    from(table) {
      if (table === 'profiles') {
        return {
          select() {
            return {
              eq(_col, _val) {
                return {
                  maybeSingle: async () => ({ data: profileRow, error: null }),
                }
              },
            }
          },
        }
      }

      if (table === 'works') {
        return {
          select(selectClause) {
            worksSelectLog.push(selectClause)
            return {
              eq(_col, _val) {
                return {
                  order: async () => ({ data: worksRows, error: null }),
                }
              },
            }
          },
        }
      }

      if (table === 'contest_entries') {
        return {
          select() {
            return {
              eq() {
                return {
                  in: async () => ({ data: contestRows, error: null }),
                }
              },
            }
          },
        }
      }

      throw new Error(`Unexpected table queried in mock: ${table}`)
    },
  }
}

test('executeGetWriterWorks rejects when clerkUserId is empty and server auth has no userId', async () => {
  await assert.rejects(
    async () => {
      await executeGetWriterWorks('', {
        getAuthState: async () => ({ userId: null }),
      })
    },
    { message: /Authenticated user ID is required/ }
  )
})

test('executeGetWriterWorks falls back to server getAuthState().userId when rawClerkUserId is blank', async () => {
  const worksSelectLog = []
  let resolvedClerkId = null

  const mockAdmin = {
    from(table) {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: (_col, val) => {
              resolvedClerkId = val
              return {
                maybeSingle: async () => ({
                  data: {
                    id: 'prof-author-1',
                    username: 'yamevilzaidis',
                    display_name: 'Yam Evil Zaidis',
                    avatar_path: null,
                  },
                  error: null,
                }),
              }
            },
          }),
        }
      }
      if (table === 'works') {
        return {
          select: (clause) => {
            worksSelectLog.push(clause)
            return {
              eq: () => ({
                order: async () => ({
                  data: [
                    {
                      id: 'work-contest-1',
                      title: 'Test Book',
                      slug: 'test-book',
                      cover_image_path: '/cover.webp',
                      publication_status: 'published',
                      visibility: 'public',
                      published_at: '2026-12-10T00:00:00Z',
                      view_count: 42,
                      save_count: 5,
                      like_count: 9,
                      chapter_count: 1,
                      updated_at: '2026-12-11T00:00:00Z',
                      category: { id: 'cat-1', name: 'Novels', slug: 'novels' },
                      chapters: [
                        {
                          id: 'ch-1',
                          chapter_number: 1,
                          title: 'Opening Chapter',
                          subtitle: '',
                          status: 'published',
                          word_count: 1500,
                          reading_time_minutes: 6,
                          updated_at: '2026-12-11T00:00:00Z',
                        },
                      ],
                    },
                  ],
                  error: null,
                }),
              }),
            }
          },
        }
      }
      if (table === 'contest_entries') {
        return {
          select: () => ({
            eq: () => ({
              in: async () => ({
                data: [
                  {
                    work_id: 'work-contest-1',
                    contest_id: 'contest-1',
                    status: 'accepted',
                    contests: { title: 'Winter Ink Contest' },
                  },
                ],
                error: null,
              }),
            }),
          }),
        }
      }
      throw new Error(`Unexpected table: ${table}`)
    },
  }

  const res = await executeGetWriterWorks('   ', {
    getAuthState: async () => ({ userId: 'user_3NOHTOwywUsbOStwoZJEmGnFfrV' }),
    createAdminClient: () => mockAdmin,
  })

  assert.equal(resolvedClerkId, 'user_3NOHTOwywUsbOStwoZJEmGnFfrV')
  assert.equal(res.works.length, 1)
  assert.equal(res.works[0].title, 'Test Book')
  assert.equal(res.works[0].status, 'Published')
  assert.equal(res.works[0].likeCount, 9)
  assert.equal(res.works[0].isContestLocked, true)
  assert.equal(res.works[0].contestTitle, 'Winter Ink Contest')
  assert.equal(worksSelectLog.length, 1)
})

test('executeGetWriterWorks omits chapters.content prose and maps Published, Draft, and Archived works', async () => {
  const worksSelectLog = []
  const mockAdmin = createMockAdminClient({
    profileRow: {
      id: 'prof-1',
      username: 'author_one',
      display_name: 'Author One',
      avatar_path: null,
    },
    worksSelectLog,
    worksRows: [
      {
        id: 'w-pub',
        title: 'Published Novel',
        slug: 'published-novel',
        cover_image_path: null,
        publication_status: 'published',
        visibility: 'unlisted',
        published_at: '2026-12-09T10:00:00Z',
        view_count: 100,
        save_count: 10,
        chapter_count: 2,
        updated_at: '2026-12-10T10:00:00Z',
        category: [{ id: 'c-1', name: 'Poetry', slug: 'poetry' }],
        chapters: [
          {
            id: 'ch-2',
            chapter_number: 2,
            title: 'Second',
            status: 'draft',
            word_count: 400,
            reading_time_minutes: 2,
          },
          {
            id: 'ch-1',
            chapter_number: 1,
            title: 'First',
            status: 'published',
            word_count: 900,
            reading_time_minutes: 4,
          },
        ],
      },
      {
        id: 'w-draft',
        title: 'Early Draft',
        slug: 'early-draft',
        cover_image_path: null,
        publication_status: 'draft',
        visibility: 'draft',
        published_at: null,
        view_count: 0,
        save_count: 0,
        chapter_count: 0,
        updated_at: '2026-12-11T10:00:00Z',
        category: null,
        chapters: [],
      },
      {
        id: 'w-arch',
        title: 'Archived Tale',
        slug: 'archived-tale',
        cover_image_path: null,
        publication_status: 'archived',
        visibility: 'draft',
        published_at: null,
        view_count: 15,
        save_count: 1,
        chapter_count: 1,
        updated_at: '2026-12-01T10:00:00Z',
        category: null,
        chapters: [],
      },
    ],
  })

  const res = await executeGetWriterWorks('user_abc123', {
    createAdminClient: () => mockAdmin,
  })

  // Ensure chapters(...) sub-select does NOT fetch full chapter prose content
  const chaptersSelectMatch = worksSelectLog[0]?.match(/chapters\(([\s\S]*?)\)/)
  assert.ok(chaptersSelectMatch, 'Query should include chapters sub-selection')
  assert.doesNotMatch(
    chaptersSelectMatch[1],
    /\bcontent\b/,
    'Lean /write list query must NOT select chapters.content blob'
  )

  assert.equal(res.works.length, 3)
  assert.equal(res.totalReads, 115)
  assert.equal(res.totalSaves, 11)
  assert.equal(res.activeDraftsCount, 1)

  const [pub, draft, arch] = res.works
  assert.equal(pub.status, 'Published')
  assert.equal(pub.visibility, 'Unlisted')
  assert.equal(pub.firstChapterId, 'ch-1')
  assert.equal(pub.activeChapterId, 'ch-2')
  assert.equal(pub.chapters[0].content, '')
  assert.equal(draft.status, 'Draft')
  assert.equal(arch.status, 'Archived')
})

test('AppContext loads writerWorks regardless of initial pathname (no /write gate) and exposes error/sequence state', () => {
  const appContextSrc = fs.readFileSync(path.resolve('src/context/AppContext.tsx'), 'utf8')

  assert.doesNotMatch(
    appContextSrc,
    /isWriterOrAdminRoute|path\.startsWith\(['"]\/write['"]\)\s*\|\|\s*path\.startsWith\(['"]\/library['"]\)/,
    'AppContext must NOT defer writerWorks loading until user hard-refreshes /write'
  )
  assert.ok(
    appContextSrc.includes("path.startsWith('/onboarding') || path.startsWith('/sso-callback')"),
    'AppContext should only skip initial writerWorks auto-load on onboarding/sso-callback'
  )
  assert.ok(
    appContextSrc.includes('hasLoadedWriterWorks') && appContextSrc.includes('writerWorksError'),
    'AppContext must expose hasLoadedWriterWorks and writerWorksError'
  )
  assert.ok(
    appContextSrc.includes('writerWorksReqSeqRef'),
    'AppContext must guard async reloadWriterWorksFromDb updates against stale race responses'
  )
  assert.doesNotMatch(
    appContextSrc,
    /\bwriterWorksReqRef\b/,
    'AppContext must not reference misspelled writerWorksReqRef'
  )
  assert.ok(
    appContextSrc.includes('useRouterState') && appContextSrc.includes('autoLoadedWriterUserRef'),
    'AppContext must react to router transitions off /onboarding and /sso-callback to auto-load writerWorks'
  )
})

test('WriterStudioPage (/write) triggers reloadWriterWorksFromDb on mount and renders loading & retry UI before empty state', () => {
  const writeIndexSrc = fs.readFileSync(path.resolve('src/routes/write.index.tsx'), 'utf8')

  assert.ok(
    writeIndexSrc.includes('void reloadWriterWorksFromDb()'),
    '/write index route must explicitly invoke reloadWriterWorksFromDb() on mount when signed in'
  )
  assert.ok(
    writeIndexSrc.includes('Loading your manuscripts...'),
    '/write must render explicit loading indicator before showing empty state'
  )
  assert.ok(
    writeIndexSrc.includes('Could not load your manuscripts') && writeIndexSrc.includes('Retry'),
    '/write must render recoverable Retry state on writerWorksError instead of pretending the user has 0 stories'
  )

  const manageSrc = fs.readFileSync(path.resolve('src/routes/write.manage.$workId.tsx'), 'utf8')
  assert.doesNotMatch(
    manageSrc,
    /\/write\/analytics\/\$workId/,
    '/write/manage 3-dots dropdown must not include Analytics link'
  )
  assert.ok(
    !manageSrc.includes('View Reader Folio'),
    '/write/manage must not include View Reader Folio link'
  )
})
