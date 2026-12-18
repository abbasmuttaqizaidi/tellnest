import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import {
  extractClerkErrorMessage,
  hasPendingClerkOAuthState,
  isRecoverableClerkCallbackError,
} from '../src/lib/authSession.ts'

test('SSO Callback deterministically observes Clerk redirect callback, CAPTCHA state, and recovery', () => {
  const ssoCode = fs.readFileSync(path.resolve('src/routes/sso-callback.tsx'), 'utf-8')

  assert.ok(
    ssoCode.includes('id="clerk-captcha"'),
    'sso-callback must render #clerk-captcha container for smart Turnstile sign-up challenges'
  )
  assert.ok(
    !ssoCode.includes('}, 6000)'),
    'sso-callback must not abort OAuth/CAPTCHA sign-up transfer after only 6000ms'
  )
  assert.ok(
    ssoCode.includes('callbackObservedRef') && ssoCode.includes('clerkjs?.handleRedirectCallback'),
    'sso-callback must attach once to ClerkJS handleRedirectCallback promise so rejections fail fast without swallowing errors'
  )
  assert.ok(
    ssoCode.includes('isClerkCaptchaActive') &&
      ssoCode.includes('#cl-modal-captcha-wrapper') &&
      ssoCode.includes('challenges.cloudflare.com/turnstile'),
    'sso-callback must extend watchdog timer while Clerk CAPTCHA / Turnstile verification is active'
  )
  assert.ok(
    ssoCode.includes('getClerkCallbackError') &&
      ssoCode.includes("signUpExternalStatus === 'failed' || signUpExternalStatus === 'expired'"),
    'sso-callback must surface Clerk verification error messages only for failed/expired states'
  )
  assert.ok(
    ssoCode.includes('setCallbackStalled(false)') &&
      ssoCode.includes('const showStalledUI = callbackStalled && !isSignedIn'),
    'sso-callback must clear and hide stalled error UI the moment Clerk confirms an active session'
  )
  assert.ok(
    ssoCode.includes('__internal_navigateOnSetActive: holdNavigationOnSetActive') &&
      ssoCode.includes('Promise.allSettled'),
    'sso-callback must suppress premature Clerk setActive route jumps so /discover or / never flickers before onboarding redirect'
  )
  assert.ok(
    ssoCode.includes('const shouldProcessClerkRedirect') &&
      ssoCode.includes('!(clerk as any)?.session') &&
      ssoCode.includes('shouldProcessClerkRedirect ? ('),
    'sso-callback must skip AuthenticateWithRedirectCallback when an active session already exists (One Tap) so Clerk does not fallback-redirect to /login'
  )
})

test('Login page resumes pending Clerk OAuth requirements and contest modal avoids auth routes', () => {
  const ssoCode = fs.readFileSync(path.resolve('src/routes/sso-callback.tsx'), 'utf-8')
  const loginCode = fs.readFileSync(path.resolve('src/routes/login.tsx'), 'utf-8')
  const modalCode = fs.readFileSync(path.resolve('src/components/MobileContestAnnouncementModal.tsx'), 'utf-8')

  assert.ok(
    loginCode.includes('id="clerk-captcha"'),
    'login.tsx must render #clerk-captcha anchor for OAuth sign-up fallback continuations'
  )
  assert.ok(
    loginCode.includes("status === 'missing_requirements'") && loginCode.includes('openSignUp'),
    'login.tsx must resume pending missing_requirements / protectCheck Clerk continuations when targeted by continueSignUpUrl'
  )
  assert.ok(
    modalCode.includes("currentPath.startsWith('/sso-callback')") &&
      modalCode.includes("currentPath.startsWith('/login')") &&
      modalCode.includes("currentPath.startsWith('/onboarding')"),
    'MobileContestAnnouncementModal must not overlay /sso-callback, /login, or /onboarding on mobile'
  )
  assert.ok(
    ssoCode.includes('hasPendingClerkOAuthState') &&
      ssoCode.includes('isRecoverableClerkCallbackError') &&
      ssoCode.includes('Retry Account Setup') &&
      ssoCode.includes('handleManualRetry'),
    'sso-callback must detect pending Clerk OAuth state, auto-retry recoverable transfer errors, and offer in-place Retry Account Setup'
  )
  assert.ok(
    loginCode.includes("firstFactorStatus === 'transferable'") &&
      loginCode.includes('pendingSignUp.create({ transfer: true })'),
    'login.tsx must resume transferable OAuth sign-ups automatically if reached after callback'
  )

  const writeModalCode = fs.readFileSync(path.resolve('src/components/PublicWriteModal.tsx'), 'utf-8')
  assert.ok(
    writeModalCode.includes('useSignUp()') && writeModalCode.includes('id="clerk-captcha"'),
    'PublicWriteModal must load signUp from useSignUp() and render #clerk-captcha'
  )
})

test('Auth session recovery helpers handle transferable OAuth state and Turnstile/CAPTCHA errors accurately', () => {
  assert.equal(
    hasPendingClerkOAuthState({
      client: { signIn: { firstFactorVerification: { status: 'transferable' } } },
    }),
    true
  )
  assert.equal(
    hasPendingClerkOAuthState({
      client: { signUp: { status: 'missing_requirements' } },
    }),
    true
  )
  assert.equal(hasPendingClerkOAuthState({ client: {} }), false)

  assert.equal(
    isRecoverableClerkCallbackError({ captchaError: 'captcha_script_failed_to_load' }),
    true
  )
  assert.equal(
    isRecoverableClerkCallbackError(
      { errors: [{ code: 'user_locked', message: 'Account locked' }] },
      { client: { signIn: { firstFactorVerification: { status: 'transferable' } } } }
    ),
    false
  )
  assert.equal(
    extractClerkErrorMessage({ captchaError: 'modal_component_not_ready' }),
    'Security verification is still initializing. Please tap Retry.'
  )
  assert.equal(
    extractClerkErrorMessage({ errors: [{ longMessage: 'Transfer expired', message: 'Expired' }] }),
    'Transfer expired'
  )
})
