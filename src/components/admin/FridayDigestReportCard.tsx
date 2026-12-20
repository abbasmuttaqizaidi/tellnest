import { useCallback, useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  MailCheck,
  RefreshCw,
  Send,
  Users,
  UserX,
  XCircle,
} from 'lucide-react'
import { Button } from '../../design-system'
import {
  getAdminFridayDigestReportServerFn,
  sendAdminFridayDigestTestServerFn,
} from '../../server/admin'
import type { FridayDigestAdminReport } from '../../server/fridayDigest'
import { formatAdminDateTime } from '../../lib/adminWorkHelpers'
import { useAdminPanel } from './AdminPanelContext'

export function FridayDigestReportCard() {
  const { adminToken, currentClerkUser } = useAdminPanel()
  const [report, setReport] = useState<FridayDigestAdminReport | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isSendingTest, setIsSendingTest] = useState(false)
  const [testNotice, setTestNotice] = useState<{ ok: boolean; text: string } | null>(null)
  const [showLineup, setShowLineup] = useState(true)

  const adminEmail =
    currentClerkUser?.primaryEmailAddress?.emailAddress ||
    currentClerkUser?.emailAddresses?.[0]?.emailAddress ||
    ''

  const loadReport = useCallback(async () => {
    if (!adminToken) return
    setIsLoading(true)
    setErrorMsg(null)
    try {
      const data = await getAdminFridayDigestReportServerFn({
        data: { adminToken },
      })
      setReport(data)
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not load Friday digest report.')
    } finally {
      setIsLoading(false)
    }
  }, [adminToken])

  useEffect(() => {
    loadReport()
  }, [loadReport])

  const handleSendTestPreview = async () => {
    if (!adminToken) return
    const targetEmail = adminEmail || window.prompt('Enter your email address for Friday Digest preview:') || ''
    if (!targetEmail.trim() || !targetEmail.includes('@')) return

    setIsSendingTest(true)
    setTestNotice(null)
    try {
      const res = await sendAdminFridayDigestTestServerFn({
        data: {
          adminToken,
          targetEmail: targetEmail.trim(),
          recipientName: currentClerkUser?.firstName || currentClerkUser?.fullName || 'Admin',
        },
      })
      if (res.success) {
        setTestNotice({
          ok: true,
          text: `${res.simulated ? '[Simulated] ' : ''}Preview sent to ${targetEmail.trim()} (${res.counts.newVoices} New Voices, ${res.counts.trending} Trending, ${res.counts.bingeable} Bingeable).`,
        })
      } else {
        setTestNotice({
          ok: false,
          text: res.error || 'Failed to send Friday digest preview.',
        })
      }
    } catch (err: any) {
      setTestNotice({
        ok: false,
        text: err?.message || 'Failed to send Friday digest preview.',
      })
    } finally {
      setIsSendingTest(false)
    }
  }

  return (
    <div
      id="friday-digest-report"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 shadow-xs space-y-5"
    >
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <CalendarClock className="h-4 w-4 text-[var(--ink-primary)]" />
            <h3 className="font-serif text-base font-semibold text-[var(--ink-primary)]">
              Friday Reading Digest Report
            </h3>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
              Every Fri · 5:00 PM IST · Upstash QStash
            </span>
          </div>
          <p className="text-xs font-mono text-[var(--ink-muted)]">
            From <strong>Ashmita Gosh</strong> (&lt;ashmita.gosh@hatchpen.com&gt;) · Subject: &ldquo;We saved something for your weekend&rdquo; · 5 New Voices, 5 Trending &amp; 5 Bingeable stories.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleSendTestPreview}
            isLoading={isSendingTest}
            className="text-xs"
          >
            <Send className="h-3.5 w-3.5 mr-1.5" />
            Send Test Preview
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadReport}
            isLoading={isLoading}
            className="text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {testNotice && (
        <div
          className={`rounded-lg border px-3.5 py-2.5 text-xs font-mono flex items-center gap-2 ${
            testNotice.ok
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
          }`}
        >
          {testNotice.ok ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <XCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{testNotice.text}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-mono text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {report?.trackingTableMissing && (
        <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs font-mono text-amber-800 dark:text-amber-300 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            Database table <code className="font-bold">friday_digest_runs</code> is not created yet. Apply migration{' '}
            <code className="font-bold">20261220000048_friday_digest_runs.sql</code> in Supabase to persist weekly dispatch history &amp; idempotency logs.
          </span>
        </div>
      )}

      {/* KPI STRIP */}
      {report && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-3">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
                <span>Subscribed Real Users</span>
                <Users className="h-3.5 w-3.5 text-emerald-500" />
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-mono font-bold text-[var(--ink-primary)]">
                  {report.audience.subscribedCount}
                </span>
                <span className="text-[11px] font-mono text-[var(--ink-muted)]">
                  / {report.audience.activeRealProfiles} active
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-3">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
                <span>Opted Out</span>
                <UserX className="h-3.5 w-3.5 text-amber-500" />
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-mono font-bold text-[var(--ink-primary)]">
                  {report.audience.optedOutCount}
                </span>
                <span className="text-[11px] font-mono text-[var(--ink-muted)]">unsubscribed</span>
              </div>
            </div>

            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-3">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
                <span>Total Emails Delivered</span>
                <MailCheck className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-mono font-bold text-[var(--ink-primary)]">
                  {report.totals.totalEmailsSent}
                </span>
                <span className="text-[11px] font-mono text-[var(--ink-muted)]">
                  across {report.totals.completedRuns} {report.totals.completedRuns === 1 ? 'run' : 'runs'}
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-3">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
                <span>Failed Sends</span>
                <XCircle className="h-3.5 w-3.5 text-rose-500" />
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-mono font-bold text-[var(--ink-primary)]">
                  {report.totals.totalFailed}
                </span>
                <span className="text-[11px] font-mono text-[var(--ink-muted)]">
                  total runs: {report.totals.totalRuns}
                </span>
              </div>
            </div>
          </div>

          {/* LIVE LINEUP PREVIEW (5 + 5 + 5) */}
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-semibold text-[var(--ink-primary)]">
                Current Friday Lineup Preview (
                {report.previewSections.newVoices.length} New Voices ·{' '}
                {report.previewSections.trending.length} Trending ·{' '}
                {report.previewSections.bingeable.length} Bingeable)
              </span>
              <button
                type="button"
                onClick={() => setShowLineup((prev) => !prev)}
                className="text-[11px] font-mono text-[var(--ink-muted)] hover:text-[var(--ink-primary)] underline cursor-pointer"
              >
                {showLineup ? 'Hide Lineup' : 'Show Lineup'}
              </button>
            </div>

            {showLineup && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
                {[
                  { label: 'New Voices (Top 5)', items: report.previewSections.newVoices },
                  { label: 'Trending Now (Top 5)', items: report.previewSections.trending },
                  { label: 'Bingeable Reads (Top 5)', items: report.previewSections.bingeable },
                ].map((col) => (
                  <div key={col.label} className="space-y-1.5">
                    <div className="text-[10px] font-mono uppercase tracking-wider font-semibold text-[var(--ink-muted)] border-b border-[var(--border-subtle)] pb-1">
                      {col.label} ({col.items.length}/5)
                    </div>
                    {col.items.length === 0 ? (
                      <p className="text-[11px] font-mono text-[var(--ink-faint)] italic">
                        No eligible stories right now
                      </p>
                    ) : (
                      <ol className="space-y-1 text-xs">
                        {col.items.map((story, idx) => (
                          <li key={story.id} className="truncate font-mono text-[11px] text-[var(--ink-secondary)]">
                            <span className="text-[var(--ink-faint)] mr-1">{idx + 1}.</span>
                            <Link
                              to="/works/$workId"
                              params={{ workId: story.slug || story.id }}
                              className="text-[var(--ink-primary)] hover:underline font-medium"
                            >
                              {story.title}
                            </Link>
                            <span className="text-[10px] text-[var(--ink-muted)]">
                              {' '}
                              · {story.authorName}
                            </span>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* DISPATCH HISTORY TABLE */}
          <div className="space-y-2">
            <h4 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Recent Friday Dispatch Runs
            </h4>

            {report.runs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[var(--border-subtle)] px-4 py-6 text-center text-xs font-mono text-[var(--ink-muted)]">
                No automated Friday digest runs recorded yet. Runs appear here after the first Friday 5:00 PM IST trigger.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
                <table className="w-full text-left text-xs font-mono border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                      <th className="px-3 py-2">Friday Key</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Recipients</th>
                      <th className="px-3 py-2">Sent / Failed</th>
                      <th className="px-3 py-2">Stories (NV / TR / BG)</th>
                      <th className="px-3 py-2">Started</th>
                      <th className="px-3 py-2">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {report.runs.map((run) => (
                      <tr key={run.id} className="hover:bg-[var(--bg-subtle)]/50">
                        <td className="px-3 py-2 font-semibold text-[var(--ink-primary)] whitespace-nowrap">
                          {run.weekKey}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              run.status === 'completed'
                                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                                : run.status === 'failed'
                                  ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25'
                                  : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25'
                            }`}
                          >
                            {run.status}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-[var(--ink-primary)]">{run.recipientCount}</td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{run.sentCount}</span>
                          {' / '}
                          <span className={run.failedCount > 0 ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-[var(--ink-muted)]'}>
                            {run.failedCount}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-[var(--ink-secondary)] whitespace-nowrap">
                          {run.newVoicesCount} / {run.trendingCount} / {run.bingeableCount}
                        </td>
                        <td className="px-3 py-2 text-[var(--ink-muted)] whitespace-nowrap">
                          {formatAdminDateTime(run.completedAt || run.startedAt)}
                        </td>
                        <td className="px-3 py-2 text-[11px] text-[var(--ink-muted)] max-w-xs truncate" title={run.errorMessage || ''}>
                          {run.errorMessage || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
