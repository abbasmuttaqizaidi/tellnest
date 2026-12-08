import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  OAUTH_IN_FLIGHT_TTL_MS,
  clearOAuthInFlight,
  hasActiveClientSession,
  isOAuthInFlightActive,
  markOAuthInFlight,
} from '../src/lib/authSession.ts'

function createStorage() {
  const map = new Map()
  return {
    get length() {
      return map.size
    },
    key: (idx) => Array.from(map.keys())[idx] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  }
}

function withMockBrowser(fn) {
  const localStorage = createStorage()
  const sessionStorage = createStorage()
  const mockWindow = {
    location: { search: '', hash: '', pathname: '/' },
    localStorage,
    sessionStorage,
    dispatchEvent: () => {},
  }
  const mockDocument = { cookie: '' }
  globalThis.window = mockWindow
  globalThis.document = mockDocument
  globalThis.localStorage = localStorage
  globalThis.sessionStorage = sessionStorage
  try {
    return fn({ mockWindow, mockDocument, localStorage, sessionStorage })
  } finally {
    delete globalThis.window
    delete globalThis.document
    delete globalThis.localStorage
    delete globalThis.sessionStorage
  }
}

test('Mobile OAuth In-Flight Tracking: survives sessionStorage loss within TTL and expires cleanly', () => {
  withMockBrowser(({ sessionStorage, localStorage }) => {
    const t0 = Date.now()
    markOAuthInFlight(t0)

    assert.equal(isOAuthInFlightActive(t0 + 5_000), true)
    assert.equal(hasActiveClientSession(), true)

    // Simulate mobile WebView/tab switch wiping sessionStorage while localStorage persists
    sessionStorage.clear()
    assert.equal(isOAuthInFlightActive(t0 + 10_000), true, 'Must recover in-flight state from localStorage within TTL')

    // Simulate TTL expiration (cancelled OAuth > 3 minutes ago)
    assert.equal(
      isOAuthInFlightActive(t0 + OAUTH_IN_FLIGHT_TTL_MS + 1000),
      false,
      'Must expire OAuth in-flight marker after TTL'
    )
    assert.equal(localStorage.getItem('hatchpen_oauth_in_flight'), null, 'Expired OAuth marker must be cleaned up')

    // Explicit logout overrides everything
    markOAuthInFlight(t0)
    sessionStorage.setItem('hatchpen_just_logged_out', 'true')
    assert.equal(isOAuthInFlightActive(t0 + 1000), false)
    assert.equal(hasActiveClientSession(), false)

    sessionStorage.removeItem('hatchpen_just_logged_out')
    clearOAuthInFlight()
    assert.equal(isOAuthInFlightActive(t0 + 1000), false)
  })
})

test('SSO Callback Mobile Hardening: eliminates 8s "/" abort race and points auth fallbacks to /login', () => {
  const ssoCode = fs.readFileSync(path.resolve('src/routes/sso-callback.tsx'), 'utf8')

  assert.ok(!ssoCode.includes("safeRedirect('/')\n    }, 8000)"), 'Must NOT abort Clerk OAuth callback at 8s to "/"')
  assert.ok(ssoCode.includes('continueSignUpUrl="/login"'), 'continueSignUpUrl must NOT point to PublicHome "/"')
  assert.ok(ssoCode.includes('signInUrl="/login"'), 'signInUrl must point to /login')
  assert.ok(ssoCode.includes('signUpUrl="/login"'), 'signUpUrl must point to /login')
  assert.ok(ssoCode.includes('clerk?.loaded'), 'Direct visit & stall checks must wait for clerk.loaded')
  assert.ok(ssoCode.includes('isOAuthInFlightActive()'), 'Must recognize TTL-backed OAuth in-flight state')
})

test('ClerkProvider & HomePage: auth URLs point to /login and HomePage waits for clerk.loaded', () => {
  const rootCode = fs.readFileSync(path.resolve('src/routes/__root.tsx'), 'utf8')
  const indexCode = fs.readFileSync(path.resolve('src/routes/index.tsx'), 'utf8')

  assert.ok(rootCode.includes('signInUrl="/login"'), 'ClerkProvider signInUrl must be /login, not /')
  assert.ok(rootCode.includes('signUpUrl="/login"'), 'ClerkProvider signUpUrl must be /login, not /')

  assert.ok(
    indexCode.includes('const isClientClerkLoaded = Boolean(clerk?.loaded) && isUserLoaded'),
    'HomePage must verify clerk.loaded alongside isUserLoaded'
  )
  assert.ok(
    indexCode.includes('if (isClientClerkLoaded && !isSignedIn && hasClientSession)'),
    'HomePage must NOT clear client session before clerk.loaded confirms signed-out state'
  )
  assert.ok(
    indexCode.includes('isOAuthInFlightActive()'),
    'HomePage grace period must use isOAuthInFlightActive() across mobile redirects'
  )
})

test('OAuth Launchers: mark OAuth in-flight without falsely marking session active pre-auth', () => {
  for (const file of [
    'src/components/AuthModal.tsx',
    'src/routes/login.tsx',
    'src/components/PublicWriteModal.tsx',
    'src/components/CompanyStudioAuthCard.tsx',
  ]) {
    const code = fs.readFileSync(path.resolve(file), 'utf8')
    assert.ok(code.includes('markOAuthInFlight()'), `${file} must call markOAuthInFlight() before OAuth redirect`)
  }
})
