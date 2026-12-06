import { useEffect, useState, useCallback } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useUser } from '@clerk/react'
import {
  Building2,
  CheckCircle2,
  Clock,
  Lock,
  ArrowLeft,
  RefreshCw,
  ShieldAlert,
  UserCheck,
} from 'lucide-react'
import { RouteHeader } from '../components/RouteHeader'
import { TellnestLoader } from '../components/TellnestLoader'
import { CompanyStudioAuthCard } from '../components/CompanyStudioAuthCard'
import { generateMeta } from '../lib/seo'
import {
  verifyCompanyRouteAccessServerFn,
  normalizeCompanySlug,
  type CompanyStudioRole,
} from '../server/companyAccess'

export const Route = createFileRoute('/company/$companySlug/')({
  head: ({ params }) =>
    generateMeta({
      title: `${params.companySlug} — Article Studio`,
      description: 'Protected HatchPen Article Studio for posting assignments and commissioning articles.',
      noindex: true,
    }),
  component: CompanyStudioRoute,
})

function CompanyStudioRoute() {
  const { companySlug } = Route.useParams()
  const { user, isLoaded, isSignedIn } = useUser()
  const normalizedSlug = normalizeCompanySlug(companySlug)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [accessState, setAccessState] = useState<{
    allowed: boolean
    role: CompanyStudioRole | null
    reason: 'approved' | 'pending' | 'rejected' | 'unauthenticated' | 'forbidden'
    companyName: string | null
    companySlug: string
    approvedAt: string | null
  } | null>(null)

  const checkAccess = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await verifyCompanyRouteAccessServerFn({
        data: { companySlug: normalizedSlug },
      })
      setAccessState(res)
    } catch (err: any) {
      setError(err?.message || 'Could not verify Article Studio access.')
    } finally {
      setLoading(false)
    }
  }, [normalizedSlug])

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !user?.id) return
    void checkAccess()
  }, [isLoaded, isSignedIn, user?.id, checkAccess])

  if (!isLoaded) {
    return <TellnestLoader variant="page" message="Loading Article Studio..." />
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      <RouteHeader title={accessState?.companyName || normalizedSlug || 'Article Studio'} />

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
        {!isSignedIn ? (
          <CompanyStudioAuthCard
            rawSlug={normalizedSlug}
            originPath={`/company/${normalizedSlug}`}
          />
        ) : loading ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center space-y-2">
            <RefreshCw className="w-5 h-5 animate-spin mx-auto text-[var(--ink-muted)]" />
            <p className="text-xs font-mono text-[var(--ink-muted)]">
              Verifying Article Studio access...
            </p>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 text-center space-y-4">
            <ShieldAlert className="w-7 h-7 text-rose-500 mx-auto" />
            <div className="space-y-1">
              <h1 className="font-serif text-lg font-bold">Access Verification Error</h1>
              <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>
            </div>
            <Link
              to="/settings"
              search={{ section: 'company-access' }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--ink-primary)] text-[var(--accent-contrast)] text-xs font-mono font-semibold no-underline"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Go to Article Studio Settings</span>
            </Link>
          </div>
        ) : accessState?.allowed ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 sm:p-9 space-y-6 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="h-12 w-12 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--ink-primary)]">
                  {accessState.role === 'sub_user' ? (
                    <UserCheck className="w-6 h-6" />
                  ) : (
                    <Building2 className="w-6 h-6" />
                  )}
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1 className="font-serif text-2xl font-bold">{accessState.companyName}</h1>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-mono font-semibold">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>
                        {accessState.role === 'sub_user' ? 'Studio Sub-User' : 'Company Admin'}
                      </span>
                    </span>
                  </div>
                  <p className="text-xs font-mono text-[var(--ink-muted)]">
                    /company/{accessState.companySlug}
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 text-xs text-[var(--ink-secondary)] leading-relaxed space-y-1.5">
              <p className="font-semibold text-[var(--ink-primary)]">
                Article Studio Unlocked
              </p>
              {accessState.role === 'sub_user' ? (
                <p>
                  You are signed in as a HatchPen sub-user for{' '}
                  <strong>{accessState.companyName}</strong>. You can return here anytime from{' '}
                  <strong>Article Studio</strong> in the top navigation bar.
                </p>
              ) : (
                <p>
                  Your HatchPen account has been approved by HatchPen Admin as Company Admin for{' '}
                  <strong>{accessState.companyName}</strong>. This dedicated studio URL will host your assignments and article commissions.
                </p>
              )}
              {accessState.approvedAt && (
                <p className="text-[11px] font-mono text-[var(--ink-muted)]">
                  {accessState.role === 'sub_user' ? 'Joined' : 'Approved'} on{' '}
                  {new Date(accessState.approvedAt).toLocaleString()}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[var(--border-subtle)]">
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-xs font-mono font-medium text-[var(--ink-primary)] no-underline hover:opacity-80"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>HatchPen Home</span>
              </Link>
              {accessState.role === 'company_admin' && (
                <Link
                  to="/settings"
                  search={{ section: 'company-access' }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[var(--border-subtle)] text-xs font-mono font-medium text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)]"
                >
                  <span>Article Studio Settings</span>
                </Link>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center space-y-4 shadow-xs">
            <div className="h-12 w-12 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-600 dark:text-amber-400">
              {accessState?.reason === 'pending' ? (
                <Clock className="w-6 h-6" />
              ) : (
                <Lock className="w-6 h-6" />
              )}
            </div>
            <div className="space-y-1.5">
              <h1 className="font-serif text-xl font-bold">
                {accessState?.reason === 'pending'
                  ? 'Pending HatchPen Admin Approval'
                  : accessState?.reason === 'rejected'
                    ? 'Article Studio Request Rejected'
                    : 'Article Studio URL Restricted'}
              </h1>
              <p className="text-xs text-[var(--ink-muted)] max-w-md mx-auto leading-relaxed">
                {accessState?.reason === 'pending'
                  ? `Your Article Studio request for "${accessState.companyName || normalizedSlug}" is awaiting HatchPen Admin approval. Once approved, this URL will unlock automatically.`
                  : accessState?.reason === 'rejected'
                    ? 'Your request for this Article Studio URL was not approved. Visit Settings to submit an updated request.'
                    : 'This Article Studio URL is only accessible to the approved Company Admin and sub-users who signed up from this URL.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-xs font-mono font-medium text-[var(--ink-primary)] no-underline hover:opacity-80"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>HatchPen Home</span>
              </Link>
              <Link
                to="/settings"
                search={{ section: 'company-access' }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--ink-primary)] text-[var(--accent-contrast)] text-xs font-mono font-semibold no-underline hover:opacity-90"
              >
                <span>Open Article Studio in Settings</span>
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
