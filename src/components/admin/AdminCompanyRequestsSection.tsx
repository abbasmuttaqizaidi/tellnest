import { Building2, RefreshCw, CheckCircle2, X } from 'lucide-react'
import { UnisexAvatar } from '../UnisexAvatar'
import { useAdminPanel } from './AdminPanelContext'

export function AdminCompanyRequestsSection() {
  const {
    companyRequests,
    loadCompanyAccessRequests,
    loadingCompanyRequests,
    reviewingCompanyReqId,
    handleReviewCompanyAccessRequest,
  } = useAdminPanel()

  const pendingCount = companyRequests.filter((r: any) => r.status === 'pending').length
  const approvedCount = companyRequests.filter((r: any) => r.status === 'approved').length
  const rejectedCount = companyRequests.filter((r: any) => r.status === 'rejected').length

  return (
    <section className="space-y-4">
      {/* COMPACT KPI STRIP + REFRESH */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs">
          <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            Pending Review
          </div>
          <div className="mt-1 text-xl font-mono font-bold text-amber-600 dark:text-amber-400">
            {pendingCount}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs">
          <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            Approved Studios
          </div>
          <div className="mt-1 text-xl font-mono font-bold text-emerald-600 dark:text-emerald-400">
            {approvedCount}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs">
          <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            Rejected
          </div>
          <div className="mt-1 text-xl font-mono font-bold text-[var(--ink-primary)]">
            {rejectedCount}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs flex items-center justify-between gap-2">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            Total ({companyRequests.length})
          </span>
          <button
            type="button"
            onClick={() => void loadCompanyAccessRequests()}
            disabled={loadingCompanyRequests}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-mono hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingCompanyRequests ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* REQUESTS TABLE (DESKTOP) + STACKED CARDS (MOBILE) */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xs overflow-hidden">
        {loadingCompanyRequests && companyRequests.length === 0 ? (
          <div className="py-12 text-center text-xs font-mono text-[var(--ink-muted)]">
            Loading Article Studio requests...
          </div>
        ) : companyRequests.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <Building2 className="h-8 w-8 text-[var(--ink-faint)] mx-auto" />
            <p className="text-xs text-[var(--ink-muted)]">
              No users have requested an Article Studio from Settings yet.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile cards */}
            <div className="md:hidden divide-y divide-[var(--border-subtle)]">
              {companyRequests.map((req: any) => (
                <div key={req.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UnisexAvatar
                        size="sm"
                        avatarPath={req.userAvatarPath}
                        seed={req.userUsername}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                          {req.userDisplayName}
                        </p>
                        <p className="text-[11px] font-mono text-[var(--ink-muted)] truncate">
                          @{req.userUsername}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase shrink-0 ${
                        req.status === 'approved'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : req.status === 'rejected'
                            ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>

                  <div className="text-xs space-y-1">
                    <p className="font-semibold text-[var(--ink-primary)]">{req.companyName}</p>
                    <p className="font-mono text-[11px] text-[var(--ink-muted)] break-all">
                      {req.companySignupPath}
                    </p>
                    {req.note && (
                      <p className="text-[11px] text-[var(--ink-muted)]">{req.note}</p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="font-mono text-[10px] text-[var(--ink-faint)]">
                      {new Date(req.createdAt).toLocaleDateString()}
                    </span>
                    <div className="flex items-center gap-2">
                      {req.status !== 'approved' && (
                        <button
                          type="button"
                          disabled={reviewingCompanyReqId === req.id}
                          onClick={() => void handleReviewCompanyAccessRequest(req.id, 'approve')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          <span>Approve</span>
                        </button>
                      )}
                      {req.status !== 'rejected' && (
                        <button
                          type="button"
                          disabled={reviewingCompanyReqId === req.id}
                          onClick={() => void handleReviewCompanyAccessRequest(req.id, 'reject')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 font-mono text-[11px] cursor-pointer disabled:opacity-50"
                        >
                          <X className="h-3 w-3" />
                          <span>Reject</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-muted)]">
                  <tr>
                    <th className="py-3 px-4">HatchPen User</th>
                    <th className="py-3 px-4">Studio / Company</th>
                    <th className="py-3 px-4">Requested URL</th>
                    <th className="py-3 px-4">Note</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Requested</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {companyRequests.map((req: any) => (
                    <tr key={req.id} className="hover:bg-[var(--bg-subtle)]/40">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <UnisexAvatar
                            size="sm"
                            avatarPath={req.userAvatarPath}
                            seed={req.userUsername}
                          />
                          <div>
                            <p className="font-medium text-[var(--ink-primary)]">
                              {req.userDisplayName}
                            </p>
                            <p className="text-[11px] font-mono text-[var(--ink-muted)]">
                              @{req.userUsername}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-medium">{req.companyName}</td>
                      <td className="py-3 px-4 font-mono text-[11px]">{req.companySignupPath}</td>
                      <td className="py-3 px-4 text-[var(--ink-muted)] max-w-[220px] truncate">
                        {req.note || '—'}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase ${
                            req.status === 'approved'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : req.status === 'rejected'
                                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {req.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-[var(--ink-muted)] whitespace-nowrap">
                        {new Date(req.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                        {req.status !== 'approved' && (
                          <button
                            type="button"
                            disabled={reviewingCompanyReqId === req.id}
                            onClick={() => void handleReviewCompanyAccessRequest(req.id, 'approve')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono text-[11px] font-semibold hover:bg-emerald-500/25 cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            <span>Approve</span>
                          </button>
                        )}
                        {req.status !== 'rejected' && (
                          <button
                            type="button"
                            disabled={reviewingCompanyReqId === req.id}
                            onClick={() => void handleReviewCompanyAccessRequest(req.id, 'reject')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 font-mono text-[11px] hover:bg-rose-500/20 cursor-pointer disabled:opacity-50"
                          >
                            <X className="h-3 w-3" />
                            <span>Reject</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
