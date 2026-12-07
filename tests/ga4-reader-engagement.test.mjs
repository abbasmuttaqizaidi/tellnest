import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  DEFAULT_GA_MEASUREMENT_ID,
  buildChapterAnalyticsParams,
  buildStoryAnalyticsParams,
  ensureGoogleAnalyticsScript,
  normalizeContentType,
  resetAnalyticsDedupeCache,
  sanitizeAnalyticsParams,
  sanitizeAnalyticsPath,
  sanitizeAnalyticsUrl,
  shouldTrackWithGoogleAnalytics,
  trackAnalyticsEvent,
} from '../src/lib/googleAnalytics.ts'
import {
  ChapterReadingTrackerEngine,
  calculateMinActiveReadingSeconds,
} from '../src/lib/analytics/chapterReadingTracker.ts'
import {
  clearFunnelAttribution,
  clearPendingAuthMethod,
  getFunnelAttribution,
  getPendingAuthContext,
  hasTrackedPostSignupResume,
  hasTrackedSignupForUser,
  isNewlyRegisteredUser,
  markPostSignupResumePending,
  markPostSignupResumeTracked,
  markSignupTrackedForUser,
  matchesIntendedChapter,
  resolveSignupMethod,
  saveFunnelAttribution,
  setPendingAuthMethod,
} from '../src/lib/analytics/funnelAttribution.ts'

function createMockStorage() {
  const store = new Map()
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  }
}

function setupMockBrowser({ hostname = 'hatchpen.com', pathname = '/works/test-story', search = '' } = {}) {
  const localStorage = createMockStorage()
  const sessionStorage = createMockStorage()
  const headChildren = []
  const elementsById = new Map()
  const events = []

  const mockWindow = {
    location: {
      hostname,
      pathname,
      search,
      href: `https://${hostname}${pathname}${search}`,
      origin: `https://${hostname}`,
    },
    localStorage,
    sessionStorage,
    dataLayer: [],
    gtag: (...args) => {
      if (args[0] === 'event') {
        events.push({ name: args[1], params: args[2] })
      }
      mockWindow.dataLayer.push(args)
    },
  }

  const mockDocument = {
    title: 'HatchPen Test',
    visibilityState: 'visible',
    getElementById: (id) => elementsById.get(id) || null,
    createElement: (tag) => ({ tagName: tag.toUpperCase() }),
    head: {
      appendChild: (el) => {
        if (el.id) elementsById.set(el.id, el)
        headChildren.push(el)
        return el
      },
    },
  }

  globalThis.window = mockWindow
  globalThis.document = mockDocument

  return {
    mockWindow,
    mockDocument,
    events,
    headChildren,
    cleanup: () => {
      delete globalThis.window
      delete globalThis.document
      resetAnalyticsDedupeCache()
    },
  }
}

test('GA4 Centralized Service: SSR safety when window is undefined', () => {
  delete globalThis.window
  delete globalThis.document
  assert.equal(trackAnalyticsEvent('story_view', { story_id: 'w1', is_logged_in: false }), false)
  assert.equal(ensureGoogleAnalyticsScript(DEFAULT_GA_MEASUREMENT_ID), false)
})

test('GA4 Centralized Service: single initialization, blocked script tolerance & consent gating', () => {
  const env = setupMockBrowser()
  try {
    // Ensure script appends at most once
    assert.equal(ensureGoogleAnalyticsScript(DEFAULT_GA_MEASUREMENT_ID), true)
    assert.equal(ensureGoogleAnalyticsScript(DEFAULT_GA_MEASUREMENT_ID), true)
    assert.equal(env.headChildren.length, 1)
    assert.equal(env.headChildren[0].id, 'hatchpen-ga4-script')

    // Normal tracking works
    const sent = trackAnalyticsEvent('story_view', {
      story_id: 'work-1',
      story_title: 'The Cold Perimeter',
      is_logged_in: false,
    })
    assert.equal(sent, true)
    assert.equal(env.events.length, 1)

    // Respects consent opt-out via window flag & localStorage
    env.mockWindow[`ga-disable-${DEFAULT_GA_MEASUREMENT_ID}`] = true
    assert.equal(shouldTrackWithGoogleAnalytics('hatchpen.com', '/discover', DEFAULT_GA_MEASUREMENT_ID), false)
    assert.equal(trackAnalyticsEvent('story_view', { story_id: 'work-2', is_logged_in: false }), false)

    delete env.mockWindow[`ga-disable-${DEFAULT_GA_MEASUREMENT_ID}`]
    env.mockWindow.localStorage.setItem('hatchpen_analytics_consent', 'denied')
    assert.equal(shouldTrackWithGoogleAnalytics('hatchpen.com', '/discover', DEFAULT_GA_MEASUREMENT_ID), false)

    // Blocked / throwing gtag never crashes the app
    env.mockWindow.localStorage.removeItem('hatchpen_analytics_consent')
    env.mockWindow.gtag = () => {
      throw new Error('Blocked by browser extension')
    }
    assert.doesNotThrow(() => {
      trackAnalyticsEvent('story_view', { story_id: 'work-3', is_logged_in: true })
    })
  } finally {
    env.cleanup()
  }
})

test('GA4 Privacy & Parameter Hygiene: strips PII, undefined/null/NaN, and truncates long values', () => {
  const sanitized = sanitizeAnalyticsParams({
    story_id: 'work-123',
    story_title: 'A'.repeat(150),
    email: 'reader@example.com',
    phone_number: '+15551234567',
    real_name: 'Jane Doe',
    password: 'secret',
    token: 'tok_123',
    content: 'Full chapter prose that must never be sent',
    accidental_email_in_title: 'user@domain.com',
    empty_str: '   ',
    undef_val: undefined,
    null_val: null,
    nan_val: Number.NaN,
    reading_time_seconds: 14.7,
    is_logged_in: true,
  })

  assert.equal(sanitized.story_id, 'work-123')
  assert.equal(String(sanitized.story_title).length, 100)
  assert.equal(sanitized.reading_time_seconds, 15)
  assert.equal(sanitized.is_logged_in, true)
  assert.equal('email' in sanitized, false)
  assert.equal('phone_number' in sanitized, false)
  assert.equal('real_name' in sanitized, false)
  assert.equal('password' in sanitized, false)
  assert.equal('token' in sanitized, false)
  assert.equal('content' in sanitized, false)
  assert.equal('accidental_email_in_title' in sanitized, false)
  assert.equal('empty_str' in sanitized, false)
  assert.equal('undef_val' in sanitized, false)
  assert.equal('null_val' in sanitized, false)
  assert.equal('nan_val' in sanitized, false)

  assert.equal(
    sanitizeAnalyticsPath('/sso-callback', '?__clerk_handshake=abc&token=xyz&q=mystery'),
    '/sso-callback?q=mystery'
  )
  assert.equal(
    sanitizeAnalyticsUrl('https://hatchpen.com/login?redirect_url=%2Fread%2F1&email=test@a.com#hash'),
    'https://hatchpen.com/login?redirect_url=%2Fread%2F1'
  )
})

test('GA4 Metadata Builders: normalizes content_type and extracts stable story/chapter fields', () => {
  assert.equal(normalizeContentType('Novels', 'novels'), 'novel')
  assert.equal(normalizeContentType('Short Stories', 'short-stories'), 'short_story')
  assert.equal(normalizeContentType('Poetry', 'poetry'), 'poem')
  assert.equal(normalizeContentType('Essays', 'essays'), 'essay')

  const work = {
    id: '11111111-2222-3333-4444-555555555555',
    title: 'The Glass Lantern',
    slug: 'the-glass-lantern',
    genre: 'Mystery',
    category: 'Novels',
    categorySlug: 'novels',
    language: 'English',
    author: { id: 'author-99' },
  }
  const chapter = { id: 'ch-1', number: 1, title: 'Echoes in the Harbor' }

  const storyParams = buildStoryAnalyticsParams(work, false)
  assert.deepEqual(storyParams, {
    story_id: '11111111-2222-3333-4444-555555555555',
    story_title: 'The Glass Lantern',
    story_slug: 'the-glass-lantern',
    genre: 'Mystery',
    content_type: 'novel',
    language: 'English',
    author_id: 'author-99',
    is_logged_in: false,
  })

  const chParams = buildChapterAnalyticsParams(work, chapter, {
    isLoggedIn: false,
    isFreeChapter: true,
  })
  assert.deepEqual(chParams, {
    ...storyParams,
    chapter_id: 'ch-1',
    chapter_number: 1,
    chapter_title: 'Echoes in the Harbor',
    is_free_chapter: true,
  })
})

test('ChapterReadingTrackerEngine: enforces container progress, active time, hidden tab pause, and completion gating', () => {
  const started = []
  const milestones = []
  const completed = []

  // 360 words at 12 wps => 30s minimum required active reading time
  assert.equal(calculateMinActiveReadingSeconds(360), 30)
  assert.equal(calculateMinActiveReadingSeconds(40), 5) // Floor
  assert.equal(calculateMinActiveReadingSeconds(5000), 60) // Cap

  let t = 1_000_000
  const engine = new ChapterReadingTrackerEngine({
    wordCount: 360, // minRequiredSeconds = 30s
    isTabVisible: true,
    isBlockedByModal: false,
    callbacks: {
      onStart: () => started.push(t),
      onProgress: (m, sec) => milestones.push({ m, sec }),
      onComplete: (sec) => completed.push(sec),
    },
  })

  // Tall chapter (height 2000px, viewport 800px)
  engine.updateViewportMetrics({ top: 100, height: 2000, bottom: 2100 }, 800, t)
  assert.equal(started.length, 1)

  // Immediate scroll-to-bottom at t+1s must NOT mark 100% or chapter_complete!
  t += 1000
  engine.updateViewportMetrics({ top: -1200, height: 2000, bottom: 800 }, 800, t)
  engine.setEndVisible(true, t)
  assert.equal(completed.length, 0)
  assert.equal(milestones.some((x) => x.m === 100), false)

  // Tab becomes hidden for 60 seconds -> active reading time MUST pause!
  engine.setTabVisible(false, t)
  t += 60_000
  engine.tick(t)
  assert.equal(engine.getSnapshot().activeReadingSeconds, 1)
  assert.equal(completed.length, 0)

  // Tab becomes visible again; advance active reading time in 4s ticks up to 30s total
  engine.setTabVisible(true, t)
  for (let i = 0; i < 8; i++) {
    t += 4000
    engine.tick(t)
  }

  // Now active time >= 30s AND end is visible -> all milestones fired ONCE, chapter_complete fired ONCE
  assert.deepEqual(
    milestones.map((x) => x.m),
    [25, 50, 75, 90, 100]
  )
  assert.equal(completed.length, 1)
  assert.ok(completed[0] >= 30)

  // Repeated scroll / observer / tick callbacks must NOT duplicate any event
  t += 5000
  engine.updateViewportMetrics({ top: -1200, height: 2000, bottom: 800 }, 800, t)
  engine.tick(t)
  assert.equal(started.length, 1)
  assert.equal(milestones.length, 5)
  assert.equal(completed.length, 1)
  engine.destroy()
})

test('ChapterReadingTrackerEngine: handles short chapters without scrolling cleanly', () => {
  const started = []
  const milestones = []
  const completed = []

  let t = 5_000_000
  const engine = new ChapterReadingTrackerEngine({
    wordCount: 96, // 96 / 12 = 8s minimum required
    isTabVisible: true,
    isBlockedByModal: false,
    callbacks: {
      onStart: () => started.push(t),
      onProgress: (m, sec) => milestones.push({ m, sec }),
      onComplete: (sec) => completed.push(sec),
    },
  })

  // Entire chapter fits in viewport (height 300px, top 120px, bottom 420px <= 800px)
  engine.updateViewportMetrics({ top: 120, height: 300, bottom: 420 }, 800, t)
  assert.equal(engine.getSnapshot().isShortChapter, true)
  assert.equal(started.length, 1)
  // Must NOT burst milestones at 0s!
  assert.equal(milestones.length, 0)
  assert.equal(completed.length, 0)

  // Advance 2s -> 25% milestone (8 * 0.25 = 2s)
  t += 2000
  engine.tick(t)
  assert.deepEqual(milestones.map((x) => x.m), [25])

  // Advance 2s more (total 4s) -> 50%
  t += 2000
  engine.tick(t)
  assert.deepEqual(milestones.map((x) => x.m), [25, 50])

  // Advance 4s more (total 8s) -> 75%, 90%, 100%, complete
  t += 4000
  engine.tick(t)
  assert.deepEqual(milestones.map((x) => x.m), [25, 50, 75, 90, 100])
  assert.equal(completed.length, 1)
  engine.destroy()
})

test('ChapterReadingTrackerEngine: pauses while blocked by modal', () => {
  const started = []
  let t = 2_000_000
  const engine = new ChapterReadingTrackerEngine({
    wordCount: 120,
    isTabVisible: true,
    isBlockedByModal: true,
    callbacks: {
      onStart: () => started.push(t),
      onProgress: () => {},
      onComplete: () => {},
    },
  })

  engine.updateViewportMetrics({ top: 100, height: 1500, bottom: 1600 }, 800, t)
  t += 10_000
  engine.tick(t)
  // Blocked by modal: chapter_start must not fire and active time must remain 0
  assert.equal(started.length, 0)
  assert.equal(engine.getSnapshot().activeReadingSeconds, 0)

  // Dismiss modal -> starts immediately
  engine.setBlockedByModal(false, t)
  assert.equal(started.length, 1)
  engine.destroy()
})

test('Funnel Attribution & Sign-Up Detection: preserves attribution across OAuth redirect and prevents duplicates', () => {
  const env = setupMockBrowser()
  try {
    saveFunnelAttribution({
      storyId: 'work-abc',
      storyTitle: 'Midnight Library',
      storySlug: 'midnight-library',
      genre: 'Fantasy',
      contentType: 'novel',
      language: 'English',
      authorId: 'auth-1',
      chapterId: 'ch-2',
      chapterNumber: 2,
      chapterTitle: 'The Second Door',
      isFreeChapter: false,
      targetPath: '/read/midnight-library/ch-2',
      signupSource: 'reader_gate',
    })
    setPendingAuthMethod('google')

    // Simulate redirect: sessionStorage/localStorage retains attribution
    const loadedAttr = getFunnelAttribution()
    assert.ok(loadedAttr)
    assert.equal(loadedAttr.storyId, 'work-abc')
    assert.equal(loadedAttr.chapterId, 'ch-2')
    assert.equal(loadedAttr.signupSource, 'reader_gate')
    assert.equal(getPendingAuthContext().method, 'google')

    const now = Date.now()
    // Returning user from 10 days ago must NOT be marked as newly registered
    const returningUser = {
      id: 'user_returning',
      createdAt: new Date(now - 10 * 24 * 60 * 60 * 1000),
      lastSignInAt: new Date(now),
      externalAccounts: [{ provider: 'google' }],
    }
    assert.equal(
      isNewlyRegisteredUser(returningUser, { hasPendingAuthFlow: true, nowMs: now }),
      false
    )

    // Newly registered user (even with client clock skew, createdAt == lastSignInAt) MUST be detected
    const newUser = {
      id: 'user_new_1',
      createdAt: new Date(now - 3_600_000), // Simulate 1h client clock skew vs Clerk server
      lastSignInAt: new Date(now - 3_595_000), // 5s after createdAt on Clerk server
      externalAccounts: [{ provider: 'oauth_google' }],
    }
    assert.equal(
      isNewlyRegisteredUser(newUser, { hasPendingAuthFlow: true, nowMs: now }),
      true
    )
    assert.equal(resolveSignupMethod(newUser, 'google'), 'google')

    // Once marked tracked, subsequent refreshes/re-renders must NEVER fire sign_up again
    markSignupTrackedForUser(newUser.id)
    assert.equal(hasTrackedSignupForUser(newUser.id), true)
    assert.equal(
      isNewlyRegisteredUser(newUser, { serverIsNewUser: true, hasPendingAuthFlow: true, nowMs: now }),
      false
    )

    // Post-signup reading resume matching
    markPostSignupResumePending('google')
    const resumeAttr = getFunnelAttribution()
    assert.equal(matchesIntendedChapter(resumeAttr, 'work-abc', 'ch-2', 'midnight-library'), true)
    assert.equal(matchesIntendedChapter(resumeAttr, 'work-other', 'ch-9', 'other'), false)

    markPostSignupResumeTracked(newUser.id, 'ch-2')
    assert.equal(hasTrackedPostSignupResume(newUser.id, 'ch-2'), true)

    clearPendingAuthMethod()
    clearFunnelAttribution()
    assert.equal(getFunnelAttribution(), null)
  } finally {
    env.cleanup()
  }
})

test('GA4 Deduplication Window: blocks StrictMode/rapid duplicates while allowing repeat visits', () => {
  const env = setupMockBrowser()
  try {
    const first = trackAnalyticsEvent(
      'story_view',
      { story_id: 'w1', is_logged_in: false },
      { dedupeKey: 'story_view:w1', dedupeWindowMs: 2500 }
    )
    const second = trackAnalyticsEvent(
      'story_view',
      { story_id: 'w1', is_logged_in: false },
      { dedupeKey: 'story_view:w1', dedupeWindowMs: 2500 }
    )
    assert.equal(first, true)
    assert.equal(second, false)
    assert.equal(env.events.length, 1)

    // Different story or revisit after cache reset succeeds
    resetAnalyticsDedupeCache()
    const revisit = trackAnalyticsEvent(
      'story_view',
      { story_id: 'w1', is_logged_in: true },
      { dedupeKey: 'story_view:w1', dedupeWindowMs: 2500 }
    )
    assert.equal(revisit, true)
    assert.equal(env.events.length, 2)
  } finally {
    env.cleanup()
  }
})

test('Component & Route Wiring Invariants: story_view, reader funnel, bookmark confirmation, and sign_up', () => {
  const rootDir = process.cwd()
  const worksCode = fs.readFileSync(path.join(rootDir, 'src/routes/works.$workId.tsx'), 'utf8')
  const readerCode = fs.readFileSync(path.join(rootDir, 'src/routes/read.$workId.$chapterId.tsx'), 'utf8')
  const appCtxCode = fs.readFileSync(path.join(rootDir, 'src/context/AppContext.tsx'), 'utf8')
  const trackerCode = fs.readFileSync(path.join(rootDir, 'src/components/GoogleAnalyticsTracker.tsx'), 'utf8')

  // Story view & fixed isWorkSaved
  assert.ok(worksCode.includes("trackAnalyticsEvent(\n      'story_view'"), 'works.$workId.tsx must track story_view')
  assert.ok(!worksCode.includes('isSavedWork('), 'works.$workId.tsx must use isWorkSaved, not undefined isSavedWork')

  // Reader events & end sentinel inside <article>
  assert.ok(readerCode.includes('useChapterReadingAnalytics('), 'ReaderPage must wire useChapterReadingAnalytics')
  assert.ok(readerCode.includes("trackAnalyticsEvent(\n      'signup_prompt_view'"), 'ReaderPage must track signup_prompt_view')
  assert.ok(readerCode.includes("trackAnalyticsEvent(\n                  'next_chapter_click'"), 'ReaderPage must track next_chapter_click')
  assert.ok(readerCode.includes("trackAnalyticsEvent(\n        'post_signup_reading_resume'"), 'ReaderPage must track post_signup_reading_resume')
  assert.ok(readerCode.includes('data-chapter-end-sentinel="true"'), 'ReaderPage must place chapter end sentinel inside <article>')

  // Bookmark fires strictly on confirmed server save (res?.success && res?.isSaved === true)
  assert.ok(appCtxCode.includes('res?.success && res?.isSaved === true'), 'AppContext must only fire story_bookmark after server confirms save')
  assert.ok(appCtxCode.includes("'story_bookmark'"), 'AppContext must track story_bookmark')

  // Tracker preserves page_view and tracks sign_up on confirmation
  assert.ok(trackerCode.includes("'page_view'"), 'GoogleAnalyticsTracker must preserve page_view')
  assert.ok(trackerCode.includes("'sign_up'"), 'GoogleAnalyticsTracker must track sign_up after auth confirmation')
})
