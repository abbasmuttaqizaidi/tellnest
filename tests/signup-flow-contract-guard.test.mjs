import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import {
  clearClientSession,
  clearOAuthInFlight,
  extractClerkErrorMessage,
  hasActiveClientSession,
  hasLikelyClientSessionOnHome,
  hasPendingClerkOAuthState,
  isOAuthInFlightActive,
  isRecoverableClerkCallbackError,
  markClientSessionActive,
  markOAuthInFlight,
  OAUTH_IN_FLIGHT_TTL_MS,
} from '../src/lib/authSession.ts'

function createMockStorage() {
  const store = new Map()
  return {
    get length() {
      return store.size
    },
    key(index) {
      return Array.from(store.keys())[index] ?? null
    },
    getItem(k) {
      return store.has(k) ? store.get(k) : null
    },
    setItem(k, v) {
      store.set(k, String(v))
    },
    removeItem(k) {
      store.delete(k)
    },
    clear() {
      store.clear()
    },
  }
}

function createMockDocument(initialCookie = '') {
  const jar = new Map()
  if (initialCookie) {
    for (const pair of initialCookie.split(';')) {
      const idx = pair.indexOf('=')
      if (idx > 0) {
        jar.set(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim())
      }
    }
  }
  return {
    get cookie() {
      return Array.from(jar.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join('; ')
    },
    set cookie(val) {
      const firstPart = String(val).split(';')[0]
      const eqIdx = firstPart.indexOf('=')
      if (eqIdx === -1) return
      const name = firstPart.slice(0, eqIdx).trim()
      const value = firstPart.slice(eqIdx + 1).trim()
      if (val.includes('expires=Thu, 01 Jan 1970') || value === '') {
        jar.delete(name)
      } else {
        jar.set(name, value)
      }
    },
  }
}

test('Signup Flow Contract 1: All OAuth launchers mark in-flight, mount CAPTCHA anchors, and point callbacks to /sso-callback', () => {
  const authModal = fs.readFileSync(path.resolve('src/components/AuthModal.tsx'), 'utf8')
  const writeModal = fs.readFileSync(path.resolve('src/components/PublicWriteModal.tsx'), 'utf8')
  const loginPage = fs.readFileSync(path.resolve('src/routes/login.tsx'), 'utf8')
  const companyCard = fs.readFileSync(path.resolve('src/components/CompanyStudioAuthCard.tsx'), 'utf8')

  for (const [name, code] of [
    ['AuthModal.tsx', authModal],
    ['PublicWriteModal.tsx', writeModal],
    ['login.tsx', loginPage],
    ['CompanyStudioAuthCard.tsx', companyCard],
  ]) {
    assert.ok(code.includes("new URL('/sso-callback', origin)"), `${name} must redirect OAuth to /sso-callback`)
    assert.ok(code.includes('markOAuthInFlight()'), `${name} must mark OAuth in-flight before redirecting`)
    assert.ok(
      code.includes('authenticateWithRedirect'),
      `${name} must initiate Clerk OAuth via authenticateWithRedirect`
    )
  }

  for (const [name, code] of [
    ['AuthModal.tsx', authModal],
    ['PublicWriteModal.tsx', writeModal],
    ['login.tsx', loginPage],
  ]) {
    assert.ok(code.includes('id="clerk-captcha"'), `${name} must render #clerk-captcha container`)
    const handlerStart = code.indexOf('const handleGoogleLogin')
    assert.ok(handlerStart !== -1, `${name} must define handleGoogleLogin`)
    const handlerBlock = code.slice(handlerStart, handlerStart + 4500)
    assert.ok(
      handlerBlock.includes('authenticateWithRedirect('),
      `${name} handleGoogleLogin must invoke authenticateWithRedirect`
    )
    assert.ok(
      !handlerBlock.includes('markClientSessionActive('),
      `${name} handleGoogleLogin must NEVER call markClientSessionActive() before OAuth redirect finishes`
    )
  }

  assert.ok(writeModal.includes('useSignUp()'), 'PublicWriteModal must import and invoke useSignUp()')
})

test('Signup Flow Contract 2: Root ClerkProvider and OneTap route users cleanly without loops', () => {
  const rootCode = fs.readFileSync(path.resolve('src/routes/__root.tsx'), 'utf8')
  const oneTapCode = fs.readFileSync(path.resolve('src/components/GoogleOneTapPrompt.tsx'), 'utf8')

  assert.ok(rootCode.includes('signInUrl="/login"'), 'ClerkProvider must configure signInUrl="/login"')
  assert.ok(rootCode.includes('signUpUrl="/login"'), 'ClerkProvider must configure signUpUrl="/login"')
  assert.ok(rootCode.includes('signInFallbackRedirectUrl="/"'), 'ClerkProvider must keep signInFallbackRedirectUrl="/"')
  assert.ok(rootCode.includes('signUpFallbackRedirectUrl="/"'), 'ClerkProvider must keep signUpFallbackRedirectUrl="/"')

  assert.ok(oneTapCode.includes('signInForceRedirectUrl="/sso-callback"'), 'GoogleOneTap must route signIn via /sso-callback')
  assert.ok(oneTapCode.includes('signUpForceRedirectUrl="/sso-callback"'), 'GoogleOneTap must route signUp via /sso-callback')
  assert.ok(oneTapCode.includes('isExcludedOneTapRoute'), 'GoogleOneTap must exclude auth callback and onboarding routes')
})

test('Signup Flow Contract 3: /sso-callback and /login preserve transferable OAuth sign-ups, CAPTCHA recovery, and onboarding handoff', () => {
  const ssoCode = fs.readFileSync(path.resolve('src/routes/sso-callback.tsx'), 'utf8')
  const loginCode = fs.readFileSync(path.resolve('src/routes/login.tsx'), 'utf8')
  const onboardingCode = fs.readFileSync(path.resolve('src/routes/onboarding.tsx'), 'utf8')

  // SSO callback core invariants
  assert.ok(ssoCode.includes('id="clerk-captcha"'), 'sso-callback must render #clerk-captcha')
  assert.ok(ssoCode.includes('hasPendingClerkOAuthState(clerk)'), 'sso-callback must inspect Clerk pending OAuth state')
  assert.ok(ssoCode.includes('isRecoverableClerkCallbackError'), 'sso-callback must auto-retry recoverable Turnstile/transfer errors')
  assert.ok(ssoCode.includes('extractClerkErrorMessage'), 'sso-callback must extract both API and captchaError messages')
  assert.ok(ssoCode.includes('handleManualRetry'), 'sso-callback must provide in-place Retry Account Setup when transfer is pending')
  assert.ok(ssoCode.includes('shouldProcessClerkRedirect'), 'sso-callback must gate AuthenticateWithRedirectCallback when session exists')
  assert.ok(ssoCode.includes('__internal_navigateOnSetActive: holdNavigationOnSetActive'), 'sso-callback must hold premature Clerk navigation')
  assert.ok(ssoCode.includes("safeRedirect('/onboarding')"), 'sso-callback must route standard new users to /onboarding')

  // Login continuation invariants
  assert.ok(loginCode.includes("firstFactorStatus === 'transferable'"), 'login.tsx must resume transferable sign-ins')
  assert.ok(loginCode.includes('pendingSignUp.create({ transfer: true })'), 'login.tsx must create sign-up from transferable sign-in')
  assert.ok(loginCode.includes("pendingSignUp?.status === 'missing_requirements'"), 'login.tsx must resume missing_requirements sign-ups')

  // Onboarding invariants
  assert.ok(onboardingCode.includes('getUserOnboardingStatusServerFn'), 'onboarding.tsx must read DB onboarding state')
  assert.ok(onboardingCode.includes('saveUserOnboardingServerFn'), 'onboarding.tsx must persist onboarding completion')
})

test('Signup Flow Contract 4: Public "/" route renders zero skeletons and signed-in users never see PublicHome', () => {
  const indexCode = fs.readFileSync(path.resolve('src/routes/index.tsx'), 'utf8')
  const publicHomeCode = fs.readFileSync(path.resolve('src/components/home/PublicHome.tsx'), 'utf8')
  const headerCode = fs.readFileSync(path.resolve('src/components/Header.tsx'), 'utf8')

  assert.ok(!indexCode.includes('PublicHomeSkeleton'), 'index.tsx must never render PublicHomeSkeleton')
  assert.ok(
    indexCode.includes('hasLikelyClientSessionOnHome() ? <LoggedInHomeSkeleton /> : <PublicHome />'),
    'HomePendingComponent must render PublicHome for guests and LoggedInHomeSkeleton for signed-in users'
  )
  assert.ok(
    indexCode.includes('if (isUserLoaded && isSignedIn)') && indexCode.includes('<LoggedInHomeSkeleton />'),
    'HomePage must protect signed-in users from seeing PublicHome'
  )
  assert.ok(publicHomeCode.includes('showSkeleton={false}'), 'PublicHome must disable section skeletons on public "/"')
  assert.ok(headerCode.includes('hasLikelyClientSessionOnHome'), 'Header must align "/" auth detection with HomePage')
})

test('Signup Flow Runtime Contract: authSession helpers behave deterministically across OAuth, transfer, logout, and home gating', () => {
  const origWindow = globalThis.window
  const origDocument = globalThis.document
  const origSessionStorage = globalThis.sessionStorage
  const origLocalStorage = globalThis.localStorage

  try {
    const sessionStorage = createMockStorage()
    const localStorage = createMockStorage()
    const mockDocument = createMockDocument('')
    globalThis.window = {
      location: { search: '', hash: '', pathname: '/' },
      dispatchEvent: () => true,
      CustomEvent: class CustomEvent {
        constructor(type) {
          this.type = type
        }
      },
    }
    globalThis.document = mockDocument
    globalThis.sessionStorage = sessionStorage
    globalThis.localStorage = localStorage

    // 1. Fresh public visitor on "/": zero session indicators
    assert.equal(hasActiveClientSession(), false)
    assert.equal(hasLikelyClientSessionOnHome(false), false)

    // 2. Abandoned OAuth flag in storage must NOT mark "/" home as signed-in without session cookie/marker
    const t0 = Date.now()
    markOAuthInFlight(t0)
    assert.equal(isOAuthInFlightActive(t0 + 1000), true)
    assert.equal(hasActiveClientSession(), true)
    assert.equal(hasLikelyClientSessionOnHome(false), false)

    // Expire past TTL -> clears cleanly
    assert.equal(isOAuthInFlightActive(t0 + OAUTH_IN_FLIGHT_TTL_MS + 1000), false)

    // 3. Real active session with Clerk cookie + HatchPen marker -> true on "/"
    mockDocument.cookie = '__session=jwt_token; path=/'
    markClientSessionActive()
    assert.equal(hasActiveClientSession(), true)
    assert.equal(hasLikelyClientSessionOnHome(false), true)

    // 4. Signed-out Clerk __client_uat=0 overrides stale __session cookie
    mockDocument.cookie = '__client_uat=0; path=/'
    assert.equal(hasActiveClientSession(), false)
    assert.equal(hasLikelyClientSessionOnHome(false), false)

    // 5. Cleanup via clearClientSession / clearOAuthInFlight
    clearOAuthInFlight()
    clearClientSession()
    assert.equal(hasActiveClientSession(), false)

    // 6. Transferable & error recovery helpers
    assert.equal(
      hasPendingClerkOAuthState({ client: { signIn: { firstFactorVerification: { status: 'transferable' } } } }),
      true
    )
    assert.equal(isRecoverableClerkCallbackError({ captchaError: 'captcha_script_failed_to_load' }), true)
    assert.equal(isRecoverableClerkCallbackError({ errors: [{ code: 'external_account_not_found' }] }), false)
    assert.equal(
      extractClerkErrorMessage({ captchaError: 'captcha_script_failed_to_load' }),
      'Security verification could not load on this connection. Please retry.'
    )
  } finally {
    globalThis.window = origWindow
    globalThis.document = origDocument
    globalThis.sessionStorage = origSessionStorage
    globalThis.localStorage = origLocalStorage
  }
})
