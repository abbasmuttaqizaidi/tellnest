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
      setProgress(100)
      setStatusText('Ready. Opening your reading desk...')

      try {
        sessionStorage.removeItem('hatchpen_just_logged_out')
      } catch {}
      clearClientAuthUserCache()
      markClientSessionActive()
      clearOAuthInFlight()

      // Resolve destination using DB ground-truth after invalidating stale guest route context
      const resolveAndRedirect = async () => {
        try {
          await router.invalidate()
        } catch {}

        try {
          const profile = await getUserOnboardingStatusServerFn({ data: user.id })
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
          safeRedirect()
        }
      }

      resolveAndRedirect()
    }
  }, [isLoaded, isSignedIn, user, router])

  // 5. Safe stall/error handling: Never abort an in-flight mobile OAuth exchange at 8s to "/".
  // Only expose a retry UI if Clerk finished loading without signing in (e.g. cancelled/expired)
  // or if Clerk JS failed to load after 25s.
  useEffect(() => {
    if (isSignedIn) return

    if (isLoaded && clerk?.loaded) {
      const postLoadTimer = setTimeout(() => {
        if (!hasRedirectedRef.current && !isSignedIn) {
          clearOAuthInFlight()
          setCallbackStalled(true)
          setStatusText('We could not finish signing you in. Please try again.')
        }
      }, 6000)
      return () => clearTimeout(postLoadTimer)
    }

    const hardNetworkTimer = setTimeout(() => {
      if (!hasRedirectedRef.current && !isSignedIn) {
        clearOAuthInFlight()
        setCallbackStalled(true)
        setStatusText('Sign-in is taking longer than expected on this connection.')
      }
    }, 25000)
    return () => clearTimeout(hardNetworkTimer)
  }, [isLoaded, clerk?.loaded, isSignedIn])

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
            {callbackStalled ? 'Sign-In Incomplete' : 'Preparing your reading desk...'}
          </h2>
          <p className="font-serif italic text-xs sm:text-sm text-[var(--ink-muted)] min-h-[20px] transition-all duration-300">
            {statusText}
          </p>
        </div>

        {callbackStalled ? (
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
      </div>

      {/* Headless Clerk Token Processing */}
      <AuthenticateWithRedirectCallback
        signInForceRedirectUrl="/"
        signUpFallbackRedirectUrl={getTargetDestination()}
        continueSignUpUrl="/login"
        signInUrl="/login"
        signUpUrl="/login"
      />
    </div>
  )
}
