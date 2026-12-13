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

  return (
    <section className="space-y-6">
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-[var(--accent)]" />
            <h2 className="font-serif text-lg sm:text-xl font-bold text-[var(--ink-primary)]">
              Article Studio Requests
            </h2>
            <span className="rounded-full bg-[var(--bg-subtle)] border border-[var(--border-subtle)] px-2.5 py-0.5 text-[10px] font-mono font-semibold text-[var(--ink-muted)]">
              {companyRequests.filter((r: any) => r.status === 'pending').length} Pending
            </span>
          </div>
          <p className="text-xs text-[var(--ink-muted)]">
            Approve or reject user requests submitted from HatchPen Settings. Approved studios generate a <code className="font-mono">/company/&lt;slug&gt;/sign_up</code> Article Studio link.
          </p>
        </div>

        <button
          onClick={() => void loadCompanyAccessRequests()}
          disabled={loadingCompanyRequests}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-xs font-mono hover:opacity-80 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingCompanyRequests ? 'animate-spin' : ''}`} />
          <span>Refresh Requests</span>
        </button>
      </div>

      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-x-auto">
        {loadingCompanyRequests && companyRequests.length === 0 ? (
          <div className="py-12 text-center text-xs font-mono text-[var(--ink-muted)]">
            Loading Article Studio requests...
          </div>
        ) : companyRequests.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <Building2 className="h-8 w-8 text-[var(--ink-tertiary)] mx-auto" />
            <p className="text-xs text-[var(--ink-muted)]">
              No users have requested an Article Studio from Settings yet.
            </p>
          </div>
        ) : (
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
        )}
      </div>
    </section>
  )
}
