import { useState, useMemo, useEffect, useCallback } from 'react'
import { Link } from '@tanstack/react-router'
import { CheckCircle2, Clock, Eye, MousePointerClick, Percent, RefreshCw, Search, X, XCircle, Zap } from 'lucide-react'
import { UnisexAvatar } from '../UnisexAvatar'
import { formatAdminDateTime, formatRelativeTimeShort } from '../../lib/adminWorkHelpers'
import { useAdminPanel } from './AdminPanelContext'
import type { AdminPromotionFunnelSession } from '../../server/admin'
import {
  adminApproveFreePromotionRequestServerFn,
  adminGetFreePromotionRequestsServerFn,
  adminRejectFreePromotionRequestServerFn,
  type AdminFreePromotionRequest,
} from '../../server/razorpay'

export function AdminPromotionsSection() {
  const {
    adminToken,
    promotionFunnelSessions,
    loadingPromotionFunnel,
    loadPromotionFunnel,
  } = useAdminPanel()

  const [freeRequests, setFreeRequests] = useState<AdminFreePromotionRequest[]>([])
  const [loadingFreeRequests, setLoadingFreeRequests] = useState(false)
  const [actionOrderId, setActionOrderId] = useState<string | null>(null)
  const [freeReqNotice, setFreeReqNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null)

  const loadFreeRequests = useCallback(async () => {
    if (!adminToken) return
    setLoadingFreeRequests(true)
    try {
      const list = await adminGetFreePromotionRequestsServerFn({ data: { adminToken } })
      setFreeRequests(Array.isArray(list) ? list : [])
    } catch {
      // Non-fatal
    } finally {
      setLoadingFreeRequests(false)
    }
  }, [adminToken])

  useEffect(() => {
    void loadFreeRequests()
  }, [loadFreeRequests])

  const handleApproveFreeRequest = async (orderId: string) => {
    if (!adminToken || actionOrderId) return
    setActionOrderId(orderId)
    setFreeReqNotice(null)
    try {
      const res = await adminApproveFreePromotionRequestServerFn({
        data: { adminToken, orderId },
      })
      if (res?.success) {
        setFreeReqNotice({ type: 'success', message: res.message })
        await loadFreeRequests()
      } else {
        setFreeReqNotice({ type: 'error', message: res?.message || 'Could not approve request.' })
      }
    } catch (err: any) {
      setFreeReqNotice({ type: 'error', message: err?.message || 'Failed to approve request.' })
    } finally {
      setActionOrderId(null)
    }
  }

  const handleRejectFreeRequest = async (orderId: string) => {
    if (!adminToken || actionOrderId) return
    const reason = window.prompt('Optional rejection reason (shown in audit record):') || undefined
    setActionOrderId(orderId)
    setFreeReqNotice(null)
    try {
      const res = await adminRejectFreePromotionRequestServerFn({
        data: { adminToken, orderId, reason },
      })
      if (res?.success) {
        setFreeReqNotice({ type: 'success', message: res.message })
        await loadFreeRequests()
      } else {
        setFreeReqNotice({ type: 'error', message: res?.message || 'Could not reject request.' })
      }
    } catch (err: any) {
      setFreeReqNotice({ type: 'error', message: err?.message || 'Failed to reject request.' })
    } finally {
      setActionOrderId(null)
    }
  }

  const pendingFreeRequestsCount = useMemo(
    () => freeRequests.filter((r) => r.status === 'pending_approval').length,
    [freeRequests]
  )

  const [stageFilter, setStageFilter] = useState<'all' | 'opened_only' | 'clicked_boost'>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [includeTestEvents, setIncludeTestEvents] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false
    const host = window.location.hostname.toLowerCase()
    return host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local')
  })

  const sessions = (promotionFunnelSessions || []) as AdminPromotionFunnelSession[]

  const modeFilteredSessions = useMemo(
    () => (includeTestEvents ? sessions : sessions.filter((s) => !s.isTestMode)),
    [sessions, includeTestEvents]
  )

  const summary = useMemo(() => {
    const level1Count = modeFilteredSessions.filter((s) => Boolean(s.modalOpenedAt)).length
    const level2Count = modeFilteredSessions.filter((s) => Boolean(s.boostClickedAt)).length
    const ctrPct = level1Count > 0 ? Math.round((level2Count / level1Count) * 100) : 0
    const uniqueAuthors = new Set(modeFilteredSessions.map((s) => s.author.id)).size
    return { level1Count, level2Count, ctrPct, uniqueAuthors }
  }, [modeFilteredSessions])

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return modeFilteredSessions.filter((s) => {
      if (stageFilter !== 'all' && s.stage !== stageFilter) return false
      if (!q) return true
      return (
        s.author.name.toLowerCase().includes(q) ||
        s.author.handle.toLowerCase().includes(q) ||
        s.work.title.toLowerCase().includes(q)
      )
    })
  }, [modeFilteredSessions, stageFilter, searchQuery])

  return (
    <section className="space-y-4">
      {/* FREE FIRST-TIME BOOST REQUESTS */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-amber-500" />
            <h3 className="font-serif text-base font-bold text-[var(--ink-primary)]">
              Free First-Time Boost Requests
            </h3>
            {pendingFreeRequestsCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-800 dark:text-amber-300 font-mono text-[10px] font-bold">
                {pendingFreeRequestsCount} Pending
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => void loadFreeRequests()}
            disabled={loadingFreeRequests}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[11px] font-mono hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${loadingFreeRequests ? 'animate-spin' : ''}`} />
            <span>Refresh Requests</span>
          </button>
        </div>

        {freeReqNotice && (
          <p
            className={`text-xs font-mono font-medium ${
              freeReqNotice.type === 'error'
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {freeReqNotice.message}
          </p>
        )}

        {freeRequests.length === 0 ? (
          <p className="text-xs font-mono text-[var(--ink-muted)] py-3">
            No free first-time boost requests yet.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] overflow-hidden">
            {freeRequests.map((req) => {
              const isBusy = actionOrderId === req.id
              return (
                <div
                  key={req.id}
                  className="p-3 bg-[var(--bg-canvas)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <UnisexAvatar
                      src={req.author.avatar || undefined}
                      name={req.author.name}
                      size="sm"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-serif font-semibold text-[var(--ink-primary)] truncate">
                          {req.workSlug ? (
                            <Link to="/works/$workId" params={{ workId: req.workSlug }} className="hover:underline">
                              {req.workTitle}
                            </Link>
                          ) : (
                            req.workTitle
                          )}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] font-mono text-[9px] uppercase font-semibold text-[var(--ink-secondary)]">
                          {req.placement === 'bingeable' ? 'Bingeable' : 'Trending'}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded border font-mono text-[9px] uppercase font-semibold ${
                            req.status === 'pending_approval'
                              ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
                              : req.status === 'paid'
                                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                : 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30'
                          }`}
                        >
                          {req.status === 'pending_approval'
                            ? 'Pending'
                            : req.status === 'paid'
                              ? 'Approved Live'
                              : 'Rejected'}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono text-[var(--ink-muted)]">
                        {req.author.name} (@{req.author.handle}) • {formatRelativeTimeShort(req.createdAt)} · {formatAdminDateTime(req.createdAt)}
                      </p>
                    </div>
                  </div>

                  {req.status === 'pending_approval' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRejectFreeRequest(req.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] hover:border-rose-500/50 hover:text-rose-600 text-[11px] font-mono font-medium cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Reject</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleApproveFreeRequest(req.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--ink-primary)] text-[var(--accent-contrast)] hover:opacity-90 text-[11px] font-mono font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{isBusy ? 'Approving...' : 'Approve & Go Live'}</span>
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* 2-LEVEL BOOST FUNNEL KPI STRIP */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            <span>Level 1 · Modal Opened</span>
            <Eye className="h-3.5 w-3.5 text-[var(--ink-faint)]" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-mono font-bold text-[var(--ink-primary)]">
              {summary.level1Count}
            </span>
            <span className="text-[11px] font-mono text-[var(--ink-muted)]">
              {summary.uniqueAuthors} {summary.uniqueAuthors === 1 ? 'user' : 'users'}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            <span>Level 2 · Boost Clicked</span>
            <MousePointerClick className="h-3.5 w-3.5 text-emerald-500" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-mono font-bold text-[var(--ink-primary)]">
              {summary.level2Count}
            </span>
            <span className="text-[11px] font-mono text-[var(--ink-muted)]">
              button clicks
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            <span>Click-Through Rate</span>
            <Percent className="h-3.5 w-3.5 text-amber-500" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-mono font-bold text-[var(--ink-primary)]">
              {summary.ctrPct}%
            </span>
            <span className="text-[11px] font-mono text-[var(--ink-muted)]">
              open → click
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs flex items-center justify-between gap-2">
          <label className="inline-flex items-center gap-2 text-[11px] font-mono text-[var(--ink-muted)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeTestEvents}
              onChange={(e) => setIncludeTestEvents(e.target.checked)}
              className="rounded border-[var(--border-subtle)] accent-[var(--ink-primary)]"
            />
            <span>Include Test</span>
          </label>

          <button
            type="button"
            onClick={() => void loadPromotionFunnel()}
            disabled={loadingPromotionFunnel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-mono hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingPromotionFunnel ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* SEARCH & STAGE FILTERS */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 shadow-2xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--ink-muted)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by story name, author name, or @username..."
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-10 pr-9 py-2 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-muted)] focus:outline-none focus:border-[var(--ink-primary)]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-[var(--bg-subtle)] text-[var(--ink-muted)] cursor-pointer"
              title="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {[
            { id: 'all' as const, label: 'All', count: modeFilteredSessions.length },
            {
              id: 'opened_only' as const,
              label: 'Modal Only',
              count: modeFilteredSessions.filter((s) => s.stage === 'opened_only').length,
            },
            {
              id: 'clicked_boost' as const,
              label: 'Clicked Boost',
              count: modeFilteredSessions.filter((s) => s.stage === 'clicked_boost').length,
            },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setStageFilter(pill.id)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono transition-colors whitespace-nowrap cursor-pointer ${
                stageFilter === pill.id
                  ? 'bg-[var(--ink-primary)] text-[var(--accent-contrast)] font-semibold'
                  : 'bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {pill.label} ({pill.count})
            </button>
          ))}
        </div>
      </div>

      {/* MINIMAL FUNNEL TABLE (USER + STORY NAME + LEVEL 1 + LEVEL 2) */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xs overflow-hidden">
        {loadingPromotionFunnel && sessions.length === 0 ? (
          <div className="py-12 text-center text-xs font-mono text-[var(--ink-muted)]">
            Loading boost funnel activity...
          </div>
        ) : filteredSessions.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <Zap className="h-8 w-8 text-[var(--ink-faint)] mx-auto" />
            <p className="text-xs text-[var(--ink-muted)]">
              No boost attempts recorded yet matching current filters.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile cards */}
            <div className="md:hidden divide-y divide-[var(--border-subtle)]">
              {filteredSessions.map((s) => (
                <div key={s.funnelSessionId} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UnisexAvatar src={s.author.avatar || undefined} name={s.author.name} size="sm" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                          {s.author.name}
                        </p>
                        <p className="text-[11px] font-mono text-[var(--ink-muted)] truncate">
                          @{s.author.handle}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold shrink-0 ${
                        s.stage === 'clicked_boost'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {s.stage === 'clicked_boost' ? 'Clicked Boost' : 'Modal Only'}
                    </span>
                  </div>

                  <p className="font-serif text-sm font-semibold text-[var(--ink-primary)] truncate">
                    {s.work.title}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-[var(--ink-muted)]">
                    <span>
                      Opened: {s.modalOpenedAt ? formatRelativeTimeShort(s.modalOpenedAt) : '—'}
                    </span>
                    <span>
                      Clicked: {s.boostClickedAt ? formatRelativeTimeShort(s.boostClickedAt) : '—'}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-muted)]">
                  <tr>
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">Story Name</th>
                    <th className="py-3 px-4">Stage</th>
                    <th className="py-3 px-4">Level 1 · Modal Opened</th>
                    <th className="py-3 px-4">Level 2 · Boost Clicked</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {filteredSessions.map((s) => (
                    <tr key={s.funnelSessionId} className="hover:bg-[var(--bg-subtle)]/40">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <UnisexAvatar src={s.author.avatar || undefined} name={s.author.name} size="sm" />
                          <div className="min-w-0">
                            <p className="font-medium text-[var(--ink-primary)] truncate">
                              {s.author.name}
                            </p>
                            <p className="text-[11px] font-mono text-[var(--ink-muted)] truncate">
                              @{s.author.handle}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4 max-w-[260px]">
                        {s.work.id ? (
                          <Link
                            to="/admin-work-editor/$workId"
                            params={{ workId: s.work.id }}
                            className="font-serif text-sm font-semibold text-[var(--ink-primary)] hover:underline truncate block"
                          >
                            {s.work.title}
                          </Link>
                        ) : (
                          <span className="font-serif text-sm font-semibold text-[var(--ink-primary)] truncate block">
                            {s.work.title}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold ${
                            s.stage === 'clicked_boost'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {s.stage === 'clicked_boost' ? 'Clicked Boost' : 'Modal Only'}
                        </span>
                      </td>

                      <td
                        className="py-3 px-4 font-mono text-[11px] text-[var(--ink-muted)] whitespace-nowrap"
                        title={s.modalOpenedAt ? formatAdminDateTime(s.modalOpenedAt) : undefined}
                      >
                        {s.modalOpenedAt ? formatRelativeTimeShort(s.modalOpenedAt) : '—'}
                      </td>

                      <td
                        className="py-3 px-4 font-mono text-[11px] whitespace-nowrap"
                        title={s.boostClickedAt ? formatAdminDateTime(s.boostClickedAt) : undefined}
                      >
                        {s.boostClickedAt ? (
                          <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                            {formatRelativeTimeShort(s.boostClickedAt)}
                          </span>
                        ) : (
                          <span className="text-[var(--ink-faint)]">—</span>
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
