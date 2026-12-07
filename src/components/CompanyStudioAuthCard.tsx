import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useClerk, useSignIn, useSignUp } from '@clerk/react'
import { Building2, Loader2, Lock, RefreshCw, ArrowLeft } from 'lucide-react'
import { HatchpenLogo } from './HatchpenLogo'
import { markClientSessionActive } from '../lib/authSession'
import { setCompanySignupContext } from '../lib/companyAuthContext'
import { saveFunnelAttribution, setPendingAuthMethod } from '../lib/analytics/funnelAttribution'
import {
  getPublicCompanyStudioPreviewServerFn,
  normalizeCompanySlug,
  type PublicCompanyStudioPreview,
} from '../server/companyAccess'

interface CompanyStudioAuthCardProps {
  rawSlug: string
  originPath?: string
}

export function CompanyStudioAuthCard({ rawSlug, originPath }: CompanyStudioAuthCardProps) {
  const normalizedSlug = normalizeCompanySlug(rawSlug)
  const clerk = useClerk()
  const { signIn } = useSignIn()
  const { signUp } = useSignUp()

  const [preview, setPreview] = useState<PublicCompanyStudioPreview | null>(null)
  const [loadingPreview, setLoadingPreview] = useState(true)
  const [isGoogleLoading, setIsGoogleLoading] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoadingPreview(true)
    getPublicCompanyStudioPreviewServerFn({ data: { companySlug: normalizedSlug } })
      .then((res) => {
        if (!cancelled) setPreview(res)
      })
      .catch(() => {
        if (!cancelled) {
          setPreview({
            exists: false,
            approved: false,
            companyName: null,
            companySlug: normalizedSlug,
            signupIntentToken: null,
          })
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false)
      })
    return () => {
      cancelled = true
    }
  }, [normalizedSlug])

  const resolvedOriginPath = originPath || `/company/${normalizedSlug}/login`

  const handleGoogleLogin = async () => {
    if (!preview?.approved || !preview.signupIntentToken) {
      setAuthError('Studio invitation token is unavailable. Please refresh and try again.')
      return
    }
    setAuthError(null)
    setIsGoogleLoading(true)
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://hatchpen.com'
    const redirectUrl = new URL('/sso-callback', origin).toString()
    const redirectUrlComplete = new URL('/', origin).toString()

    try {
      if (typeof window !== 'undefined') {
        setPendingAuthMethod('google')
        saveFunnelAttribution({
          targetPath: `/company/${normalizedSlug}`,
          signupSource: 'company_studio',
        })
        sessionStorage.removeItem('hatchpen_just_logged_out')
        sessionStorage.setItem('hatchpen_just_signed_up_google', 'true')
        sessionStorage.setItem('hatchpen_oauth_in_flight', 'true')
        sessionStorage.setItem('hatchpen_signup_source', 'standard')
        localStorage.setItem('hatchpen_signup_source', 'standard')
        setCompanySignupContext(normalizedSlug, preview.signupIntentToken, resolvedOriginPath)
        markClientSessionActive()
      }

      const clerkObj = typeof window !== 'undefined' ? (window as any).Clerk : null
      if (!clerk.loaded && !clerkObj?.loaded) {
        let attempts = 0
        while (!clerk.loaded && !clerkObj?.loaded && attempts < 40) {
          await new Promise((resolve) => setTimeout(resolve, 25))
          attempts++
        }
      }

      const client =
        clerk.client || (typeof window !== 'undefined' ? (window as any).Clerk?.client : null)

      const signInAny = signIn as any
      const signUpAny = signUp as any
      const handlers = [
        signInAny?.authenticateWithRedirect?.bind(signInAny),
        client?.signIn?.authenticateWithRedirect?.bind(client.signIn),
        signUpAny?.authenticateWithRedirect?.bind(signUpAny),
        client?.signUp?.authenticateWithRedirect?.bind(client.signUp),
      ].filter(Boolean) as Array<(opts: any) => Promise<void>>

      for (const authenticate of handlers) {
        try {
          await authenticate({
            strategy: 'oauth_google',
            redirectUrl,
            redirectUrlComplete,
          })
          return
        } catch {
          // Try fallback Clerk handler (e.g. signUp when signIn rejects new user)
        }
      }

      throw new Error('Could not start Google sign-in right now. Please try again.')
    } catch (err: any) {
      setAuthError(err?.message || 'Google sign-in failed. Please try again.')
    } finally {
      setIsGoogleLoading(false)
    }
  }

  if (loadingPreview) {
    return (
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center space-y-2">
        <RefreshCw className="w-5 h-5 animate-spin mx-auto text-[var(--ink-muted)]" />
        <p className="text-xs font-mono text-[var(--ink-muted)]">
          Loading Article Studio...
        </p>
      </div>
    )
  }

  if (!preview?.approved) {
    return (
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center space-y-4 shadow-xs">
        <div className="h-12 w-12 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-600 dark:text-amber-400">
          <Lock className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h1 className="font-serif text-xl font-bold">Article Studio Not Available</h1>
          <p className="text-xs text-[var(--ink-muted)] max-w-md mx-auto leading-relaxed">
            This Article Studio URL (<code className="font-mono">/company/{normalizedSlug}</code>) does not exist yet or is still awaiting HatchPen Admin approval.
          </p>
        </div>
        <Link
          to="/"
          search={{ view: undefined }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--ink-primary)] text-[var(--accent-contrast)] text-xs font-mono font-semibold no-underline hover:opacity-90"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to HatchPen</span>
        </Link>
      </div>
    )
  }

  return (
    <div className="max-w-md mx-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 sm:p-8 shadow-xs space-y-6 text-center">
      <div className="flex flex-col items-center space-y-3">
        <HatchpenLogo size="md" variant="full" />
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[10px] font-mono text-[var(--ink-secondary)]">
          <Building2 className="w-3 h-3" />
          <span>Article Studio</span>
        </div>
        <div className="space-y-1">
          <h1 className="font-serif text-2xl font-bold text-[var(--ink-primary)]">
            {preview.companyName}
          </h1>
          <p className="text-xs font-mono text-[var(--ink-muted)]">
            /company/{preview.companySlug}
          </p>
        </div>
        <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
          Continue with Google to open this Article Studio or create a new HatchPen account linked as a sub-user of{' '}
          <strong>{preview.companyName}</strong>.
        </p>
      </div>

      {authError && (
        <div className="p-3 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300">
          {authError}
        </div>
      )}

      <div>
        <button
          type="button"
          disabled={isGoogleLoading}
          onClick={handleGoogleLogin}
          className="w-full flex items-center justify-center gap-3 px-4 py-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] font-medium text-xs hover:bg-[var(--bg-subtle)] hover:border-[var(--ink-primary)] transition-all shadow-2xs cursor-pointer disabled:opacity-50"
        >
          {isGoogleLoading ? (
            <Loader2 className="w-4 h-4 animate-spin text-[var(--ink-primary)]" />
          ) : (
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.65v3.03h3.88c2.27-2.09 3.665-5.17 3.665-9.12z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.03c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.26v3.13C3.26 21.36 7.33 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.29c-.25-.72-.38-1.49-.38-2.29s.13-1.57.38-2.29V6.58H1.26C.46 8.18 0 9.99 0 12s.46 3.82 1.26 5.42l4.02-3.13z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.26 6.58l4.02 3.13c.95-2.83 3.6-4.96 6.72-4.96z"
              />
            </svg>
          )}
          <span>{isGoogleLoading ? 'Connecting to Google...' : 'Continue with Google'}</span>
        </button>
      </div>

      <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed pt-2 border-t border-[var(--border-subtle)]">
        New users who sign up from this URL receive a primary HatchPen account linked as a sub-user of{' '}
        <strong>{preview.companyName}</strong>.
      </p>
    </div>
  )
}
