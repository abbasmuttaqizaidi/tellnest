import { Radio, RefreshCw, ExternalLink, Zap, CheckCircle2, AlertCircle, Send } from 'lucide-react'
import { Button } from '../../design-system'
import { useAdminPanel } from './AdminPanelContext'

export function AdminIndexingSection() {
  const {
    loadIndexNowStatus,
    isLoadingIndexNow,
    indexNowStatus,
    indexNowSubmitResult,
    handleBulkSubmitCatalogToIndexNow,
    isSubmittingCatalogIndexNow,
    handleCustomPingUrl,
    customPingUrlInput,
    setCustomPingUrlInput,
    customPingResult,
    isPingingCustomUrl,
  } = useAdminPanel()

  return (
    <section className="space-y-4">
      {/* COMPACT PROTOCOL STATUS STRIP */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            <span>Protocol</span>
            <Radio className="h-3.5 w-3.5 text-emerald-500" />
          </div>
          <div className="mt-1 flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span className="text-sm font-mono font-bold text-[var(--ink-primary)]">IndexNow Live</span>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs">
          <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            Verification File
          </div>
          <div className="mt-1 flex items-center gap-2 text-xs font-mono">
            <a
              href={indexNowStatus?.verificationUrl || 'https://hatchpen.com/hatchpen-indexnow-key.txt'}
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-emerald-700 dark:text-emerald-300 underline inline-flex items-center gap-1"
            >
              <span>{indexNowStatus?.key ? `${indexNowStatus.key.slice(0, 12)}…` : 'key.txt'}</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs">
          <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            Sitemap URLs
          </div>
          <div className="mt-1 text-lg font-mono font-bold text-[var(--ink-primary)]">
            {indexNowStatus?.totalIndexedUrlsInSitemap ?? '—'}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs flex items-center justify-between gap-2">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            Status
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={loadIndexNowStatus}
            disabled={isLoadingIndexNow}
            className="font-mono text-xs flex items-center gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoadingIndexNow ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {/* TWO COLUMN ACTIONS: BULK SUBMISSION & TARGETED URL PING */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* CARD 1: CATALOG-WIDE SUBMISSION */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 shadow-xs flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[var(--ink-primary)] font-serif text-base font-bold">
              <Zap className="h-4 w-4 text-[var(--accent)]" />
              <h3>Submit Entire Catalog to IndexNow</h3>
            </div>
            <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
              Queries all public, indexable stories, published chapters, author profiles, and curated browsing shelves directly from the database and dispatches them in one bulk batch to the IndexNow protocol network.
            </p>
          </div>

          {indexNowSubmitResult && (
            <div
              className={`p-3.5 rounded-lg border text-xs font-mono ${
                indexNowSubmitResult.success
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                  : 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200'
              }`}
            >
              <div className="font-semibold flex items-center gap-1.5">
                {indexNowSubmitResult.success ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                )}
                <span>{indexNowSubmitResult.success ? 'Success' : 'Notice'}</span>
              </div>
              <p className="mt-1">{indexNowSubmitResult.message}</p>
              {indexNowSubmitResult.totalUrls > 0 && (
                <p className="text-[10px] mt-1 opacity-80">
                  Total Dispatched: {indexNowSubmitResult.totalUrls} URLs
                </p>
              )}
            </div>
          )}

          <div>
            <Button
              variant="primary"
              size="md"
              onClick={handleBulkSubmitCatalogToIndexNow}
              disabled={isSubmittingCatalogIndexNow}
              className="w-full font-mono text-xs flex items-center justify-center gap-2"
            >
              {isSubmittingCatalogIndexNow ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  <span>Submitting Catalog to IndexNow...</span>
                </>
              ) : (
                <>
                  <Radio className="h-4 w-4" />
                  <span>Submit All Sitemap URLs to IndexNow Now</span>
                </>
              )}
            </Button>
          </div>
        </div>

        {/* CARD 2: TARGETED URL PING */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 shadow-xs flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[var(--ink-primary)] font-serif text-base font-bold">
              <Send className="h-4 w-4 text-[var(--accent)]" />
              <h3>Ping Specific URL / Path</h3>
            </div>
            <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
              Enter an absolute or relative HatchPen path (e.g.{' '}
              <code className="font-mono text-[11px] bg-[var(--bg-subtle)] px-1 py-0.5 rounded">
                /works/pleasure-after-dark
              </code>
              ) to instantly ping Microsoft Bing, IndexNow, and sitemap listeners.
            </p>
          </div>

          <form onSubmit={handleCustomPingUrl} className="space-y-3">
            <div className="relative">
              <input
                type="text"
                value={customPingUrlInput}
                onChange={(e) => setCustomPingUrlInput(e.target.value)}
                placeholder="/works/slug or https://hatchpen.com/read/slug/ch-1"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] font-mono placeholder:text-[var(--ink-faint)] focus:outline-hidden focus:border-[var(--accent)]"
              />
            </div>

            {customPingResult && (
              <div
                className={`p-2.5 rounded-lg border text-xs font-mono ${
                  customPingResult.success
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                    : 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                }`}
              >
                {customPingResult.message}
              </div>
            )}

            <Button
              type="submit"
              variant="outline"
              size="md"
              disabled={isPingingCustomUrl || !customPingUrlInput.trim()}
              className="w-full font-mono text-xs flex items-center justify-center gap-2"
            >
              {isPingingCustomUrl ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  <span>Dispatching Notification...</span>
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  <span>Ping Targeted URL</span>
                </>
              )}
            </Button>
          </form>
        </div>
      </div>

      {/* COMPACT CONNECTED NETWORKS BAR */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3.5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
          <span className="text-[var(--ink-muted)] uppercase tracking-wider mr-1">Connected:</span>
          {['Bing IndexNow', 'Yandex', 'Seznam & Naver', 'WebSub RSS'].map((net) => (
            <span
              key={net}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--ink-primary)]"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {net}
            </span>
          ))}
        </div>
        <p className="text-[11px] font-mono text-[var(--ink-muted)]">
          Auto-pings run in background whenever a chapter is published.
        </p>
      </div>
    </section>
  )
}
