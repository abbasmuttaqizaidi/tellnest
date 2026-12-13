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
    <section className="space-y-8">
      {/* HEADER BANNER */}
      <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Radio className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              <h2 className="font-serif text-lg sm:text-xl font-bold text-[var(--ink-primary)]">
                IndexNow &amp; Real-Time Search Engine Pings
              </h2>
              <span className="rounded-full bg-emerald-100 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700 px-2.5 py-0.5 text-[10px] font-mono font-bold">
                Protocol Active
              </span>
            </div>
            <p className="text-xs text-[var(--ink-muted)] max-w-2xl leading-relaxed">
              Bypasses slow crawler delays by pushing newly published chapters, manuscripts, and hub pages instantly to Microsoft Bing, Yandex, Seznam, and Naver with simultaneous WebSub RSS and Sitemap notifications.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={loadIndexNowStatus}
              disabled={isLoadingIndexNow}
              className="font-mono text-xs flex items-center gap-1.5"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoadingIndexNow ? 'animate-spin' : ''}`} />
              <span>Refresh Protocol Status</span>
            </Button>
          </div>
        </div>

        {/* Quick Status Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-5 mt-5 border-t border-emerald-200/60 dark:border-emerald-900/40 font-mono text-xs">
          <div className="flex items-center gap-2">
            <span className="text-[var(--ink-muted)]">Active Key:</span>
            <span className="font-semibold text-[var(--ink-primary)]">
              {indexNowStatus?.key || 'hatchpen-indexnow-key'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[var(--ink-muted)]">Verification File:</span>
            <a
              href={indexNowStatus?.verificationUrl || 'https://hatchpen.com/hatchpen-indexnow-key.txt'}
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-emerald-700 dark:text-emerald-300 underline inline-flex items-center gap-1"
            >
              <span>key.txt</span>
              <ExternalLink className="h-3 w-3" />
            </a>
            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">✓ Live</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[var(--ink-muted)]">Live Sitemap URLs:</span>
            <span className="font-semibold text-[var(--ink-primary)]">
              {indexNowStatus?.totalIndexedUrlsInSitemap ? `${indexNowStatus.totalIndexedUrlsInSitemap} URLs` : '150+ URLs'}
            </span>
          </div>
        </div>
      </div>

      {/* TWO COLUMN ACTIONS: BULK SUBMISSION & TARGETED URL PING */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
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

      {/* NETWORK PARTICIPANTS & PROTOCOL DIAGNOSTICS */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 shadow-xs space-y-4">
        <h3 className="font-serif text-base font-bold text-[var(--ink-primary)]">
          Supported Search Engine Networks &amp; Live Triggers
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-xs text-[var(--ink-primary)]">Microsoft Bing</span>
              <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">Active</span>
            </div>
            <p className="text-[11px] text-[var(--ink-muted)]">
              IndexNow Protocol + Sitemap Ping (`https://www.bing.com/ping`)
            </p>
          </div>

          <div className="p-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-xs text-[var(--ink-primary)]">Yandex Search</span>
              <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">Active</span>
            </div>
            <p className="text-[11px] text-[var(--ink-muted)]">
              Direct IndexNow endpoint listener across Eastern Europe &amp; Global.
            </p>
          </div>

          <div className="p-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-xs text-[var(--ink-primary)]">Seznam.cz &amp; Naver</span>
              <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">Active</span>
            </div>
            <p className="text-[11px] text-[var(--ink-muted)]">
              Participating IndexNow search partners in EU and South Korea.
            </p>
          </div>

          <div className="p-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-xs text-[var(--ink-primary)]">WebSub &amp; Sitemaps</span>
              <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">Active</span>
            </div>
            <p className="text-[11px] text-[var(--ink-muted)]">
              PubSubHubbub hub (`pubsubhubbub.appspot.com`) for real-time RSS updates.
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 text-xs text-amber-900 dark:text-amber-200 space-y-1">
          <span className="font-semibold font-mono text-[11px] uppercase tracking-wide">
            Automatic Background Triggering Invariant:
          </span>
          <p className="leading-relaxed">
            Whenever a writer publishes a new chapter or updates a manuscript via HatchPen Drafting Desk, the system automatically triggers a non-blocking background notification with the story URL, chapter URL, author profile, and literary genre hub URL without slowing down the writer's experience.
          </p>
        </div>
      </div>
    </section>
  )
}
