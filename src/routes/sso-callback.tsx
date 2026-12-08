import { useEffect, useState, useRef } from 'react'
import { createFileRoute, useNavigate, useRouter, Link } from '@tanstack/react-router'
import { AuthenticateWithRedirectCallback, useUser, useClerk } from '@clerk/react'
import { HatchpenLogo } from '../components/HatchpenLogo'
import { generateMeta } from '../lib/seo'
import {
  clearOAuthInFlight,
  isOAuthInFlightActive,
  markClientSessionActive,
  markOAuthInFlight,
  sanitizeInternalReturnUrl,
} from '../lib/authSession'
import { getUserOnboardingStatusServerFn } from '../server/authors'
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

  const hadOAuthParamsOnMountRef = useRef<boolean>(false)
  const hasRedirectedRef = useRef(false)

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
  // and there were no OAuth parameters or active OAuth flow on mount.
  useEffect(() => {
    if (
      isLoaded &&
      clerk?.loaded &&
      !hadOAuthParamsOnMountRef.current &&
      !isSignedIn &&
      !isOAuthInFlightActive()
    ) {
      navigate({ to: '/', replace: true })
    }
  }, [isLoaded, clerk?.loaded, isSignedIn, navigate])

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
      clearOAuthInFlight()
      setCallbackStalled(true)
      setStatusText(message)
    }

    if (isLoaded && clerk?.loaded) {
      let cancelled = false
      let captchaExtensions = 0
      let watchdogTimer: ReturnType<typeof setTimeout> | null = null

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

      if (isClerkCaptchaActive() || firstFactorStatus === 'transferable' || signUpStatus === 'missing_requirements') {
        setStatusText('Completing security check and setting up your account...')
      }

      // 2) Immediately attach once to ClerkJS's in-flight handleRedirectCallback promise (#eX) without duplicating it
      if (
        !callbackObservedRef.current &&
        !hasSession &&
        hadOAuthParamsOnMountRef.current &&
        typeof window !== 'undefined' &&
        window.location.pathname === '/sso-callback' &&
        signUpStatus !== 'missing_requirements' &&
        typeof clerkAny?.clerkjs?.handleRedirectCallback === 'function'
      ) {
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
        ).catch((err: any) => {
          if (hasRedirectedRef.current) return
          const msg =
            err?.errors?.[0]?.longMessage ||
            err?.errors?.[0]?.message ||
            err?.message ||
            getClerkCallbackError()
          if (msg) {
            failCallback(msg)
          }
        })
      }

      // 3) Safety watchdog only if a network call or Turnstile challenge hangs indefinitely
      const scheduleWatchdog = (delayMs: number) => {
        watchdogTimer = setTimeout(() => {
          if (cancelled || hasRedirectedRef.current || isSignedIn) return
          if (isClerkCaptchaActive() && captchaExtensions < 2) {
            captchaExtensions += 1
            setStatusText('Waiting for security verification to finish...')
            scheduleWatchdog(15000)
            return
          }
          failCallback(getClerkCallbackError() || 'We could not finish signing you in. Please try again.')
        }, delayMs)
      }

      scheduleWatchdog(20000)

      return () => {
        cancelled = true
        if (watchdogTimer) clearTimeout(watchdogTimer)
      }
    }

    const hardNetworkTimer = setTimeout(() => {
      if (!hasRedirectedRef.current && !isSignedIn) {
        failCallback('Sign-in is taking longer than expected on this connection.')
      }
    }, 25000)
    return () => clearTimeout(hardNetworkTimer)
  }, [isLoaded, clerk, clerk?.loaded, isSignedIn])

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
            <Link
              to="/login"
              replace
              className="w-full max-w-[220px] inline-flex items-center justify-center px-5 py-2.5 rounded-full bg-[var(--ink-primary)] text-[var(--accent-contrast)] text-xs font-semibold no-underline hover:opacity-90 transition-opacity"
            >
              Try Signing In Again
            </Link>
            <Link
              to="/"
              search={{ view: undefined }}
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
        <div id="clerk-captcha" className="w-full flex justify-center" />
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
