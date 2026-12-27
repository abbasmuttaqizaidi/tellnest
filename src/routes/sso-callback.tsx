import { useEffect, useState, useRef } from 'react'
import { createFileRoute, useNavigate, useRouter, Link } from '@tanstack/react-router'
import { AuthenticateWithRedirectCallback, useUser, useClerk } from '@clerk/react'
import { HatchpenLogo } from '../components/HatchpenLogo'
import { generateMeta } from '../lib/seo'
import {
  clearOAuthInFlight,
  extractClerkErrorMessage,
  hasPendingClerkOAuthState,
  isOAuthInFlightActive,
  isRecoverableClerkCallbackError,
  markClientSessionActive,
  markOAuthInFlight,
  sanitizeInternalReturnUrl,
} from '../lib/authSession'
import {
  getUserOnboardingStatusServerFn,
  syncClerkUserServerFn,
  reportAuthCallbackStuckServerFn,
} from '../server/authors'
import { clearClientAuthUserCache } from './__root'

export const Route = createFileRoute('/sso-callback')({
  head: () =>
    generateMeta({
      title: 'Preparing your reading desk — HatchPen',
      noindex: true,
    }),
  component: SSOCallbackPage,
})

export default function SSOCallbackPage() {
  const router = useRouter()
  const navigate = useNavigate()
  const clerk = useClerk()
  const { isLoaded, isSignedIn, user } = useUser()
  const [progress, setProgress] = useState(25)
  const [statusText, setStatusText] = useState('Connecting to HatchPen...')
  const [callbackStalled, setCallbackStalled] = useState(false)
  const [retryGeneration, setRetryGeneration] = useState(0)

  const hadOAuthParamsOnMountRef = useRef<boolean>(false)
  const hasRedirectedRef = useRef(false)
  const autoRetryCountRef = useRef(0)
  const stuckAlertSentRef = useRef(false)

  // 1. Capture initial presence of OAuth params on mount and keep OAuth-in-flight marker alive
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const hasOAuthParams =
        window.location.search.length > 1 ||
        window.location.hash.length > 1 ||
        isOAuthInFlightActive()

      if (hasOAuthParams) {
        hadOAuthParamsOnMountRef.current = true
        markOAuthInFlight()
      }
    }
  }, [])

  const getTargetDestination = () => {
    if (typeof window === 'undefined') return '/'
    const saved = sessionStorage.getItem('hatchpen_auth_return_url')
    const sanitized = sanitizeInternalReturnUrl(saved)
    return sanitized || '/'
  }

  // 2. Instant responsive feedback
  useEffect(() => {
    setProgress(85)
    const target = getTargetDestination()
    if (target.startsWith('/read/')) {
      setStatusText('Ready. Opening your chapter...')
    } else {
      setStatusText('Opening your stories...')
    }
  }, [])

  const safeRedirect = (dest?: string) => {
    if (typeof window === 'undefined' || hasRedirectedRef.current) return
    hasRedirectedRef.current = true
    const finalDest = dest || getTargetDestination()
    clearOAuthInFlight()
    if (finalDest !== '/onboarding') {
      try {
        sessionStorage.removeItem('hatchpen_auth_return_url')
      } catch {}
    }
    navigate({ to: (finalDest || '/') as any, replace: true })
  }

  // 3. Direct visit safety: Only redirect immediately if Clerk is loaded, user is NOT signed in,
  // and there were no OAuth parameters, active OAuth flow, or pending Clerk OAuth state.
  useEffect(() => {
    if (isLoaded && clerk?.loaded && !isSignedIn) {
      const hasPendingClerk = hasPendingClerkOAuthState(clerk)
      if (hasPendingClerk && !hadOAuthParamsOnMountRef.current) {
        hadOAuthParamsOnMountRef.current = true
        markOAuthInFlight()
        return
      }
      if (!hadOAuthParamsOnMountRef.current && !isOAuthInFlightActive() && !hasPendingClerk) {
        navigate({ to: '/', replace: true })
      }
    }
  }, [isLoaded, clerk, clerk?.loaded, isSignedIn, navigate])

  // 4. Complete progress and trigger immediate transition once Clerk confirms signed-in session
  useEffect(() => {
    if (isLoaded && isSignedIn && user) {
      setCallbackStalled(false)
      setProgress(100)
      setStatusText('Ready. Opening your reading desk...')

      try {
        sessionStorage.removeItem('hatchpen_just_logged_out')
      } catch {}
      clearClientAuthUserCache()
      markClientSessionActive()
      clearOAuthInFlight()

      // Resolve destination using DB ground-truth in parallel with invalidating stale guest route context
      let cancelled = false
      const resolveAndRedirect = async () => {
        try {
          const [profileResult] = await Promise.allSettled([
            getUserOnboardingStatusServerFn({ data: user.id }),
            router.invalidate(),
          ])
          if (cancelled || hasRedirectedRef.current) return

          const profile = profileResult.status === 'fulfilled' ? profileResult.value : null
          if (profileResult.status !== 'fulfilled') {
            safeRedirect()
            return
          }

          if (profile?.onboarding_completed) {
            if (typeof window !== 'undefined') {
              localStorage.setItem(`hatchpen_onboarding_completed_${user.id}`, 'true')
            }
            const saved = typeof window !== 'undefined' ? sessionStorage.getItem('hatchpen_auth_return_url') : null
            const target = sanitizeInternalReturnUrl(saved) || '/'
            safeRedirect(target)
            return
          }

          // Fire-and-forget signup arrival alert so even users who abandon Step 1 trigger a Telegram alert
          if (typeof window !== 'undefined') {
            const arrivalKey = `hatchpen_tg_arrival_${user.id}`
            if (!sessionStorage.getItem(arrivalKey)) {
              sessionStorage.setItem(arrivalKey, '1')
              const emailAddr = user.primaryEmailAddress?.emailAddress || undefined
              const fallbackUser =
                user.username ||
                emailAddr?.split('@')[0]?.replace(/[^a-z0-9_]/gi, '')?.toLowerCase() ||
                `user_${user.id.slice(0, 8)}`
              const fallbackName = user.fullName || user.firstName || user.username || 'HatchPen Author'
              const rawSource =
                (sessionStorage.getItem('hatchpen_signup_source') || localStorage.getItem('hatchpen_signup_source')) as
                  | 'reader_gate'
                  | 'standard'
                  | null
              void syncClerkUserServerFn({
                data: {
                  clerkUserId: user.id,
                  username: fallbackUser,
                  displayName: fallbackName,
                  avatarUrl: user.imageUrl || '/unisex-avatar.svg',
                  email: emailAddr,
                  onboardingCompleted: false,
                  signupSource: rawSource || 'standard',
                  preserveUnverifiedUsername: true,
                  stage: 'Clerk Callback Arrived (Step 1 Pending)',
                },
              }).catch(() => {})
            }
          }

          // Incomplete profile: Database ground truth takes precedence for existing records
          const prefs = (profile?.preferences as Record<string, any>) || {}
          const signupSource =
            prefs.signup_source ||
            (typeof window !== 'undefined'
              ? sessionStorage.getItem('hatchpen_signup_source') || localStorage.getItem('hatchpen_signup_source')
              : null) ||
            'standard'

          if (signupSource === 'reader_gate') {
            const saved = typeof window !== 'undefined' ? sessionStorage.getItem('hatchpen_auth_return_url') : null
            const target = sanitizeInternalReturnUrl(saved) || '/'
            safeRedirect(target)
            return
          }

          // Standard incomplete user must complete onboarding
          safeRedirect('/onboarding')
        } catch {
          if (!cancelled) safeRedirect()
        }
      }

      resolveAndRedirect()
      return () => {
        cancelled = true
      }
    }
  }, [isLoaded, isSignedIn, user, router])

  // Prevent Clerk setActive from prematurely navigating to /discover or / before DB onboarding check completes
  const holdNavigationOnSetActive = async ({
    session,
    redirectUrl,
  }: {
    session?: { currentTask?: unknown } | null
    redirectUrl?: string
  }) => {
    if (session?.currentTask && redirectUrl && typeof window !== 'undefined') {
      window.location.assign(redirectUrl)
    }
  }

  // 5. Deterministic OAuth/CAPTCHA callback lifecycle observer & watchdog:
  // @clerk/react's <AuthenticateWithRedirectCallback /> invokes clerk.handleRedirectCallback(...).catch(() => {}),
  // which silently discards errors. Meanwhile on production, new Google sign-ups trigger signUp.create({ transfer: true })
  // + Clerk smart Turnstile CAPTCHA verification, which legitimately takes > 6s on mobile.
  // Once clerk.loaded is true, immediately inspect Clerk client error state and join ClerkJS's deduplicated
  // handleRedirectCallback (#eX) promise so any rejection fails fast with a real reason while active Turnstile runs unimpeded.
  const callbackObservedRef = useRef(false)

  useEffect(() => {
    if (isSignedIn) return

    const isClerkCaptchaActive = (): boolean => {
      if (typeof document === 'undefined') return false
      if (document.querySelector('#cl-modal-captcha-wrapper')) return true
      const inlineCaptcha = document.getElementById('clerk-captcha')
      if (inlineCaptcha?.dataset.clInteractive === 'true') return true
      if (document.querySelector('.clerk-invisible-captcha')) return true
      if (document.querySelector('#clerk-captcha iframe')) return true
      return Boolean(document.querySelector('iframe[src*="challenges.cloudflare.com/turnstile"]'))
    }

    const getClerkCallbackError = (): string | null => {
      const clerkAny = clerk as any
      if (clerkAny?.session || clerkAny?.user) return null

      const firstFactorStatus = clerkAny?.client?.signIn?.firstFactorVerification?.status
      // Active sign-up transfer is still in progress (including CAPTCHA), not a terminal failure
      if (firstFactorStatus === 'transferable') return null

      const signUpExternalStatus = clerkAny?.client?.signUp?.verifications?.externalAccount?.status
      const signUpErr = clerkAny?.client?.signUp?.verifications?.externalAccount?.error
      if (
        (signUpExternalStatus === 'failed' || signUpExternalStatus === 'expired') &&
        (signUpErr?.longMessage || signUpErr?.message)
      ) {
        return signUpErr.longMessage || signUpErr.message
      }

      const signInErr = clerkAny?.client?.signIn?.firstFactorVerification?.error
      if (
        (firstFactorStatus === 'failed' || firstFactorStatus === 'expired') &&
        (signInErr?.longMessage || signInErr?.message)
      ) {
        return signInErr.longMessage || signInErr.message
      }
      return null
    }

    const failCallback = (message: string) => {
      if (hasRedirectedRef.current) return
      if (!hasPendingClerkOAuthState(clerk)) {
        clearOAuthInFlight()
      }
      if (!stuckAlertSentRef.current) {
        stuckAlertSentRef.current = true
        const device = typeof window !== 'undefined' && window.innerWidth < 768 ? 'Mobile' : 'Desktop'
        void reportAuthCallbackStuckServerFn({
          data: {
            message,
            route: '/sso-callback',
            device,
          },
        }).catch(() => {})
      }
      setCallbackStalled(true)
      setStatusText(message)
    }

    if (isLoaded && clerk?.loaded) {
      let cancelled = false
      let captchaExtensions = 0
      let watchdogTimer: ReturnType<typeof setTimeout> | null = null
      let retryDelayTimer: ReturnType<typeof setTimeout> | null = null
      let postResolveTimer: ReturnType<typeof setTimeout> | null = null

      // 1) Fail immediately if Clerk client already holds a terminal OAuth verification error
      const immediateError = getClerkCallbackError()
      if (immediateError) {
        failCallback(immediateError)
        return
      }

      const clerkAny = clerk as any
      const hasSession = Boolean(clerkAny?.session || clerkAny?.user)
      const firstFactorStatus = clerkAny?.client?.signIn?.firstFactorVerification?.status
      const signUpStatus = clerkAny?.client?.signUp?.status
      const hasPendingOAuth = hasPendingClerkOAuthState(clerk)

      if (hasPendingOAuth && !hadOAuthParamsOnMountRef.current) {
        hadOAuthParamsOnMountRef.current = true
        markOAuthInFlight()
      }

      if (isClerkCaptchaActive() || firstFactorStatus === 'transferable' || signUpStatus === 'missing_requirements') {
        setStatusText('Completing security check and setting up your account...')
      }

      const runRedirectCallback = () => {
        if (
          cancelled ||
          hasRedirectedRef.current ||
          clerkAny?.session ||
          clerkAny?.user ||
          typeof clerkAny?.clerkjs?.handleRedirectCallback !== 'function'
        ) {
          return
        }

        callbackObservedRef.current = true
        Promise.resolve(
          clerkAny.clerkjs.handleRedirectCallback({
            signInForceRedirectUrl: '/',
            signUpFallbackRedirectUrl: getTargetDestination(),
            continueSignUpUrl: '/login',
            signInUrl: '/login',
            signUpUrl: '/login',
            __internal_navigateOnSetActive: holdNavigationOnSetActive,
          })
        )
          .then(() => {
            if (cancelled || hasRedirectedRef.current || clerkAny?.session || clerkAny?.user) return
            // Give TanStack Router / Clerk client state a brief moment to commit setActive or continuation route
            if (postResolveTimer) clearTimeout(postResolveTimer)
            postResolveTimer = setTimeout(() => {
              if (cancelled || hasRedirectedRef.current || clerkAny?.session || clerkAny?.user) return
              if (typeof window !== 'undefined' && window.location.pathname !== '/sso-callback') return
              if (isClerkCaptchaActive()) return

              const resolvedErr = getClerkCallbackError()
              if (resolvedErr) {
                failCallback(resolvedErr)
                return
              }

              if (
                autoRetryCountRef.current < 1 &&
                hasPendingClerkOAuthState(clerk) &&
                clerkAny?.client?.signUp?.status !== 'missing_requirements'
              ) {
                autoRetryCountRef.current += 1
                setStatusText('Completing account setup...')
                callbackObservedRef.current = false
                runRedirectCallback()
                return
              }

              if (!hasPendingClerkOAuthState(clerk)) {
                failCallback('We could not finish signing you in. Please try again.')
              }
            }, 1500)
          })
          .catch((err: any) => {
            if (cancelled || hasRedirectedRef.current || clerkAny?.session || clerkAny?.user) return

            if (autoRetryCountRef.current < 1 && isRecoverableClerkCallbackError(err, clerk)) {
              autoRetryCountRef.current += 1
              setStatusText('Retrying security verification...')
              retryDelayTimer = setTimeout(() => {
                if (cancelled || hasRedirectedRef.current || clerkAny?.session || clerkAny?.user) return
                callbackObservedRef.current = false
                runRedirectCallback()
              }, 900)
              return
            }

            const msg =
              extractClerkErrorMessage(err) ||
              getClerkCallbackError() ||
              'We could not finish creating your account. Please tap Retry below.'
            failCallback(msg)
          })
      }

      // 2) Immediately attach once to ClerkJS's in-flight handleRedirectCallback promise (#eX) without duplicating it
      if (
        !callbackObservedRef.current &&
        !hasSession &&
        (hadOAuthParamsOnMountRef.current || hasPendingOAuth) &&
        typeof window !== 'undefined' &&
        window.location.pathname === '/sso-callback' &&
        signUpStatus !== 'missing_requirements' &&
        typeof clerkAny?.clerkjs?.handleRedirectCallback === 'function'
      ) {
        runRedirectCallback()
      }

      // 3) Safety watchdog only if a network call or Turnstile challenge hangs indefinitely
      const scheduleWatchdog = (delayMs: number) => {
        watchdogTimer = setTimeout(() => {
          if (cancelled || hasRedirectedRef.current || isSignedIn || clerkAny?.session) return
          if ((isClerkCaptchaActive() || autoRetryCountRef.current > 0) && captchaExtensions < 4) {
            captchaExtensions += 1
            setStatusText('Waiting for security verification to finish...')
            scheduleWatchdog(15000)
            return
          }
          failCallback(getClerkCallbackError() || 'We could not finish signing you in. Please try again.')
        }, delayMs)
      }

      scheduleWatchdog(30000)

      return () => {
        cancelled = true
        if (watchdogTimer) clearTimeout(watchdogTimer)
        if (retryDelayTimer) clearTimeout(retryDelayTimer)
        if (postResolveTimer) clearTimeout(postResolveTimer)
      }
    }

    const hardNetworkTimer = setTimeout(() => {
      if (!hasRedirectedRef.current && !isSignedIn && !(clerk as any)?.session) {
        failCallback('Sign-in is taking longer than expected on this connection.')
      }
    }, 35000)
    return () => clearTimeout(hardNetworkTimer)
  }, [isLoaded, clerk, clerk?.loaded, isSignedIn, retryGeneration])

  const hasPendingTransfer = hasPendingClerkOAuthState(clerk)
  const targetDestination = getTargetDestination()

  const handleManualRetry = () => {
    if (typeof window === 'undefined') return
    if (isSignedIn || (clerk as any)?.session) {
      setCallbackStalled(false)
      return
    }
    if (!hasPendingClerkOAuthState(clerk) && !hadOAuthParamsOnMountRef.current) {
      clearOAuthInFlight()
      navigate({
        to: '/login',
        search: targetDestination !== '/' ? { returnUrl: targetDestination } : {},
        replace: true,
      })
      return
    }

    markOAuthInFlight()
    autoRetryCountRef.current = 0
    callbackObservedRef.current = false
    setCallbackStalled(false)
    setProgress(85)
    setStatusText('Retrying account setup...')
    setRetryGeneration((prev) => prev + 1)
  }

  const showStalledUI = callbackStalled && !isSignedIn && !(clerk as any)?.session
  // Do NOT invoke <AuthenticateWithRedirectCallback /> when a session is already active (e.g. Google One Tap):
  // Clerk clears client.sign_in to null once sign-in completes, so running handleRedirectCallback after One Tap
  // causes Clerk's fallback branch to navigate an already signed-in user to signInUrl ("/login").
  const shouldProcessClerkRedirect =
    isLoaded &&
    Boolean(clerk?.loaded) &&
    !isSignedIn &&
    !(clerk as any)?.session &&
    !(clerk as any)?.user

  return (
    <div className="fixed inset-0 z-50 bg-[var(--bg-canvas)] flex flex-col items-center justify-center px-6 selection:bg-transparent">
      {/* ─── Literary Branded Transition ─── */}
      <div className="flex flex-col items-center space-y-6 text-center max-w-sm w-full">
        {/* Brand Logo */}
        <div className="relative">
          <HatchpenLogo size="lg" variant="full" />
        </div>

        {/* Quiet, Bookish Messaging */}
        <div className="flex flex-col items-center space-y-1.5">
          <h2 className="font-serif text-xl sm:text-2xl font-medium tracking-tight text-[var(--ink-primary)]">
            {showStalledUI ? 'Sign-In Incomplete' : 'Preparing your reading desk...'}
          </h2>
          <p className="font-serif italic text-xs sm:text-sm text-[var(--ink-muted)] min-h-[20px] transition-all duration-300">
            {statusText}
          </p>
        </div>

        {showStalledUI ? (
          <div className="flex flex-col items-center gap-3 w-full pt-2">
            {hasPendingTransfer ? (
              <button
                type="button"
                onClick={handleManualRetry}
                className="w-full max-w-[220px] inline-flex items-center justify-center px-5 py-2.5 rounded-full bg-[var(--ink-primary)] text-[var(--accent-contrast)] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
              >
                Retry Account Setup
              </button>
            ) : null}
            <Link
              to="/login"
              search={targetDestination !== '/' ? { returnUrl: targetDestination } : {}}
              onClick={() => clearOAuthInFlight()}
              replace
              className={
                hasPendingTransfer
                  ? 'text-xs font-medium text-[var(--ink-primary)] underline underline-offset-4 hover:opacity-80 no-underline'
                  : 'w-full max-w-[220px] inline-flex items-center justify-center px-5 py-2.5 rounded-full bg-[var(--ink-primary)] text-[var(--accent-contrast)] text-xs font-semibold no-underline hover:opacity-90 transition-opacity'
              }
            >
              Try Signing In Again
            </Link>
            <Link
              to="/"
              search={{ view: undefined }}
              onClick={() => clearOAuthInFlight()}
              replace
              className="text-xs font-mono text-[var(--ink-muted)] hover:text-[var(--ink-primary)] no-underline"
            >
              Return Home
            </Link>
          </div>
        ) : (
          /* Active Animated Progress Bar with Dynamic Progress & Shimmer */
          <div className="w-full max-w-[220px] flex flex-col items-center space-y-2">
            <div className="w-full h-1.5 rounded-full bg-[var(--border-subtle)] overflow-hidden relative">
              <div
                className="h-full rounded-full bg-[var(--ink-primary)] transition-all duration-500 ease-out relative"
                style={{ width: `${progress}%` }}
              />
            </div>
            <span className="font-mono text-[9px] text-[var(--ink-muted)] tracking-widest uppercase">
              {Math.round(progress)}%
            </span>
          </div>
        )}
        <div id="clerk-captcha" className="w-full flex justify-center overflow-visible" />
      </div>

      {/* Headless Clerk Token Processing (only when no active session exists yet) */}
      {shouldProcessClerkRedirect ? (
        <AuthenticateWithRedirectCallback
          signInForceRedirectUrl="/"
          signUpFallbackRedirectUrl={getTargetDestination()}
          continueSignUpUrl="/login"
          signInUrl="/login"
          signUpUrl="/login"
          {...({ __internal_navigateOnSetActive: holdNavigationOnSetActive } as any)}
        />
      ) : null}
    </div>
  )
}
