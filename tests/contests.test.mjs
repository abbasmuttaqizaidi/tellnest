import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  validateUpiId,
  executeGetActiveContest,
  executeSubmitContestEntry,
  executeSaveAdminContestConfig,
  executeGetEligibleUserWorksForContest,
  executeGetWriterContestStatus,
  executeGetAdminContestOverview,
  executeSearchAdminContestWorks,
  isActiveContestParticipantEntry,
  clearContestEligibleWorksCache,
} from '../src/server/contests.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')

test('Contest UPI Validation: validateUpiId accepts standard Indian VPAs and rejects malformed strings', () => {
  // Valid UPI IDs
  assert.equal(validateUpiId('author@okhdfcbank'), true)
  assert.equal(validateUpiId('9876543210@upi'), true)
  assert.equal(validateUpiId('indie.writer@axl'), true)
  assert.equal(validateUpiId('my_story_123@paytm'), true)
  assert.equal(validateUpiId('penname-india@sbi'), true)

  // Invalid UPI IDs
  assert.equal(validateUpiId(''), false)
  assert.equal(validateUpiId('notanupi'), false)
  assert.equal(validateUpiId('author@'), false)
  assert.equal(validateUpiId('@okhdfcbank'), false)
  assert.equal(validateUpiId('user name@upi'), false)
  assert.equal(validateUpiId(null), false)
  assert.equal(validateUpiId(undefined), false)
})

test('Contest Public Leaderboard: executeGetActiveContest ranks stories by likes and strictly hides upi_id', async () => {
  const now = new Date()
  const currentMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
  const currentMonthEnd = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59)
  ).toISOString()

  const mockContest = {
    id: 'contest-nov-2026',
    title: 'The HatchPen Indie Writer Contest — ₹2,000 Cash Prize',
    slug: 'monthly-indie-contest',
    contest_type: 'monthly',
    theme: 'Open Theme',
    category_restriction: 'all',
    prize_inr: 2000,
    start_date: currentMonthStart,
    end_date: currentMonthEnd,
    status: 'active',
  }

  const mockEntries = [
    {
      id: 'entry-1',
      contest_id: 'contest-nov-2026',
      work_id: 'work-1',
      author_id: 'auth-1',
      upi_id: 'secret_winner@upi', // MUST NEVER BE LEAKED
      status: 'accepted',
      submitted_at: '2026-11-05T10:00:00Z',
      works: {
        id: 'work-1',
        title: 'Story With Most Likes',
        slug: 'story-most-likes',
        like_count: 142,
        visibility: 'public',
        publication_status: 'published',
        published_at: '2026-11-02T12:00:00Z',
        category: 'Novels',
        genre: 'Romance',
        profiles: { id: 'auth-1', username: 'topwriter', full_name: 'Top Writer' },
      },
    },
    {
      id: 'entry-2',
      contest_id: 'contest-nov-2026',
      work_id: 'work-2',
      author_id: 'auth-2',
      upi_id: 'secret_runnerup@upi', // MUST NEVER BE LEAKED
      status: 'accepted',
      submitted_at: '2026-11-04T10:00:00Z',
      works: {
        id: 'work-2',
        title: 'Story With Fewer Likes',
        slug: 'story-fewer-likes',
        like_count: 58,
        visibility: 'public',
        publication_status: 'published',
        published_at: '2026-11-03T12:00:00Z',
        category: 'Short Stories',
        genre: 'Thriller',
        profiles: { id: 'auth-2', username: 'runnerup', full_name: 'Runner Up' },
      },
    },
  ]

  const mockAdminClient = () => ({
    from: (table) => {
      if (table === 'contests') {
        return {
          select: () => ({
            or: () => ({
              order: () => ({
                limit: () => ({
                  maybeSingle: async () => ({ data: mockContest, error: null }),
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
              eq: async () => ({ data: mockEntries, error: null }),
            }),
          }),
        }
      }
      return { select: () => ({}) }
    },
  })

  const result = await executeGetActiveContest('monthly-indie-contest', {
    createAdminClient: mockAdminClient,
  })

  assert.equal(result.contest?.id, 'contest-nov-2026')
  assert.equal(result.leaderboard.length, 2)

  // Rank 1 has 142 likes, Rank 2 has 58 likes
  assert.equal(result.leaderboard[0].rank, 1)
  assert.equal(result.leaderboard[0].work.title, 'Story With Most Likes')
  assert.equal(result.leaderboard[0].work.like_count, 142)

  assert.equal(result.leaderboard[1].rank, 2)
  assert.equal(result.leaderboard[1].work.title, 'Story With Fewer Likes')
  assert.equal(result.leaderboard[1].work.like_count, 58)

  // Strict Privacy Invariant: upi_id must NEVER be present on public leaderboard items
  result.leaderboard.forEach((item) => {
    assert.equal(item.upi_id, undefined, 'Public leaderboard item must never leak upi_id')
    assert.equal(item.work.upi_id, undefined, 'Work object must never contain upi_id')
  })
})

test('Contest Submission Invariants: executeSubmitContestEntry enforces authentication, UPI format, publication date, and 1-entry limit', async () => {
  const currentMonthStart = '2026-11-01T00:00:00Z'
  const currentMonthEnd = '2026-11-30T23:59:59Z'

  const mockContest = {
    id: 'c-101',
    start_date: currentMonthStart,
    end_date: currentMonthEnd,
    status: 'active',
    category_restriction: 'all',
  }

  const mockProfile = { id: 'p-auth-1', username: 'authorone' }

  // 1. Unauthenticated request fails
  const unauthRes = await executeSubmitContestEntry(
    { contestId: 'c-101', workId: 'w-1', upiId: 'valid@upi' },
    { getAuthState: async () => null }
  )
  assert.equal(unauthRes.success, false)
  assert.match(unauthRes.message, /must be signed in/i)

  // 2. Invalid UPI ID fails
  const invalidUpiRes = await executeSubmitContestEntry(
    { contestId: 'c-101', workId: 'w-1', upiId: 'invalid-vpa-string' },
    { getAuthState: async () => ({ userId: 'clerk-user-1' }) }
  )
  assert.equal(invalidUpiRes.success, false)
  assert.match(invalidUpiRes.message, /valid UPI ID/i)

  // 3. Story published outside current month fails
  const mockOldWork = {
    id: 'w-old',
    title: 'Story Published 3 Months Ago',
    author_id: 'p-auth-1',
    publication_status: 'published',
    visibility: 'public',
    published_at: '2026-08-15T12:00:00Z', // August, outside November contest
    category: 'Novels',
  }

  const oldWorkClient = () => ({
    from: (table) => {
      if (table === 'profiles') {
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: mockProfile, error: null }) }) }) }
      }
      if (table === 'contests') {
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: mockContest, error: null }) }) }) }
      }
      if (table === 'contest_entries') {
        return { select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) }
      }
      if (table === 'works') {
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: mockOldWork, error: null }) }) }) }
      }
      return { select: () => ({}) }
    },
  })

  const oldWorkRes = await executeSubmitContestEntry(
    { contestId: 'c-101', workId: 'w-old', upiId: 'writer@okhdfcbank' },
    {
      getAuthState: async () => ({ userId: 'clerk-user-1' }),
      createAdminClient: oldWorkClient,
    }
  )
  assert.equal(oldWorkRes.success, false)
  assert.match(oldWorkRes.message, /not published during the current contest month/i)

  // 4. Valid Story Published This Month Succeeds
  const mockValidWork = {
    id: 'w-new',
    title: 'Fresh Story Written This Month',
    author_id: 'p-auth-1',
    publication_status: 'published',
    visibility: 'public',
    published_at: '2026-11-04T14:30:00Z', // Inside November contest
    category: 'Novels',
  }

  let insertedEntry = null

  const validWorkClient = () => ({
    from: (table) => {
      if (table === 'profiles') {
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: mockProfile, error: null }) }) }) }
      }
      if (table === 'contests') {
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: mockContest, error: null }) }) }) }
      }
      if (table === 'contest_entries') {
        return {
          select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
          insert: (entry) => {
            insertedEntry = entry
            return {
              select: () => ({
                single: async () => ({ data: { id: 'entry-new-uuid' }, error: null }),
              }),
            }
          },
        }
      }
      if (table === 'works') {
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: mockValidWork, error: null }) }) }) }
      }
      return { select: () => ({}) }
    },
  })

  const validRes = await executeSubmitContestEntry(
    { contestId: 'c-101', workId: 'w-new', upiId: 'writer@okhdfcbank' },
    {
      getAuthState: async () => ({ userId: 'clerk-user-1' }),
      createAdminClient: validWorkClient,
    }
  )

  assert.equal(validRes.success, true)
  assert.equal(validRes.entryId, 'entry-new-uuid')
  assert.equal(insertedEntry.upi_id, 'writer@okhdfcbank')
  assert.equal(insertedEntry.work_id, 'w-new')
  assert.equal(insertedEntry.author_id, 'p-auth-1')

  // 5. 1-Click Frictionless Entry (UPI ID is strictly optional at entry time)
  let insertedEntryWithoutUpi = null
  const noUpiClient = () => ({
    from: (table) => {
      if (table === 'profiles') {
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: mockProfile, error: null }) }) }) }
      }
      if (table === 'contests') {
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: mockContest, error: null }) }) }) }
      }
      if (table === 'contest_entries') {
        return {
          select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
          insert: (entry) => {
            insertedEntryWithoutUpi = entry
            return {
              select: () => ({
                single: async () => ({ data: { id: 'entry-frictionless-uuid' }, error: null }),
              }),
            }
          },
        }
      }
      if (table === 'works') {
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: mockValidWork, error: null }) }) }) }
      }
      return { select: () => ({}) }
    },
  })

  const frictionlessRes = await executeSubmitContestEntry(
    { contestId: 'c-101', workId: 'w-new' }, // No UPI ID provided upfront
    {
      getAuthState: async () => ({ userId: 'clerk-user-1' }),
      createAdminClient: noUpiClient,
    }
  )

  assert.equal(frictionlessRes.success, true)
  assert.equal(frictionlessRes.entryId, 'entry-frictionless-uuid')
  assert.equal(insertedEntryWithoutUpi.upi_id, null)
  assert.equal(insertedEntryWithoutUpi.work_id, 'w-new')
})

test('Contest SEO & Security Invariants: /writing-contests SSR, Schema.org Event & FAQ, and Anti-Fraud Notice', () => {
  // 1. Route exists
  const routePath = path.join(rootDir, 'src/routes/writing-contests.tsx')
  assert.ok(fs.existsSync(routePath), 'writing-contests.tsx route must exist')
  const routeCode = fs.readFileSync(routePath, 'utf-8')

  // 2. SEO Title & Target Keywords for India & Asia
  assert.ok(
    routeCode.includes('Writing Contests in India & Asia (${currentYear})') ||
    routeCode.includes('Writing Contests in India & Asia'),
    'Title must dynamically target India & Asia with current year'
  )
  assert.ok(routeCode.includes('currentYear'), 'Route must dynamically calculate currentYear')
  assert.ok(routeCode.includes('formattedMonth'), 'Route must dynamically calculate formattedMonth with year')
  assert.ok(routeCode.includes("'writing contest india'"), 'Keywords must include writing contest india')
  assert.ok(routeCode.includes("'writing competition asia'"), 'Keywords must include writing competition asia')

  // 3. Schema.org Event, FAQPage, BreadcrumbList
  assert.ok(routeCode.includes("'@type': 'Event'"), 'Must output Schema.org Event JSON-LD')
  assert.ok(routeCode.includes("'@type': 'FAQPage'"), 'Must output Schema.org FAQPage JSON-LD')
  assert.ok(routeCode.includes("'@type': 'BreadcrumbList'"), 'Must output Schema.org BreadcrumbList JSON-LD')

  // 4. Safe Payout & Anti-Fraud Guarantee Invariant
  assert.ok(
    routeCode.includes('NEVER call you, WhatsApp you, or message you asking for an OTP') ||
    routeCode.includes('NEVER call you or message you asking for an OTP'),
    'Landing page must prominently state HatchPen never calls or asks for OTP'
  )

  // 5. Modal Component Security & Public Visitor Invariant
  const modalPath = path.join(rootDir, 'src/components/ContestEntryModal.tsx')
  assert.ok(fs.existsSync(modalPath), 'ContestEntryModal.tsx must exist')
  const modalCode = fs.readFileSync(modalPath, 'utf-8')
  assert.ok(modalCode.includes('1-Click Submission &amp; Winner Payout') || modalCode.includes('1-Click Submission'), 'Entry modal must provide frictionless 1-click entry')
  assert.ok(!modalCode.includes('Your UPI ID (For ₹2,000 Prize Payout)'), 'Entry modal must NOT demand UPI ID upfront from all writers')
  assert.ok(modalCode.includes('isSignedIn'), 'Entry modal must verify user authentication state')
  assert.ok(modalCode.includes('Sign In to Enter Contest'), 'Entry modal must display a clear sign-in gate for public visitors')
  assert.ok(modalCode.includes('openAuthModal'), 'Entry modal must invoke openAuthModal for unauthenticated users')
  assert.ok(!modalCode.includes('<span>Monthly Contest Entry</span>'), 'Static header pill "Monthly Contest Entry" must be removed')
  assert.ok(modalCode.includes('useScrollLock') || modalCode.includes("document.body.style.overflow = 'hidden'"), 'Entry modal must lock document body scroll')
  assert.ok(modalCode.includes('createPortal'), 'Entry modal must render via React portal to prevent stacking issues')
  assert.ok(modalCode.includes('DropdownSelect'), 'Entry modal must use design-system DropdownSelect')
  assert.ok(modalCode.includes('workOptions'), 'Entry modal must prepare SelectOption list for DropdownSelect')
  assert.ok(modalCode.includes('eligibleWorks.length > 1'), 'Entry modal must handle multiple eligible stories')
  assert.ok(modalCode.includes('isConfirmOpen'), 'Entry modal must have confirmation popup state')
  assert.ok(modalCode.includes('Confirm Contest Entry'), 'Entry modal must display confirm entry dialog')
  assert.ok(modalCode.includes('Submissions are Final'), 'Confirmation popup must warn author that submission is final')
  assert.ok(modalCode.includes('alreadyEnteredWork'), 'Entry modal must show already entered work details')
  assert.ok(modalCode.includes('selectedWork.published_at') || modalCode.includes('selectedWork?.published_at'), 'Entry modal must show dynamic publish date for selected work')
  assert.ok(!modalCode.includes('View Live Leaderboard'), 'Entry modal must not promise hidden leaderboard on close')

  // 6. Router Invalidation on Contest Landing & Personalized Entered State
  assert.ok(routeCode.includes('router.invalidate()'), 'writing-contests.tsx must use router.invalidate() instead of hard reload')
  assert.ok(!routeCode.includes('window.location.reload()'), 'writing-contests.tsx must avoid white screen page reload')
  assert.ok(routeCode.includes("You're In The Contest!"), 'writing-contests.tsx must adapt UI when user is already entered')
  assert.ok(routeCode.includes('writerEntry'), 'writing-contests.tsx must track writerEntry state')
  assert.ok(routeCode.includes('getWriterContestStatusServerFn'), 'writing-contests.tsx must call getWriterContestStatusServerFn')

  // 7. Writer Studio Contest Discovery & Compact Active Banner Invariant
  const writeIndexCode = fs.readFileSync(path.join(rootDir, 'src/routes/write.index.tsx'), 'utf-8')
  assert.ok(writeIndexCode.includes('CompactContestBanner'), 'Writer studio must render CompactContestBanner when already entered')
  assert.ok(writeIndexCode.includes('getWriterContestStatusServerFn'), 'Writer studio must call getWriterContestStatusServerFn')
  assert.ok(!writeIndexCode.includes('Live Leaderboard'), 'Writer studio compact entered banner must not show Live Leaderboard CTA')

  const manageRoutePath = path.join(rootDir, 'src/routes/write.manage.$workId.tsx')
  assert.ok(fs.existsSync(manageRoutePath), 'write.manage route must exist')
  const manageCode = fs.readFileSync(manageRoutePath, 'utf-8')
  assert.ok(manageCode.includes('isEligibleForContestMonth'), 'write.manage must calculate contest eligibility')
  assert.ok(manageCode.includes('to="/writing-contests"'), 'write.manage must link eligible manuscripts to contest')

  // 8. Sitemap Inclusion
  const sitemapCode = fs.readFileSync(path.join(rootDir, 'src/server/sitemap.ts'), 'utf-8')
  assert.ok(sitemapCode.includes('/writing-contests'), 'sitemap.ts must include /writing-contests entry')

  // 9. Footer Link Equity
  const footerCode = fs.readFileSync(path.join(rootDir, 'src/components/Footer.tsx'), 'utf-8')
  assert.ok(footerCode.includes('to="/writing-contests"'), 'Footer must link to /writing-contests')

  // 10. Admin Panel Section
  const adminCode = fs.readFileSync(path.join(rootDir, 'src/routes/secret-adminpanel.tsx'), 'utf-8')
  const adminContestsSection = fs.readFileSync(path.join(rootDir, 'src/components/admin/AdminContestsSection.tsx'), 'utf-8')
  const adminContestsRoute = fs.readFileSync(path.join(rootDir, 'src/routes/secret-adminpanel.contests.tsx'), 'utf-8')
  assert.ok(adminCode.includes('getAdminContestOverviewServerFn'), 'Admin panel must call getAdminContestOverviewServerFn')
  assert.ok(adminContestsRoute.includes('AdminContestsSection'), 'Contests route must render AdminContestsSection')
  assert.ok(adminContestsSection.includes('saveAdminContestConfigServerFn') || adminCode.includes('saveAdminContestConfigServerFn'), 'Admin contests section/panel must wire saveAdminContestConfigServerFn')
})

test('Contest Dynamic Month & Year Rollover: Automatically transitions to new calendar month and year without manual intervention', async () => {
  // If database contest has expired (e.g. November 2026 ended), executeGetActiveContest smoothly
  // rolls over to defaultContest for the active calendar month/year
  const mockExpiredClient = () => ({
    from: (table) => {
      if (table === 'contests') {
        return {
          select: () => ({
            or: () => ({
              order: () => ({
                limit: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: 'old-contest-expired',
                      title: 'Expired Contest',
                      slug: 'expired-contest',
                      status: 'active',
                      end_date: '2020-01-01T00:00:00Z', // Long in the past
                    },
                    error: null,
                  }),
                }),
              }),
            }),
          }),
        }
      }
      return {
        select: () => ({ eq: () => ({ eq: async () => ({ data: [], error: null }) }) }),
      }
    },
  })

  const result = await executeGetActiveContest('monthly-indie-contest', {
    createAdminClient: mockExpiredClient,
  })

  // Must have rolled over to current active calendar month/year, NOT frozen on expired
  assert.notEqual(result.contest?.id, 'old-contest-expired')
  const now = new Date()
  const contestStartDate = new Date(result.contest?.start_date)
  assert.equal(contestStartDate.getUTCFullYear(), now.getUTCFullYear())
  assert.equal(contestStartDate.getUTCMonth(), now.getUTCMonth())
})

test('Contest Admin Participant Adjustment: Allows increasing, decreasing, and clamping non-negative participant_boost_count accurately', async () => {
  let savedBoost = 25
  const mockClient = () => ({
    from: (table) => {
      if (table === 'contests') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { participant_boost_count: savedBoost },
                error: null,
              }),
            }),
          }),
          update: (payload) => ({
            eq: async () => {
              savedBoost = payload.participant_boost_count
              return { error: null }
            },
          }),
        }
      }
      return {}
    },
  })

  // 1. Decrement attempt must succeed (e.g. going from 25 to 20)
  const decRes = await executeSaveAdminContestConfig(
    'valid-admin-token',
    { id: 'c-1', participant_boost_count: 20 },
    {
      verifyAdminToken: () => true,
      createAdminClient: mockClient,
    }
  )
  assert.equal(decRes.success, true)
  assert.equal(savedBoost, 20)

  // 2. Increment attempt must succeed (e.g. going from 20 to 30)
  const incRes = await executeSaveAdminContestConfig(
    'valid-admin-token',
    { id: 'c-1', participant_boost_count: 30 },
    {
      verifyAdminToken: () => true,
      createAdminClient: mockClient,
    }
  )
  assert.equal(incRes.success, true)
  assert.equal(savedBoost, 30)

  // 3. Negative values safely clamp to 0
  const clampRes = await executeSaveAdminContestConfig(
    'valid-admin-token',
    { id: 'c-1', participant_boost_count: -10 },
    {
      verifyAdminToken: () => true,
      createAdminClient: mockClient,
    }
  )
  assert.equal(clampRes.success, true)
  assert.equal(savedBoost, 0)
})

test('Contest Details Quick Modal & Header Discovery Invariants', () => {
  // 1. ContestDetailsModal component exists
  const modalPath = path.join(rootDir, 'src/components/ContestDetailsModal.tsx')
  assert.ok(fs.existsSync(modalPath), 'ContestDetailsModal.tsx must exist')
  const modalCode = fs.readFileSync(modalPath, 'utf-8')
  assert.ok(modalCode.includes('totalContestants'), 'Modal must display totalContestants count')
  assert.ok(modalCode.includes('to="/writing-contests"'), 'Modal must have button linking to /writing-contests')
  assert.ok(!modalCode.includes('Monthly Writing Contest •'), 'Static header pill "Monthly Writing Contest •" must be removed')
  assert.ok(modalCode.includes('Target Genre (Key Highlight)') || modalCode.includes('Featured Genre'), 'Genre must be highlighted')
  assert.ok(modalCode.includes('Theme (Optional)'), 'Theme must be displayed')
  assert.ok(modalCode.includes('All Categories'), 'Category with All Categories placeholder must be present')

  // 2. Global Header integration & RouteHeader invariant
  const globalHeaderPath = path.join(rootDir, 'src/components/Header.tsx')
  const globalHeaderCode = fs.readFileSync(globalHeaderPath, 'utf-8')
  assert.ok(globalHeaderCode.includes('ContestDetailsModal'), 'Header.tsx must import ContestDetailsModal')
  assert.ok(globalHeaderCode.includes('setContestModalOpen(true)'), 'Header.tsx must have button to open contest modal')

  const routeHeaderPath = path.join(rootDir, 'src/components/RouteHeader.tsx')
  const routeHeaderCode = fs.readFileSync(routeHeaderPath, 'utf-8')
  assert.ok(!routeHeaderCode.includes('ContestDetailsModal'), 'Secondary RouteHeader must not render ContestDetailsModal')
  assert.ok(!routeHeaderCode.includes('Contest — ₹2k'), 'Secondary RouteHeader must not display the contest button')

  // 3. PublicHome & PublicMobileStories discovery
  const publicHomePath = path.join(rootDir, 'src/components/home/PublicHome.tsx')
  const publicHomeCode = fs.readFileSync(publicHomePath, 'utf-8')
  assert.ok(publicHomeCode.includes('ContestDetailsModal'), 'PublicHome must include ContestDetailsModal')
  assert.ok(publicHomeCode.includes('isContestModalOpen'), 'PublicHome must support contest details modal state')
})

test('Contest Lean Query, Caching, and Draft Months Ago Publication Invariants', async () => {
  clearContestEligibleWorksCache()

  const currentMonthStart = '2026-11-01T00:00:00Z'
  const currentMonthEnd = '2026-11-30T23:59:59Z'

  const mockContest = {
    id: 'c-nov-2026',
    start_date: currentMonthStart,
    end_date: currentMonthEnd,
    status: 'active',
  }

  const mockProfile = { id: 'p-author-123', clerk_user_id: 'clerk-user-123' }

  // Work drafted 6 months ago (created_at in May) but published this month (Nov 8)
  const mockOldDraftPublishedThisMonth = {
    id: 'w-drafted-months-ago',
    title: 'Story Drafted in May but Published Today',
    author_id: 'p-author-123',
    created_at: '2026-05-10T10:00:00Z', // 6 months ago
    published_at: '2026-11-08T18:00:00Z', // November (This month)
    publication_status: 'published',
    visibility: 'public',
  }

  let dbQueryCount = 0

  const mockClient = () => ({
    from: (table) => {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: mockProfile, error: null }),
            }),
          }),
        }
      }
      if (table === 'contests') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: mockContest, error: null }),
            }),
          }),
        }
      }
      if (table === 'contest_entries') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null }),
              }),
            }),
          }),
        }
      }
      if (table === 'works') {
        return {
          select: (columns) => {
            // Verify lean select: must ONLY request necessary fields (id, title, published_at)
            assert.ok(!columns.includes('description'), 'Must not fetch description')
            assert.ok(!columns.includes('cover_image'), 'Must not fetch cover_image')
            assert.ok(!columns.includes('synopsis'), 'Must not fetch synopsis')
            assert.ok(columns.includes('id'), 'Must fetch id')
            assert.ok(columns.includes('title'), 'Must fetch title')
            assert.ok(columns.includes('published_at'), 'Must fetch published_at')

            dbQueryCount++
            return {
              eq: () => ({
                eq: () => ({
                  eq: () => ({
                    gte: () => ({
                      lte: () => ({
                        order: async () => ({
                          data: [mockOldDraftPublishedThisMonth],
                          error: null,
                        }),
                      }),
                    }),
                  }),
                }),
              }),
            }
          },
        }
      }
      return {}
    },
  })

  // 1. Initial fetch: executes query and verifies drafted story published this month is eligible
  const res1 = await executeGetEligibleUserWorksForContest('c-nov-2026', {
    getAuthState: async () => ({ userId: 'clerk-user-123' }),
    createAdminClient: mockClient,
  })

  assert.equal(res1.works.length, 1)
  assert.equal(res1.works[0].id, 'w-drafted-months-ago')
  assert.equal(res1.works[0].isEligible, true)
  assert.equal(dbQueryCount, 1)

  // 2. Second fetch within TTL (Cache Hit): must return cached result without hitting DB again
  const res2 = await executeGetEligibleUserWorksForContest('c-nov-2026', {
    getAuthState: async () => ({ userId: 'clerk-user-123' }),
    createAdminClient: mockClient,
  })

  assert.equal(res2.works.length, 1)
  assert.equal(res2.works[0].id, 'w-drafted-months-ago')
  assert.equal(dbQueryCount, 1, 'Subsequent call within TTL must hit cache and NOT increment DB queries')
})

test('Modal Scroll Lock & Anti-Layout-Shift Invariants: lockScroll compensates scrollbar width and reference counts nested modals', async () => {
  const { lockScroll, unlockScroll } = await import('../src/lib/scrollLock.ts')

  // Mock DOM environment
  const originalDoc = globalThis.document
  const originalWin = globalThis.window

  const customProperties = new Map()
  const mockDocumentElement = {
    clientWidth: 1425,
    style: {
      setProperty: (prop, val) => customProperties.set(prop, val),
      removeProperty: (prop) => customProperties.delete(prop),
    },
  }

  const mockBody = {
    style: {
      overflow: '',
      paddingRight: '',
    },
  }

  globalThis.document = {
    documentElement: mockDocumentElement,
    body: mockBody,
  }

  globalThis.window = {
    innerWidth: 1440,
  }

  try {
    // 1. Initial lock (e.g. ContestEntryModal opens)
    const cleanup1 = lockScroll()

    // Scrollbar width is 1440 - 1425 = 15px
    assert.equal(mockBody.style.overflow, 'hidden')
    assert.equal(mockBody.style.paddingRight, '15px')
    assert.equal(customProperties.get('--scrollbar-width'), '15px')

    // 2. Nested modal lock (e.g. Confirmation Popup opens on top of ContestEntryModal)
    const cleanup2 = lockScroll()
    assert.equal(mockBody.style.overflow, 'hidden')
    assert.equal(mockBody.style.paddingRight, '15px')

    // 3. Close confirmation popup: lockCount decrements from 2 to 1, MUST NOT unlock body prematurely
    cleanup2()
    assert.equal(mockBody.style.overflow, 'hidden')
    assert.equal(mockBody.style.paddingRight, '15px')
    assert.equal(customProperties.get('--scrollbar-width'), '15px')

    // 4. Close main modal: lockCount hits 0, fully restores original styles
    cleanup1()
    assert.equal(mockBody.style.overflow, '')
    assert.equal(mockBody.style.paddingRight, '')
    assert.equal(customProperties.has('--scrollbar-width'), false)
  } finally {
    globalThis.document = originalDoc
    globalThis.window = originalWin
  }
})

test('Mobile Contest Navbar Removal & 48-Hour Dismissal Modal Invariants', () => {
  // 1. Mobile modal component exists with 48h cooldown logic
  const modalPath = path.join(rootDir, 'src/components/MobileContestAnnouncementModal.tsx')
  assert.ok(fs.existsSync(modalPath), 'MobileContestAnnouncementModal.tsx must exist')
  const modalCode = fs.readFileSync(modalPath, 'utf-8')
  assert.ok(modalCode.includes('48 * 60 * 60 * 1000'), 'Modal must enforce 48 hours cooldown')
  assert.ok(modalCode.includes('localStorage.setItem'), 'Modal must store dismissal timestamp in localStorage')
  assert.ok(modalCode.includes('localStorage.getItem'), 'Modal must read dismissal timestamp from localStorage')
  assert.ok(modalCode.includes('window.innerWidth'), 'Modal must check mobile screen viewport')
  assert.ok(modalCode.includes('to="/writing-contests"'), 'Modal must link to /writing-contests')

  // 2. Global Root integration
  const rootPath = path.join(rootDir, 'src/routes/__root.tsx')
  const rootCode = fs.readFileSync(rootPath, 'utf-8')
  assert.ok(rootCode.includes('MobileContestAnnouncementModal'), '__root.tsx must render MobileContestAnnouncementModal')

  // 3. Navbar removal on mobile screens
  const globalHeaderPath = path.join(rootDir, 'src/components/Header.tsx')
  const globalHeaderCode = fs.readFileSync(globalHeaderPath, 'utf-8')
  assert.ok(!globalHeaderCode.includes('md:hidden inline-flex items-center justify-center rounded-full bg-[#18181B] hover:bg-black dark:bg-white dark:hover:bg-neutral-100 text-white dark:text-[#18181B] px-2.5 py-1 text-[11px] font-medium transition-all shadow-xs cursor-pointer shrink-0 select-none'), 'Mobile top bar contest button must be removed from Header.tsx')
  // Desktop button is preserved
  assert.ok(globalHeaderCode.includes('Active Contest Quick Details Button'), 'Header.tsx must retain desktop contest button')

  const publicMobilePath = path.join(rootDir, 'src/components/PublicMobileStories.tsx')
  const publicMobileCode = fs.readFileSync(publicMobilePath, 'utf-8')
  assert.ok(!publicMobileCode.includes('aria-label="View writing contest details"'), 'PublicMobileStories top bar must not have contest button')
})

test('Contest Admin Update Window Auto-Rollover: Updating an expired-month active contest rolls dates forward so executeGetActiveContest reflects admin changes immediately', async () => {
  let contestRow = {
    id: 'contest-expired-row',
    slug: 'monthly-indie-contest',
    title: 'Old Monthly Contest',
    contest_type: 'monthly',
    theme: 'Open Theme',
    category_restriction: null,
    prize_inr: 2000,
    start_date: '2025-01-01T00:00:00.000Z',
    end_date: '2025-01-31T23:59:59.999Z',
    status: 'active',
    participant_boost_count: 100,
    genre: 'All Genres',
    rules_notes: null,
  }

  const createStatefulClient = () => ({
    from(table) {
      if (table === 'contests') {
        return {
          select() {
            return {
              eq() {
                return {
                  maybeSingle: async () => ({ data: { ...contestRow }, error: null }),
                }
              },
              or() {
                return {
                  order() {
                    return {
                      limit() {
                        return {
                          maybeSingle: async () => ({ data: { ...contestRow }, error: null }),
                        }
                      },
                    }
                  },
                }
              },
            }
          },
          update(payload) {
            contestRow = { ...contestRow, ...payload }
            return {
              eq: async () => ({ error: null }),
            }
          },
        }
      }
      return {
        select() {
          return {
            eq() {
              return {
                eq: async () => ({ data: [], error: null }),
              }
            },
          }
        },
      }
    },
  })

  const saveRes = await executeSaveAdminContestConfig(
    'valid-admin-token',
    {
      id: 'contest-expired-row',
      title: 'The HatchPen Indie Writer Contest — ₹5,000 Cash Prize',
      theme: 'Dark Secrets',
      genre: 'Betrayal',
      prize_inr: 5000,
      participant_boost_count: 194,
      rules_notes: 'One original story per author.',
      start_date: '2025-01-01T00:00:00.000Z',
      end_date: '2025-01-31T23:59:59.999Z',
      status: 'active',
    },
    {
      verifyAdminToken: () => true,
      createAdminClient: createStatefulClient,
    }
  )

  assert.equal(saveRes.success, true)
  assert.ok(new Date(contestRow.end_date).getTime() >= Date.now(), 'end_date must roll forward to active month')

  const activeRes = await executeGetActiveContest('monthly-indie-contest', {
    createAdminClient: createStatefulClient,
  })

  assert.equal(activeRes.contest?.id, 'contest-expired-row')
  assert.equal(activeRes.contest?.title, 'The HatchPen Indie Writer Contest — ₹5,000 Cash Prize')
  assert.equal(activeRes.contest?.theme, 'Dark Secrets')
  assert.equal(activeRes.contest?.genre, 'Betrayal')
  assert.equal(activeRes.contest?.prize_inr, 5000)
  assert.equal(activeRes.contest?.rules_notes, 'One original story per author.')
  assert.equal(activeRes.totalContestants, 194)
})

test('Contest Admin New Contest Insert: Creating a new contest defaults to active current month window rather than immediate expiry', async () => {
  let insertedRow = null

  const createInsertMockClient = () => ({
    from(table) {
      if (table === 'contests') {
        return {
          select() {
            return {
              or() {
                return {
                  order() {
                    return {
                      limit() {
                        return {
                          maybeSingle: async () => ({ data: insertedRow, error: null }),
                        }
                      },
                    }
                  },
                }
              },
            }
          },
          insert(payload) {
            insertedRow = { id: 'created-contest-uuid', ...payload }
            return {
              select() {
                return {
                  single: async () => ({ data: insertedRow, error: null }),
                }
              },
            }
          },
        }
      }
      return {
        select() {
          return {
            eq() {
              return {
                eq: async () => ({ data: [], error: null }),
              }
            },
          }
        },
      }
    },
  })

  const createRes = await executeSaveAdminContestConfig(
    'valid-admin-token',
    {
      genre: 'Mystery & Thriller',
      prize_inr: 3500,
      participant_boost_count: 25,
      rules_notes: 'Original Hindi or English fiction.',
    },
    {
      verifyAdminToken: () => true,
      createAdminClient: createInsertMockClient,
    }
  )

  assert.equal(createRes.success, true)
  assert.ok(insertedRow, 'Contest row must be inserted')
  assert.equal(insertedRow.slug, 'monthly-indie-contest')
  assert.ok(new Date(insertedRow.end_date).getTime() > Date.now() + 60_000, 'Newly created contest end_date must cover active month and not expire immediately')

  const activeRes = await executeGetActiveContest('monthly-indie-contest', {
    createAdminClient: createInsertMockClient,
  })
  assert.equal(activeRes.contest?.id, 'created-contest-uuid')
  assert.equal(activeRes.contest?.genre, 'Mystery & Thriller')
  assert.equal(activeRes.contest?.prize_inr, 3500)
  assert.equal(activeRes.totalContestants, 25)
})

test('Contest Client Refresh & Admin Form Sync Invariants', () => {
  const modalCode = fs.readFileSync(path.join(rootDir, 'src/components/ContestDetailsModal.tsx'), 'utf8')
  const pageCode = fs.readFileSync(path.join(rootDir, 'src/routes/writing-contests.tsx'), 'utf8')
  const adminCode = fs.readFileSync(path.join(rootDir, 'src/routes/secret-adminpanel.tsx'), 'utf8')

  assert.ok(!modalCode.includes('if (!data) {\n      let isMounted = true'), 'ContestDetailsModal must refresh active contest whenever opened')
  assert.ok(pageCode.includes('staleTime: 0'), '/writing-contests route must not serve stale 60s cached loader data')
  assert.ok(pageCode.includes('contest?.genre'), '/writing-contests must display admin-configured genre')
  assert.ok(pageCode.includes('contest?.theme'), '/writing-contests must display admin-configured theme')
  assert.ok(adminCode.includes('contestTitleInput'), 'Admin panel must allow editing contest title')
  assert.ok(adminCode.includes('contestStartDateInput'), 'Admin panel must allow editing contest start date')
  assert.ok(adminCode.includes('contestEndDateInput'), 'Admin panel must allow editing contest end date')
  assert.ok(adminCode.includes('contestRulesInput'), 'Admin panel must allow editing contest rules_notes')
})

test('Mobile How-to-Win Banner Removal Invariants across Home, ContestDetailsModal, and /writing-contests', () => {
  const bannerPath = path.join(rootDir, 'src/components/MobileContestBanner.tsx')
  assert.equal(fs.existsSync(bannerPath), false, 'MobileContestBanner.tsx must be removed')
  const loggedInHomeCode = fs.readFileSync(path.join(rootDir, 'src/components/home/LoggedInHome.tsx'), 'utf8')
  const mobileStoriesCode = fs.readFileSync(path.join(rootDir, 'src/components/PublicMobileStories.tsx'), 'utf8')
  const contestsPageCode = fs.readFileSync(path.join(rootDir, 'src/routes/writing-contests.tsx'), 'utf8')
  const detailsModalCode = fs.readFileSync(path.join(rootDir, 'src/components/ContestDetailsModal.tsx'), 'utf8')
  const announcementCode = fs.readFileSync(path.join(rootDir, 'src/components/MobileContestAnnouncementModal.tsx'), 'utf8')

  assert.ok(!loggedInHomeCode.includes('MobileContestBanner'), 'LoggedInHome must not render MobileContestBanner')
  assert.ok(!mobileStoriesCode.includes('MobileContestBanner'), 'PublicMobileStories must not render MobileContestBanner')
  assert.ok(!contestsPageCode.includes('MobileContestBanner'), '/writing-contests must not render MobileContestBanner')
  assert.ok(detailsModalCode.includes('hidden sm:block rounded-xl'), 'ContestDetailsModal must hide How to Win banner on mobile viewports')
  assert.ok(!announcementCode.includes('How to Win:'), 'MobileContestAnnouncementModal must not render How to Win banner strip')
})

test('Contest Participation Spotlight: rank calculation & cross-app UI emphasis wiring', async () => {
  const mockContest = {
    id: 'contest-active-1',
    title: 'The HatchPen Indie Writer Contest',
    slug: 'monthly-indie-contest',
    contest_type: 'monthly',
    theme: 'Open',
    category_restriction: null,
    prize_inr: 2000,
    start_date: '2026-12-01T00:00:00.000Z',
    end_date: '2026-12-31T23:59:59.000Z',
    status: 'active',
  }

  const createMockDb = () => ({
    from(table) {
      if (table === 'profiles') {
        return {
          select() { return this },
          eq() { return this },
          async maybeSingle() { return { data: { id: 'prof-author' }, error: null } },
        }
      }
      if (table === 'contests') {
        return {
          select() { return this },
          eq() { return this },
          order() { return this },
          limit() { return this },
          async maybeSingle() { return { data: mockContest, error: null } },
        }
      }
      if (table === 'contest_entries') {
        let eqCalls = {}
        const builder = {
          select() { return builder },
          eq(col, val) {
            eqCalls[col] = val
            return builder
          },
          async maybeSingle() {
            return {
              data: {
                id: 'entry-1',
                work_id: 'work-2',
                submitted_at: '2026-12-10T10:00:00.000Z',
                status: 'accepted',
                works: {
                  id: 'work-2',
                  title: 'Test Book',
                  slug: 'test-book',
                  like_count: 15,
                  published_at: '2026-12-05T10:00:00.000Z',
                  cover_image_path: null,
                },
              },
              error: null,
            }
          },
          then(resolve) {
            resolve({
              data: [
                { work_id: 'work-1', works: { like_count: 40, visibility: 'public', publication_status: 'published' } },
                { work_id: 'work-2', works: { like_count: 15, visibility: 'public', publication_status: 'published' } },
                { work_id: 'work-3', works: { like_count: 5, visibility: 'public', publication_status: 'published' } },
              ],
              error: null,
            })
          },
        }
        return builder
      }
      if (table === 'works') {
        const b = {
          select() { return b },
          eq() { return b },
          gte() { return b },
          lte() { return b },
          then(resolve) { resolve({ count: 1, error: null }) },
        }
        return b
      }
      throw new Error(`Unexpected table ${table}`)
    },
  })

  const status = await executeGetWriterContestStatus({
    getAuthState: async () => ({ userId: 'clerk-1' }),
    createAdminClient: createMockDb,
  })

  assert.equal(status.entry?.workId, 'work-2')
  assert.equal(status.entry?.rank, 2)
  assert.equal(status.entry?.totalEntries, 3)
  assert.equal(status.entry?.leaderLikes, 40)

  const homeCode = fs.readFileSync(path.join(rootDir, 'src/components/home/LoggedInHome.tsx'), 'utf8')
  const manageCode = fs.readFileSync(path.join(rootDir, 'src/routes/write.manage.$workId.tsx'), 'utf8')
  const workPageCode = fs.readFileSync(path.join(rootDir, 'src/routes/works.$workId.tsx'), 'utf8')
  const writeIndexCode = fs.readFileSync(path.join(rootDir, 'src/routes/write.index.tsx'), 'utf8')
  const compactBannerCode = fs.readFileSync(path.join(rootDir, 'src/components/CompactContestBanner.tsx'), 'utf8')
  const contestsPageCode = fs.readFileSync(path.join(rootDir, 'src/routes/writing-contests.tsx'), 'utf8')
  const workCardCode = fs.readFileSync(path.join(rootDir, 'src/components/WorkCard.tsx'), 'utf8')
  const homeCardCode = fs.readFileSync(path.join(rootDir, 'src/components/home/HomeStoryCard.tsx'), 'utf8')
  const worksServerCode = fs.readFileSync(path.join(rootDir, 'src/server/works.ts'), 'utf8')

  assert.ok(homeCode.includes('<CompactContestBanner'), 'LoggedInHome must render CompactContestBanner for the competing writer')
  assert.ok(manageCode.includes('<CompactContestBanner'), 'write.manage.$workId must render CompactContestBanner for the competing writer')
  assert.ok(writeIndexCode.includes('<CompactContestBanner'), 'write.index must render CompactContestBanner when story is already entered')
  assert.ok(workPageCode.includes('isSelf && (work as any).contestEntry') && workPageCode.includes('<CompactContestBanner'), 'works.$workId must restrict compact contest banner strictly to the participating author (isSelf)')
  assert.ok(compactBannerCode.includes('is participating in the contest'), 'CompactContestBanner must include clear participation title')
  assert.ok(compactBannerCode.includes('Copy and share link to generate as many likes as possible on this story.'), 'CompactContestBanner must include copy and share link subheading')
  assert.ok(compactBannerCode.includes('workSlugOrId') && compactBannerCode.includes('>Copy</span>'), 'CompactContestBanner must include Copy button for the specific work URL')
  assert.ok(compactBannerCode.includes('parsedLikes') && compactBannerCode.includes('current likes'), 'CompactContestBanner must render compact current likes count')
  assert.ok(compactBannerCode.includes('hidden sm:flex'), 'CompactContestBanner must hide left Trophy icon on mobile viewports')
  assert.ok(compactBannerCode.includes('w-full font-serif') && compactBannerCode.includes('flex items-center justify-between'), 'CompactContestBanner must give the title full width and align likes/copy controls inline with the subheading')
  assert.ok(compactBannerCode.includes('to="/write/manage/$workId"') && compactBannerCode.includes('params={{ workId: safeManageId }}'), 'CompactContestBanner must link book name directly to /write/manage/$workId')
  assert.ok(homeCode.includes('likeCount={writerContestData.entry.like_count}'), 'LoggedInHome must pass entry.like_count to CompactContestBanner')
  assert.ok(writeIndexCode.includes('likeCount={contestStatus.entry.like_count}'), 'write.index must pass entry.like_count to CompactContestBanner')
  assert.ok(workPageCode.includes('likeCount={workHeartCount}'), 'works.$workId must pass live workHeartCount to CompactContestBanner')
  assert.ok(compactBannerCode.includes('copyViaFallback') && compactBannerCode.includes('if (!safeSlugOrId) return'), 'CompactContestBanner must guard empty slug and support clipboard fallback')
  assert.ok(homeCode.includes('setWriterContestData(null)'), 'LoggedInHome must clear stale writerContestData when entry/contest disappears')
  assert.ok(!compactBannerCode.includes('Rank #'), 'CompactContestBanner must NOT display rank')
  assert.ok(!compactBannerCode.includes('to="/writing-contests"') && !compactBannerCode.includes('Contest Hub'), 'CompactContestBanner must NOT include Contest Hub button')
  assert.ok(!homeCode.includes('Contest Hub') && !homeCode.includes('Rank #'), 'LoggedInHome must NOT show Rank or Contest Hub CTA in active contest banner')
  assert.ok(!manageCode.includes('Contest Hub'), 'write.manage.$workId must NOT show Contest Hub button in active contest banner')
  assert.ok(contestsPageCode.includes('Share for Votes'), '/writing-contests must offer one-click share CTA for active entrants')
  const activeContestsTop = contestsPageCode.split('Contest Leaderboard temporarily commented out')[0]
  assert.ok(!activeContestsTop.includes('Rank #') && !activeContestsTop.includes('tie #1') && !activeContestsTop.includes('#1 spot'), '/writing-contests active section must NOT display rank or #1 comparisons')
  assert.ok(!workCardCode.includes('Contest Entry'), 'WorkCard must NOT show public contest entry badges to general readers')
  assert.ok(!homeCardCode.includes('contestEntry'), 'HomeStoryCard must NOT show public contest badges to general readers')
  assert.ok(worksServerCode.includes('contestEntry:'), 'works.ts must expose contestEntry metadata cleanly')
})

test('Contest Participation Edge Case: rejected entries do not show active participation spotlight', async () => {
  const mockDb = {
    from(table) {
      if (table === 'profiles') {
        return { select() { return this }, eq() { return this }, async maybeSingle() { return { data: { id: 'prof-1' }, error: null } } }
      }
      if (table === 'contests') {
        return {
          select() { return this },
          eq() { return this },
          order() { return this },
          limit() { return this },
          async maybeSingle() {
            return {
              data: {
                id: 'contest-1',
                title: 'Contest',
                slug: 'monthly-indie-contest',
                contest_type: 'monthly',
                prize_inr: 2000,
                start_date: '2026-12-01T00:00:00Z',
                end_date: '2026-12-31T23:59:59Z',
                status: 'active',
              },
              error: null,
            }
          },
        }
      }
      if (table === 'contest_entries') {
        return {
          select() { return this },
          eq() { return this },
          async maybeSingle() {
            return {
              data: {
                id: 'entry-rej',
                work_id: 'work-1',
                status: 'rejected',
                submitted_at: '2026-12-05T00:00:00Z',
                works: { id: 'work-1', title: 'Rejected Story', slug: 'rejected-story', like_count: 5 },
              },
              error: null,
            }
          },
        }
      }
      if (table === 'works') {
        const b = { select() { return b }, eq() { return b }, gte() { return b }, lte() { return b }, then(r) { r({ count: 1, error: null }) } }
        return b
      }
      throw new Error(`Unexpected table ${table}`)
    },
  }

  const res = await executeGetWriterContestStatus({
    getAuthState: async () => ({ userId: 'clerk-rej' }),
    createAdminClient: () => mockDb,
  })
  assert.equal(res.entry, null, 'Rejected contest entries must NOT be returned as active participation')
})

test('Admin Contest Overview: computes exact activeParticipants vs boost & prefers active contest', async () => {
  const mockActiveContest = {
    id: 'contest-active-uuid',
    title: 'Active Indie Contest',
    slug: 'monthly-indie-contest',
    status: 'active',
    participant_boost_count: 134,
  }

  const mockEntries = [
    {
      id: 'e1',
      work_id: 'w1',
      status: 'accepted',
      submitted_at: '2026-12-12T10:00:00Z',
      upi_id: null,
      author: { id: 'a1', username: 'yamevilzaidis', display_name: 'Yam Zaidi' },
      work: {
        id: 'w1',
        title: 'Test Book',
        slug: 'test-book',
        like_count: 10,
        visibility: 'public',
        publication_status: 'published',
        category: { id: 'c1', name: 'Novels' },
      },
    },
    {
      id: 'e2',
      work_id: 'w2',
      status: 'accepted',
      submitted_at: '2026-12-11T10:00:00Z',
      upi_id: null,
      author: { id: 'a2', username: 'draftwriter', display_name: 'Draft Writer' },
      work: {
        id: 'w2',
        title: 'Reverted Draft Story',
        slug: 'draft-story',
        like_count: 3,
        visibility: 'draft',
        publication_status: 'draft',
        category: { id: 'c2', name: 'Poetry' },
      },
    },
    {
      id: 'e3',
      work_id: 'w3',
      status: 'disqualified',
      submitted_at: '2026-12-10T10:00:00Z',
      upi_id: null,
      author: { id: 'a3', username: 'dqwriter', display_name: 'DQ Writer' },
      work: {
        id: 'w3',
        title: 'DQ Story',
        slug: 'dq-story',
        like_count: 99,
        visibility: 'public',
        publication_status: 'published',
        category: { id: 'c1', name: 'Novels' },
      },
    },
  ]

  const mockDb = () => ({
    from(table) {
      if (table === 'contests') {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: () => ({
                  maybeSingle: async () => ({ data: mockActiveContest, error: null }),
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
              order: async () => ({ data: mockEntries, error: null }),
            }),
          }),
        }
      }
      throw new Error(`Unexpected table ${table}`)
    },
  })

  const overview = await executeGetAdminContestOverview('valid-admin-token', {
    verifyAdminToken: () => true,
    createAdminClient: mockDb,
  })

  assert.equal(overview.contest?.id, 'contest-active-uuid')
  assert.equal(overview.activeEntriesCount, 1, 'Only accepted published+public entries count as active')
  assert.equal(overview.totalEntriesCount, 3, 'All DB rows reported separately in totalEntriesCount')
  assert.equal(overview.boostCount, 134)
  assert.equal(overview.totalContestants, 135)
  assert.equal(overview.entries[0].author.full_name, 'Yam Zaidi')
  assert.equal(overview.entries[0].work.category, 'Novels')
  assert.equal(overview.entries[0].isActiveParticipant, true)
  assert.equal(overview.entries[1].isActiveParticipant, false)
  assert.equal(overview.entries[2].isActiveParticipant, false)
  assert.equal(isActiveContestParticipantEntry(overview.entries[0]), true)
  assert.equal(isActiveContestParticipantEntry(overview.entries[1]), false)
})

test('Contest Registration: default-monthly-contest ID fallback, duplicate 23505 handling, and client post-submit sync', async () => {
  let queriedDefaultUuid = false
  const mockActiveContest = {
    id: 'baabdda6-0005-49ab-8656-cf60ce26eb2d',
    status: 'active',
    start_date: '2026-12-01T00:00:00.000Z',
    end_date: '2026-12-31T23:59:59.999Z',
    category_restriction: 'all',
  }

  const mockDupClient = () => ({
    from(table) {
      if (table === 'profiles') {
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 'p-1', username: 'u1' }, error: null }) }) }) }
      }
      if (table === 'contests') {
        return {
          select: () => ({
            eq: (_col, val) => {
              if (val === 'default-monthly-contest') queriedDefaultUuid = true
              return {
                order: () => ({
                  limit: () => ({
                    maybeSingle: async () => ({ data: mockActiveContest, error: null }),
                  }),
                }),
              }
            },
          }),
        }
      }
      if (table === 'contest_entries') {
        return {
          select: () => ({
            eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
          }),
          insert: () => ({
            select: () => ({
              single: async () => ({
                data: null,
                error: { code: '23505', message: 'duplicate key value violates unique constraint "uq_contest_author"' },
              }),
            }),
          }),
        }
      }
      if (table === 'works') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'w-1',
                  title: 'Race Story',
                  author_id: 'p-1',
                  publication_status: 'published',
                  visibility: 'public',
                  published_at: '2026-12-10T00:00:00.000Z',
                },
                error: null,
              }),
            }),
          }),
        }
      }
      throw new Error(`Unexpected table ${table}`)
    },
  })

  const dupRes = await executeSubmitContestEntry(
    { contestId: 'default-monthly-contest', workId: 'w-1' },
    {
      getAuthState: async () => ({ userId: 'clerk-1' }),
      createAdminClient: mockDupClient,
    }
  )

  assert.equal(queriedDefaultUuid, false, 'Must skip UUID lookup for default-monthly-contest placeholder')
  assert.equal(dupRes.success, false)
  assert.match(dupRes.message, /Only 1 manuscript is allowed per writer/i)

  const adminSrc = fs.readFileSync(path.join(rootDir, 'src/routes/secret-adminpanel.tsx'), 'utf8')
  const adminContestsSectionSrc = fs.readFileSync(path.join(rootDir, 'src/components/admin/AdminContestsSection.tsx'), 'utf8')
  const contestsRouteSrc = fs.readFileSync(path.join(rootDir, 'src/routes/writing-contests.tsx'), 'utf8')
  const writeIndexSrc = fs.readFileSync(path.join(rootDir, 'src/routes/write.index.tsx'), 'utf8')

  assert.ok(adminContestsSectionSrc.includes('adminContestData?.activeEntriesCount') && adminSrc.includes('applyAdminContestOverview'), 'Admin panel must auto-load and display activeEntriesCount')
  assert.ok(contestsRouteSrc.includes('getActiveContestServerFn') && contestsRouteSrc.includes('reloadWriterWorksFromDb()'), 'writing-contests must refresh live totalContestants & writerWorks after registration')
  assert.ok(writeIndexSrc.includes('Promise.all([loadContestStatus(true), reloadWriterWorksFromDb()])'), 'write.index must sync both contest status and writerWorks locks after registration')
})

test('Admin Unregistered Winner Declaration: Admin can declare and clear ANY platform story as winner, even if not registered in contest_entries', async () => {
  const now = new Date()
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
  const monthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59)).toISOString()

  const contestState = {
    id: 'contest-unreg-winner-test',
    title: 'The HatchPen Indie Writer Contest — ₹2,000 Cash Prize',
    slug: 'monthly-indie-contest',
    contest_type: 'monthly',
    theme: 'Open Theme',
    category_restriction: 'all',
    prize_inr: 2000,
    start_date: monthStart,
    end_date: monthEnd,
    status: 'active',
    winner_work_id: null,
  }

  const unregisteredWork = {
    id: 'unregistered-work-999',
    title: 'The Midnight Archivist',
    slug: 'the-midnight-archivist',
    cover_image_path: '/default-book-cover.webp',
    like_count: 84,
    view_count: 1200,
    publication_status: 'published',
    visibility: 'public',
    status: 'completed',
    category: { id: 'cat-1', name: 'Literary Fiction' },
    author: { id: 'auth-999', username: 'archivist_pen', display_name: 'Mira Sen', avatar_path: null },
  }

  const createMockClient = () => ({
    from(table) {
      if (table === 'contests') {
        return {
          select() {
            return {
              eq() {
                return {
                  maybeSingle: async () => ({ data: { ...contestState }, error: null }),
                  order() {
                    return {
                      limit() {
                        return { maybeSingle: async () => ({ data: { ...contestState }, error: null }) }
                      },
                    }
                  },
                }
              },
              or() {
                return {
                  order() {
                    return {
                      limit() {
                        return { maybeSingle: async () => ({ data: { ...contestState }, error: null }) }
                      },
                    }
                  },
                }
              },
              order() {
                return {
                  limit() {
                    return { maybeSingle: async () => ({ data: { ...contestState }, error: null }) }
                  },
                }
              },
            }
          },
          update(payload) {
            return {
              eq: async (_col, id) => {
                if (id === contestState.id) {
                  Object.assign(contestState, payload)
                }
                return { error: null }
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
                  order: async () => ({ data: [], error: null }),
                  eq: async () => ({ data: [], error: null }),
                }
              },
            }
          },
          update() {
            return {
              eq() {
                return { eq: async () => ({ error: null }) }
              },
            }
          },
        }
      }

      if (table === 'works') {
        return {
          select() {
            return {
              eq(_col, val) {
                return {
                  maybeSingle: async () => ({
                    data: val === unregisteredWork.id ? unregisteredWork : null,
                    error: null,
                  }),
                }
              },
              order() {
                return {
                  order() {
                    return {
                      limit() {
                        const listQuery = {
                          or: async () => ({ data: [unregisteredWork], error: null }),
                          then: (resolve, reject) =>
                            Promise.resolve({ data: [unregisteredWork], error: null }).then(resolve, reject),
                        }
                        return listQuery
                      },
                    }
                  },
                }
              },
            }
          },
        }
      }

      if (table === 'profiles') {
        return {
          select() {
            return {
              or() {
                return {
                  limit: async () => ({ data: [{ id: 'auth-999' }], error: null }),
                }
              },
            }
          },
        }
      }

      throw new Error(`Unexpected table ${table}`)
    },
  })

  // 1. Search candidate works returns unregistered platform story
  const candidates = await executeSearchAdminContestWorks('valid-token', 'Archivist', {
    verifyAdminToken: () => true,
    createAdminClient: createMockClient,
  })
  assert.equal(candidates.length, 1)
  assert.equal(candidates[0].id, unregisteredWork.id)
  assert.equal(candidates[0].title, 'The Midnight Archivist')

  // 2. Declare unregistered story as winner
  const declareRes = await executeSaveAdminContestConfig(
    'valid-token',
    {
      id: contestState.id,
      winnerWorkId: unregisteredWork.id,
      status: 'completed',
    },
    {
      verifyAdminToken: () => true,
      createAdminClient: createMockClient,
    }
  )
  assert.equal(declareRes.success, true)
  assert.equal(contestState.winner_work_id, unregisteredWork.id)
  assert.equal(contestState.status, 'completed')

  // 3. Admin overview & Public contest page resolve winnerWork with isRegisteredEntry=false
  const adminOverview = await executeGetAdminContestOverview('valid-token', {
    verifyAdminToken: () => true,
    createAdminClient: createMockClient,
  })
  assert.equal(adminOverview.winnerWork?.id, unregisteredWork.id)
  assert.equal(adminOverview.winnerWork?.title, 'The Midnight Archivist')
  assert.equal(adminOverview.winnerWork?.isRegisteredEntry, false)

  const publicData = await executeGetActiveContest('monthly-indie-contest', {
    createAdminClient: createMockClient,
  })
  assert.equal(publicData.contest?.winner_work_id, unregisteredWork.id)
  assert.equal(publicData.winnerWork?.id, unregisteredWork.id)
  assert.equal(publicData.winnerWork?.isRegisteredEntry, false)

  // 4. Clearing winner resets winner_work_id to null
  await executeSaveAdminContestConfig(
    'valid-token',
    {
      id: contestState.id,
      winnerWorkId: null,
      status: 'active',
    },
    {
      verifyAdminToken: () => true,
      createAdminClient: createMockClient,
    }
  )
  assert.equal(contestState.winner_work_id, null)
  assert.equal(contestState.status, 'active')

  // 5. Completed contest from previous month that has winner_work_id still exposes winnerWork
  // even when activeContest rolls over to current month default-monthly-contest
  const completedPrevMonthContest = {
    ...contestState,
    id: 'contest-prev-month-completed',
    start_date: '2026-12-01T00:00:00.000Z',
    end_date: '2026-12-31T23:59:59.999Z',
    status: 'completed',
    winner_work_id: unregisteredWork.id,
  }
  const createPrevMonthClient = () => {
    const base = createMockClient()
    return {
      from(table) {
        if (table === 'contests') {
          return {
            select: () => ({
              or: () => ({
                order: () => ({
                  limit: () => ({
                    maybeSingle: async () => ({ data: completedPrevMonthContest, error: null }),
                  }),
                }),
              }),
            }),
          }
        }
        return base.from(table)
      },
    }
  }

  const rolloverWithWinner = await executeGetActiveContest('monthly-indie-contest', {
    createAdminClient: createPrevMonthClient,
    now: new Date('2027-01-10T23:59:59.000Z'),
  })
  assert.equal(rolloverWithWinner.contest?.id, 'default-monthly-contest')
  assert.equal(rolloverWithWinner.winnerWork?.id, unregisteredWork.id)
  assert.equal(rolloverWithWinner.winnerWork?.contestMonthLabel, 'December 2026')

  // 5b. Starting 11th of the next month, previous month winner banner automatically hides
  const afterTenthWithWinner = await executeGetActiveContest('monthly-indie-contest', {
    createAdminClient: createPrevMonthClient,
    now: new Date('2027-01-11T00:00:00.000Z'),
  })
  assert.equal(afterTenthWithWinner.contest?.id, 'default-monthly-contest')
  assert.equal(afterTenthWithWinner.winnerWork, undefined, 'Winner banner must NOT appear after the 10th of the next month')

  // 6. UI invariants: AdminContestsSection includes any-story winner picker and /writing-contests emphasizes details with zero Sparkles
  const sectionSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/admin/AdminContestsSection.tsx'),
    'utf8'
  )
  const publicPageSrc = fs.readFileSync(
    path.join(rootDir, 'src/routes/writing-contests.tsx'),
    'utf8'
  )
  assert.ok(sectionSrc.includes('Declare Any Story as Winner'))
  assert.ok(sectionSrc.includes('searchContestCandidateWorks'))
  assert.ok(sectionSrc.includes('handleClearWinner'))
  assert.ok(publicPageSrc.includes('Previous Month Winner'))
  assert.ok(publicPageSrc.includes('Target Genre'))
  assert.ok(publicPageSrc.includes('Winning Rule: Max Verified Reader Likes'))
  assert.equal(publicPageSrc.includes('Sparkles'), false)
  assert.equal(sectionSrc.includes('Sparkles'), false)
})

test('AdminContestsSection: Active Participants includes month filter dropdown reusing DropdownSelect', () => {
  const sectionSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/admin/AdminContestsSection.tsx'),
    'utf8'
  )

  assert.ok(sectionSrc.includes('DropdownSelect'), 'Must reuse DropdownSelect from design-system')
  assert.ok(sectionSrc.includes('participantMonthOptions'), 'Must build participant month options')
  assert.ok(sectionSrc.includes('selectedParticipantMonth'), 'Must track selected participant month state')
  assert.ok(sectionSrc.includes('getUtcMonthKey'), 'Must group entries by UTC YYYY-MM month key')
  assert.ok(sectionSrc.includes('All Months'), 'Must include All Months option')
  assert.ok(sectionSrc.includes('Show All Months'), 'Empty filtered month must provide quick reset to All Months')
  assert.ok(sectionSrc.includes('displayedActiveParticipantsCount'), 'Header count must reflect selected month filter')
  assert.ok(sectionSrc.includes('formatEntryDate'), 'Entries should display submitted date for month verification')
  assert.equal(sectionSrc.includes('Sparkles'), false, 'Must not introduce Sparkles icons')
})

test('Admin Story Health: contests overview, candidate search, and admin works compute and display StoryHealthBadge', async () => {
  const longSynopsis = Array.from({ length: 55 }, (_, i) => `word${i + 1}`).join(' ')
  const mockClient = {
    from(table) {
      if (table === 'contests') {
        return {
          select() { return this },
          eq() { return this },
          order() { return this },
          limit() { return this },
          maybeSingle: async () => ({
            data: {
              id: 'contest-health-1',
              title: 'Health Test Contest',
              status: 'active',
              start_date: '2027-01-01T00:00:00.000Z',
              end_date: '2027-01-31T23:59:59.999Z',
              winner_work_id: 'w-incomplete',
              participant_boost_count: 0,
            },
            error: null,
          }),
        }
      }
      if (table === 'contest_entries') {
        return {
          select() { return this },
          eq() { return this },
          order: async () => ({
            data: [
              {
                id: 'entry-1',
                work_id: 'w-complete',
                author_id: 'a-1',
                upi_id: 'alice@upi',
                submitted_at: '2026-12-18T10:00:00.000Z',
                status: 'accepted',
                author: { id: 'a-1', username: 'alice', display_name: 'Alice' },
                work: {
                  id: 'w-complete',
                  title: 'Full Health Story',
                  slug: 'full-health-story',
                  cover_image_path: 'https://res.cloudinary.com/demo/image/upload/cover.webp',
                  description: longSynopsis,
                  like_count: 10,
                  visibility: 'public',
                  publication_status: 'published',
                  status: 'completed',
                  category: { id: 'c1', name: 'Novels' },
                  work_genres: [{ genres: { id: 'g1', name: 'Mystery' } }],
                  work_tags: [{ tags: { id: 't1', name: 'Suspense' } }],
                },
              },
              {
                id: 'entry-2',
                work_id: 'w-incomplete',
                author_id: 'a-2',
                upi_id: 'bob@upi',
                submitted_at: '2026-12-12T10:00:00.000Z',
                status: 'accepted',
                author: { id: 'a-2', username: 'bob', display_name: 'Bob' },
                work: {
                  id: 'w-incomplete',
                  title: 'Short Synopsis Story',
                  slug: 'short-synopsis-story',
                  cover_image_path: '/default-book-cover.webp',
                  description: 'Too short synopsis',
                  like_count: 5,
                  visibility: 'public',
                  publication_status: 'published',
                  status: 'ongoing',
                  category: { id: 'c2', name: 'Short Stories' },
                  work_genres: [{ genres: { id: 'g2', name: 'Drama' } }],
                  work_tags: [],
                },
              },
            ],
            error: null,
          }),
        }
      }
      if (table === 'works') {
        return {
          select() { return this },
          order() { return this },
          or() { return this },
          limit: async () => ({
            data: [
              {
                id: 'w-complete',
                title: 'Full Health Story',
                slug: 'full-health-story',
                cover_image_path: 'https://res.cloudinary.com/demo/image/upload/cover.webp',
                description: longSynopsis,
                like_count: 10,
                view_count: 100,
                visibility: 'public',
                publication_status: 'published',
                status: 'completed',
                category: { id: 'c1', name: 'Novels' },
                work_genres: [{ genres: { id: 'g1', name: 'Mystery' } }],
                work_tags: [{ tags: { id: 't1', name: 'Suspense' } }],
                author: { id: 'a-1', username: 'alice', display_name: 'Alice' },
              },
            ],
            error: null,
          }),
        }
      }
      throw new Error(`Unexpected table: ${table}`)
    },
  }

  const overview = await executeGetAdminContestOverview('valid-token', {
    verifyAdminToken: () => true,
    createAdminClient: () => mockClient,
  })
  const fullEntry = overview.entries.find((e) => e.work_id === 'w-complete')
  const incEntry = overview.entries.find((e) => e.work_id === 'w-incomplete')
  assert.equal(fullEntry?.work?.storyHealth?.percentage, 100)
  assert.equal(fullEntry?.work?.storyHealth?.isComplete, true)
  assert.equal(incEntry?.work?.storyHealth?.percentage, 40)
  assert.deepEqual(incEntry?.work?.storyHealth?.missingLabels, ['Cover Photo', 'Synopsis', 'Thematic Tags'])
  assert.equal(overview.winnerWork?.storyHealth?.percentage, 40)

  const candidates = await executeSearchAdminContestWorks('valid-token', '', {
    verifyAdminToken: () => true,
    createAdminClient: () => mockClient,
  })
  assert.equal(candidates[0]?.storyHealth?.percentage, 100)

  const contestSectionSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/admin/AdminContestsSection.tsx'),
    'utf8'
  )
  const worksSectionSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/admin/AdminWorksSection.tsx'),
    'utf8'
  )
  const badgeSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/admin/StoryHealthBadge.tsx'),
    'utf8'
  )
  assert.ok(contestSectionSrc.includes('StoryHealthBadge'))
  assert.ok(contestSectionSrc.includes('showMissingHint'))
  assert.ok(worksSectionSrc.includes('StoryHealthBadge'))
  assert.equal(badgeSrc.includes('Sparkles'), false)
})
