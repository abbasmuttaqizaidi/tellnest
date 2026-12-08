import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { isExcludedOneTapRoute, resolveOneTapRouteContext } from '../src/lib/googleOneTap.ts'

test('Google One Tap Route Exclusion: skips callback and onboarding routes while allowing all other routes', () => {
  assert.equal(isExcludedOneTapRoute('/sso-callback'), true)
  assert.equal(isExcludedOneTapRoute('/sso-callback/extra'), true)
  assert.equal(isExcludedOneTapRoute('/onboarding'), true)
  assert.equal(isExcludedOneTapRoute('/onboarding/step-2'), true)

  assert.equal(isExcludedOneTapRoute('/'), false)
  assert.equal(isExcludedOneTapRoute('/discover'), false)
  assert.equal(isExcludedOneTapRoute('/login'), false)
  assert.equal(isExcludedOneTapRoute('/works/the-season-we-fell'), false)
  assert.equal(isExcludedOneTapRoute('/read/the-season-we-fell/ch-1'), false)
  assert.equal(isExcludedOneTapRoute('/write'), false)
  assert.equal(isExcludedOneTapRoute('/write/new'), false)
  assert.equal(isExcludedOneTapRoute('/company/acme/signup'), false)
})

test('Google One Tap Route Context: preserves reader gate, company studio, login returnUrl, and standard routes safely', () => {
  const homeCtx = resolveOneTapRouteContext('/', '')
  assert.deepEqual(homeCtx, {
    returnUrl: null,
    signupSource: 'standard',
    preserveCompanyContext: false,
    funnelSource: 'home_one_tap',
  })

  const discoverCtx = resolveOneTapRouteContext('/discover', '?genre=thriller')
  assert.deepEqual(discoverCtx, {
    returnUrl: '/discover?genre=thriller',
    signupSource: 'standard',
    preserveCompanyContext: false,
    funnelSource: 'global_one_tap',
  })

  const readCtx = resolveOneTapRouteContext('/read/my-story/ch-2', '')
  assert.deepEqual(readCtx, {
    returnUrl: '/read/my-story/ch-2',
    signupSource: 'reader_gate',
    preserveCompanyContext: false,
    funnelSource: 'reader_gate',
  })

  const loginCtx = resolveOneTapRouteContext('/login', '?redirect_url=%2Fread%2Fbook%2Fch-1')
  assert.deepEqual(loginCtx, {
    returnUrl: '/read/book/ch-1',
    signupSource: 'reader_gate',
    preserveCompanyContext: false,
    funnelSource: 'login_page',
  })

  const unsafeLoginCtx = resolveOneTapRouteContext('/login', '?redirect_url=https://evil.com')
  assert.equal(unsafeLoginCtx.returnUrl, null)
  assert.equal(unsafeLoginCtx.signupSource, 'standard')

  const companyCtx = resolveOneTapRouteContext('/company/tech-times/signup', '')
  assert.deepEqual(companyCtx, {
    returnUrl: '/company/tech-times',
    signupSource: 'standard',
    preserveCompanyContext: true,
    funnelSource: 'company_studio',
  })
})

test('Google One Tap Architecture & Invariants: lazy mount in __root.tsx, prompt guards, and callback cleanup', () => {
  const rootCode = fs.readFileSync(path.resolve('src/routes/__root.tsx'), 'utf-8')
  const promptCode = fs.readFileSync(path.resolve('src/components/GoogleOneTapPrompt.tsx'), 'utf-8')
  const callbackCode = fs.readFileSync(path.resolve('src/routes/sso-callback.tsx'), 'utf-8')
  const headerCode = fs.readFileSync(path.resolve('src/components/Header.tsx'), 'utf-8')

  // 1. Lazy-loaded inside Suspense in __root.tsx and guarded by Clerk key & server auth
  assert.ok(
    rootCode.includes("React.lazy(() =>\n  import('../components/GoogleOneTapPrompt')") ||
      rootCode.includes("import('../components/GoogleOneTapPrompt')"),
    '__root.tsx must lazy-load GoogleOneTapPrompt'
  )
  assert.ok(
    rootCode.includes('Boolean(CLERK_PUBLISHABLE_KEY) && !rootData?.isAuthenticated && <GoogleOneTapPrompt />'),
    '__root.tsx must guard GoogleOneTapPrompt behind CLERK_PUBLISHABLE_KEY and !rootData?.isAuthenticated'
  )
  // Must preserve ClerkProvider fallback redirects invariant
  assert.ok(
    rootCode.includes('signInFallbackRedirectUrl="/"') && rootCode.includes('signUpFallbackRedirectUrl="/"'),
    '__root.tsx ClerkProvider must keep fallback redirects'
  )

  // 2. GoogleOneTapPrompt enforces Clerk loaded, signed-out, session/modal guards, and callback redirects
  assert.ok(
    promptCode.includes('Boolean(clerk?.loaded) && isUserLoaded') &&
      promptCode.includes('!isSignedIn') &&
      promptCode.includes('hasActiveClientSession()') &&
      promptCode.includes('isOAuthInFlightActive()') &&
      promptCode.includes('!isAuthModalOpen') &&
      promptCode.includes('!isPublicWriteModalOpen'),
    'GoogleOneTapPrompt must guard against loading, signed-in, active sessions, and open modals'
  )
  assert.ok(
    promptCode.includes('signInForceRedirectUrl="/sso-callback"') &&
      promptCode.includes('signUpForceRedirectUrl="/sso-callback"') &&
      promptCode.includes('signInFallbackRedirectUrl="/sso-callback"') &&
      promptCode.includes('signUpFallbackRedirectUrl="/sso-callback"') &&
      promptCode.includes('cancelOnTapOutside={false}') &&
      promptCode.includes('itpSupport') &&
      promptCode.includes('fedCmSupport'),
    'GoogleOneTapPrompt must render <GoogleOneTap /> routing through /sso-callback with ITP & FedCM support'
  )
  assert.ok(
    !promptCode.includes('markOAuthInFlight('),
    'GoogleOneTapPrompt must NOT call markOAuthInFlight prematurely on mount'
  )
  assert.ok(
    promptCode.includes('READ_ROUTE_SETTLE_MS') &&
      promptCode.includes('wasSignedOutRef') &&
      promptCode.includes('markClientSessionActive()'),
    'GoogleOneTapPrompt must settle on /read/* routes before opening and sync in-place sign-in transitions'
  )

  const loginCode = fs.readFileSync(path.resolve('src/routes/login.tsx'), 'utf-8')
  assert.ok(
    loginCode.includes('wasSignedOutOnLoginRef') && loginCode.includes('Signing you in to HatchPen...'),
    'login.tsx must detect One Tap sign-ins from signed-out state and redirect instead of showing already-signed-in card'
  )

  // 3. sso-callback clears logout marker & authUser cache on confirmed sign-in and consumes returnUrl except /onboarding
  assert.ok(
    callbackCode.includes("sessionStorage.removeItem('hatchpen_just_logged_out')") &&
      callbackCode.includes('clearClientAuthUserCache()'),
    'sso-callback must clear hatchpen_just_logged_out and clientAuthUserCache for SPA One Tap logins'
  )
  assert.ok(
    callbackCode.includes("if (finalDest !== '/onboarding')"),
    'sso-callback must preserve hatchpen_auth_return_url when routing to /onboarding'
  )

  // 4. Header resets optimisticLoggedOut on hatchpen:logged-in for SPA logins
  assert.ok(
    headerCode.includes("'hatchpen:logged-in'") && headerCode.includes('setOptimisticLoggedOut(false)'),
    'Header must reset optimisticLoggedOut upon hatchpen:logged-in event'
  )
})
