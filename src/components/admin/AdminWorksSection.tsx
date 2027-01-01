import { Link } from '@tanstack/react-router'
import {
  BookOpen,
  BarChart3,
  Heart,
  Flame,
  Search,
  X,
  RefreshCw,
  Zap,
  Camera,
  Globe,
  Edit3,
  Eye,
  Bookmark,
  FileSearch,
  Edit,
  Plus,
  TrendingUp,
  UserCheck,
} from 'lucide-react'
import { UnisexAvatar } from '../UnisexAvatar'
import { formatHeartCount } from '../../lib/utils'
import { formatAdminDateTime, formatRelativeTimeShort } from '../../lib/adminWorkHelpers'
import { useAdminPanel } from './AdminPanelContext'
import { StoryHealthBadge } from './StoryHealthBadge'

export function AdminWorksSection() {
  const {
    worksTotalCount,
    combinedAdminWorks,
    worksDirectorySummary,
    worksSearchQuery,
    setWorksSearchQuery,
    worksSortBy,
    setWorksSortBy,
    filteredAdminWorks,
    adminToken,
    fetchWorks,
    worksPage,
    loadingWorks,
    worksFilter,
    setWorksFilter,
    worksVisibilityFilter,
    setWorksVisibilityFilter,
    worksStatusFilter,
    setWorksStatusFilter,
    localhostTestPromotions,
    undoingTestPromoKey,
    handleUndoLocalhostPromotion,
    allWorks,
    openChangeCoverModal,
    openActsAnalyticsModal,
    setSelectedWorkForImpressions,
    setSelectedWorkForHearts,
    setSelectedWorkForSaves,
    setSelectedWorkForDetails,
    openPostChapterModal,
    togglingTrendingWorkId,
    handleToggleTrending,
    togglingHitWorkId,
    handleToggleHatchpenHit,
    openReassignModal,
    worksTotalPages,
  } = useAdminPanel()

  return (
    <section className="space-y-4">
      {/* Works Directory Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            <span>Catalog Scope</span>
            <BookOpen className="h-3.5 w-3.5 text-[var(--ink-faint)]" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-mono font-bold text-[var(--ink-primary)]">
              {(worksTotalCount || combinedAdminWorks.length).toLocaleString()}
            </span>
            <span className="text-[11px] font-mono text-[var(--ink-muted)]">manuscripts</span>
          </div>
          <div className="mt-1 text-[10px] font-mono text-[var(--ink-muted)]">
            {worksDirectorySummary.publicCount} public • {worksDirectorySummary.draftCount} draft
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            <span>Loaded Reach</span>
            <BarChart3 className="h-3.5 w-3.5 text-amber-500" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-mono font-bold text-[var(--ink-primary)]">
              {worksDirectorySummary.totalReads.toLocaleString()}
            </span>
            <span className="text-[11px] font-mono text-[var(--ink-muted)]">reads</span>
          </div>
          <div className="mt-1 text-[10px] font-mono text-[var(--ink-muted)]">
            {worksDirectorySummary.totalImpr.toLocaleString()} impressions
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            <span>Reader Signals</span>
            <Heart className="h-3.5 w-3.5 text-rose-500" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-mono font-bold text-[var(--ink-primary)]">
              {formatHeartCount(worksDirectorySummary.totalHearts, true)}
            </span>
            <span className="text-[11px] font-mono text-[var(--ink-muted)]">hearts</span>
          </div>
          <div className="mt-1 text-[10px] font-mono text-[var(--ink-muted)]">
            {worksDirectorySummary.totalSaves.toLocaleString()} library saves
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            <span>Editorial Curation</span>
            <Flame className="h-3.5 w-3.5 text-amber-500" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-mono font-bold text-[var(--ink-primary)]">
              {worksDirectorySummary.pinnedCount}
            </span>
            <span className="text-[11px] font-mono text-[var(--ink-muted)]">trending pins</span>
          </div>
          <div className="mt-1 text-[10px] font-mono text-[var(--ink-muted)]">
            {worksDirectorySummary.hitsCount} HatchPen Hits
          </div>
        </div>
      </div>

      {/* Unified Filter, Search & Sort Bar */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 shadow-2xs space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--ink-muted)]" />
            <input
              type="text"
              value={worksSearchQuery}
              onChange={(e) => setWorksSearchQuery(e.target.value)}
              placeholder="Search by title, @handle, author, /slug, category, or UUID..."
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-10 pr-9 py-2 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-muted)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
            />
            {worksSearchQuery && (
              <button
                type="button"
                onClick={() => setWorksSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                title="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              value={worksSortBy}
              onChange={(e) => setWorksSortBy(e.target.value as any)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] cursor-pointer"
              aria-label="Sort manuscripts"
            >
              <option value="default">Sort: Default Order</option>
              <option value="published_desc">Sort: Latest Published</option>
              <option value="edited_desc">Sort: Recently Edited</option>
              <option value="views_desc">Sort: Highest Reads</option>
              <option value="impressions_desc">Sort: Highest Impressions</option>
              <option value="saves_desc">Sort: Highest Saves</option>
              <option value="hearts_desc">Sort: Highest Hearts</option>
            </select>

            <span className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--ink-secondary)]">
              {filteredAdminWorks.length} / {combinedAdminWorks.length} shown
            </span>

            <button
              type="button"
              onClick={() => adminToken && fetchWorks(adminToken, worksPage)}
              disabled={loadingWorks}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] transition-all cursor-pointer disabled:opacity-50"
              title="Reload works table"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingWorks ? 'animate-spin' : ''}`} />
              <span>Reload</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
          <div className="flex flex-wrap items-center gap-2">
            {/* Author Origin Filter */}
            <div className="flex items-center gap-1 bg-[var(--bg-subtle)] p-0.5 rounded-lg border border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setWorksFilter('all')}
                className={`px-2.5 py-1 rounded text-[11px] font-mono transition-all cursor-pointer ${
                  worksFilter === 'all'
                    ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold shadow-2xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                All ({combinedAdminWorks.length})
              </button>
              <button
                type="button"
                onClick={() => setWorksFilter('real')}
                className={`px-2.5 py-1 rounded text-[11px] font-mono transition-all cursor-pointer ${
                  worksFilter === 'real'
                    ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold shadow-2xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                Real Users ({combinedAdminWorks.filter((w: any) => !w.author.isMock).length})
              </button>
              <button
                type="button"
                onClick={() => setWorksFilter('mock')}
                className={`px-2.5 py-1 rounded text-[11px] font-mono transition-all cursor-pointer ${
                  worksFilter === 'mock'
                    ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold shadow-2xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                Mock ({combinedAdminWorks.filter((w: any) => w.author.isMock).length})
              </button>
            </div>

            {/* Visibility Filter Pills */}
            <div className="flex items-center gap-1 bg-[var(--bg-subtle)] p-0.5 rounded-lg border border-[var(--border-subtle)]">
              {(['all', 'public', 'unlisted', 'draft'] as const).map((vis) => (
                <button
                  key={vis}
                  type="button"
                  onClick={() => setWorksVisibilityFilter(vis)}
                  className={`px-2 py-1 rounded text-[11px] font-mono capitalize transition-all cursor-pointer ${
                    worksVisibilityFilter === vis
                      ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold shadow-2xs'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {vis === 'all' ? 'All Visibility' : vis}
                </button>
              ))}
            </div>

            {/* Status Filter Pills */}
            <div className="flex items-center gap-1 bg-[var(--bg-subtle)] p-0.5 rounded-lg border border-[var(--border-subtle)]">
              {(['all', 'ongoing', 'completed'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setWorksStatusFilter(st)}
                  className={`px-2 py-1 rounded text-[11px] font-mono capitalize transition-all cursor-pointer ${
                    worksStatusFilter === st
                      ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold shadow-2xs'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {st === 'all' ? 'All Status' : st}
                </button>
              ))}
            </div>
          </div>

          {(worksSearchQuery ||
            worksFilter !== 'all' ||
            worksVisibilityFilter !== 'all' ||
            worksStatusFilter !== 'all' ||
            worksSortBy !== 'default') && (
            <button
              type="button"
              onClick={() => {
                setWorksSearchQuery('')
                setWorksFilter('all')
                setWorksVisibilityFilter('all')
                setWorksStatusFilter('all')
                setWorksSortBy('default')
              }}
              className="text-[11px] font-mono text-[var(--ink-muted)] hover:text-[var(--ink-primary)] underline cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Active Localhost Test Promotions Banner (allows 1-click undo from Works Directory) */}
      {localhostTestPromotions.length > 0 && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="text-xs font-mono font-bold text-amber-900 dark:text-amber-200">
                Active Localhost Test Promotions ({localhostTestPromotions.length})
              </span>
            </div>
            <span className="text-[10px] font-mono text-amber-800/80 dark:text-amber-300/80">
              Test-mode only (`is_test_mode = true`)
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {localhostTestPromotions.map((tp: any) => (
              <div
                key={tp.id}
                className="inline-flex items-center gap-2 rounded-lg border border-amber-500/30 bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-mono"
              >
                <span className="font-semibold text-[var(--ink-primary)] truncate max-w-[180px]">
                  {tp.workTitle}
                </span>
                <span className="text-[10px] text-[var(--ink-muted)]">
                  ({tp.placement === 'bingeable' ? 'Bingeable' : 'Trending'} • ₹{tp.amountInr})
                </span>
                <button
                  type="button"
                  disabled={undoingTestPromoKey === tp.id || undoingTestPromoKey === tp.workId}
                  onClick={() => void handleUndoLocalhostPromotion(tp.workId, tp.workTitle, tp.id)}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 border border-rose-500/30 text-[10px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  <X className="h-2.5 w-2.5" />
                  <span>Undo Test Boost</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Clean 6-Column Works Directory Table */}
      <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xs">
        <table className="w-full text-left border-collapse min-w-[1060px]">
          <thead>
            <tr className="sticky top-0 z-10 border-b border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[10px] font-mono uppercase tracking-wider text-[var(--ink-secondary)] shadow-2xs">
              <th className="py-3 px-4 font-semibold min-w-[290px] w-[31%]">Manuscript</th>
              <th className="py-3 px-4 font-semibold min-w-[165px]">Author</th>
              <th className="py-3 px-4 font-semibold min-w-[195px]">Published / Last Edit</th>
              <th className="py-3 px-4 font-semibold text-right min-w-[155px]">Reach (Reads / Impr)</th>
              <th className="py-3 px-4 font-semibold text-right min-w-[145px]">Engagement</th>
              <th className="py-3 px-4 font-semibold text-right min-w-[235px]">Curation &amp; Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)] text-xs font-mono">
            {loadingWorks ? (
              <tr>
                <td colSpan={6} className="py-16 text-center text-[var(--ink-muted)] font-mono">
                  <RefreshCw className="h-6 w-6 mx-auto mb-2 animate-spin text-[var(--ink-faint)]" />
                  Loading manuscripts...
                </td>
              </tr>
            ) : filteredAdminWorks.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-12 text-center text-[var(--ink-muted)] font-mono">
                  No manuscripts match the current filters.
                </td>
              </tr>
            ) : (
              filteredAdminWorks.map((work: any) => {
                const matchedMock = allWorks.find(
                  (m: any) =>
                    m.id === work.id ||
                    m.title?.toLowerCase().trim() === work.title?.toLowerCase().trim()
                )
                const effectiveSaves = Math.max(
                  0,
                  Number(
                    work.saveCount ??
                      work.totalSaves ??
                      work.save_count ??
                      matchedMock?.totalSaves ??
                      matchedMock?.saveCount ??
                      0
                  )
                )
                const visibilityLabel = (work.visibility || 'public').toLowerCase()

                return (
                  <tr
                    key={work.id}
                    className="hover:bg-[var(--bg-subtle)]/55 transition-colors align-top"
                  >
                    {/* 1. Manuscript Identity & Taxonomic Badges */}
                    <td className="py-3.5 px-4 font-serif text-sm text-[var(--ink-primary)] min-w-[290px]">
                      <div className="flex items-start gap-3">
                        <button
                          type="button"
                          onClick={() => openChangeCoverModal(work)}
                          className="relative h-14 w-10 shrink-0 rounded-md overflow-hidden border border-[var(--border-subtle)] hover:border-[var(--ink-primary)] transition-all group/cover cursor-pointer bg-[var(--bg-subtle)] shadow-2xs mt-0.5"
                          title="Click to change cover image"
                        >
                          {work.cover ? (
                            <img
                              src={work.cover}
                              alt=""
                              className="h-full w-full object-cover group-hover/cover:scale-105 transition-transform"
                            />
                          ) : (
                            <div className="h-full w-full flex items-center justify-center text-[var(--ink-muted)]">
                              <BookOpen className="h-4 w-4" />
                            </div>
                          )}
                          <div className="absolute inset-0 bg-black/45 opacity-0 group-hover/cover:opacity-100 transition-opacity flex items-center justify-center text-white">
                            <Camera className="h-3.5 w-3.5" />
                          </div>
                        </button>

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <Link
                            to="/admin-work-editor/$workId"
                            params={{ workId: work.id }}
                            className="block hover:underline text-[var(--ink-primary)] font-serif text-sm font-semibold leading-snug cursor-pointer"
                            title={`Open Editor for "${work.title}"`}
                          >
                            <span className="line-clamp-1">{work.title}</span>
                          </Link>

                          <div className="text-[10px] font-mono text-[var(--ink-muted)] truncate" title={work.slug || work.id}>
                            /{work.slug || work.id}
                          </div>

                          <div className="flex flex-wrap items-center gap-1 text-[9px] font-mono">
                            <span
                              className={`px-1.5 py-0.5 rounded border uppercase font-semibold ${
                                visibilityLabel === 'public'
                                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                                  : visibilityLabel === 'draft'
                                    ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20'
                                    : 'bg-[var(--bg-subtle)] text-[var(--ink-muted)] border-[var(--border-subtle)]'
                              }`}
                            >
                              {visibilityLabel}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--ink-secondary)] uppercase">
                              {work.status}
                            </span>
                            {work.categoryName && (
                              <span className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--ink-muted)]">
                                {work.categoryName}
                              </span>
                            )}
                            <StoryHealthBadge health={work.storyHealth} />
                            <span className="px-1.5 py-0.5 text-[var(--ink-faint)]">
                              {work.chapterCount || 0} ch · {(work.wordCount || 0).toLocaleString()} w
                            </span>
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* 2. Author */}
                    <td className="py-3.5 px-4 text-[var(--ink-primary)] min-w-[165px]">
                      <div className="flex items-center gap-2.5 pt-0.5">
                        <UnisexAvatar
                          src={work.author.avatar || undefined}
                          name={work.author.name}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="font-medium text-xs text-[var(--ink-primary)] leading-tight flex items-center gap-1.5 truncate">
                            <span className="truncate">{work.author.name}</span>
                            {work.author.isMock && (
                              <span className="inline-block px-1 rounded text-[9px] font-mono font-semibold bg-purple-100 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300 shrink-0">
                                Mock
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-[var(--ink-muted)] font-mono truncate">
                            @{work.author.handle}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* 3. Published & Last Editorial Edit */}
                    <td className="py-3.5 px-4 text-[var(--ink-muted)] text-[11px] min-w-[195px]">
                      <div className="space-y-1.5 leading-tight pt-0.5">
                        <div
                          className="flex items-center gap-1.5"
                          title={`First Published: ${formatAdminDateTime(work.publishedAt)} | Last Published: ${formatAdminDateTime(work.lastPublishedAt)} | Created: ${formatAdminDateTime(work.createdAt || work.postedAt)}`}
                        >
                          <Globe className={`h-3 w-3 shrink-0 ${work.publishedAt ? 'text-emerald-500' : 'text-amber-500'}`} />
                          {work.publishedAt ? (
                            <span className="text-[var(--ink-primary)] font-medium">
                              {formatAdminDateTime(work.publishedAt)}
                            </span>
                          ) : (
                            <span className="inline-block px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-semibold">
                              Unpublished Draft
                            </span>
                          )}
                        </div>

                        <div
                          className="flex items-start gap-1.5 text-[10px]"
                          title={`Last Editorial Edit: ${formatAdminDateTime(work.lastEditedAt)}${work.lastEditSummary ? ` (${work.lastEditSummary})` : ''}`}
                        >
                          <Edit3 className="h-3 w-3 shrink-0 text-amber-500 mt-0.5" />
                          <div className="min-w-0">
                            <div className="text-[var(--ink-secondary)]">
                              {work.lastEditedAt
                                ? `${formatRelativeTimeShort(work.lastEditedAt)} · ${formatAdminDateTime(work.lastEditedAt)}`
                                : '—'}
                            </div>
                            {work.lastEditSummary && (
                              <div className="text-[9px] text-[var(--ink-faint)] truncate max-w-[170px]">
                                {work.lastEditSummary}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* 4. Reach (Reads + Editable Impressions) */}
                    <td className="py-3.5 px-4 text-right min-w-[155px]">
                      <div className="inline-flex flex-col items-stretch gap-1.5 w-[142px]">
                        <button
                          type="button"
                          onClick={() => openActsAnalyticsModal(work)}
                          className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold text-[var(--ink-primary)] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] hover:border-[var(--ink-primary)] hover:bg-[var(--bg-canvas)] transition cursor-pointer"
                          title={`${work.viewCount.toLocaleString()} reads • Click for Acts & Chapters breakdown`}
                        >
                          <span className="inline-flex items-center gap-1 text-[var(--ink-muted)] font-normal text-[10px]">
                            <Eye className="h-3 w-3" />
                            Views
                          </span>
                          <span>{work.viewCount.toLocaleString()}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setSelectedWorkForImpressions(work)}
                          className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold text-[var(--ink-primary)] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] hover:border-amber-500 hover:bg-[var(--bg-canvas)] transition cursor-pointer"
                          title={`${(work.impressionCount || 0).toLocaleString()} impressions • Click to adjust impressions`}
                        >
                          <span className="inline-flex items-center gap-1 text-[var(--ink-muted)] font-normal text-[10px]">
                            <BarChart3 className="h-3 w-3 text-amber-500" />
                            Impr
                          </span>
                          <span>{(work.impressionCount || 0).toLocaleString()}</span>
                        </button>
                      </div>
                    </td>

                    {/* 5. Engagement (Editable Hearts + Editable Saves) */}
                    <td className="py-3.5 px-4 text-right min-w-[145px]">
                      <div className="inline-flex flex-col items-stretch gap-1.5 w-[132px]">
                        <button
                          type="button"
                          onClick={() => {
                            const matched = allWorks.find((w: any) => w.id === work.id) || {
                              ...work,
                              likeCount: work.likeCount || 0,
                              chapters: [],
                            }
                            setSelectedWorkForHearts(matched)
                          }}
                          className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold text-[var(--ink-primary)] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] hover:border-[var(--ink-primary)] hover:bg-[var(--bg-canvas)] transition cursor-pointer"
                          title={`${formatHeartCount(work.likeCount, false)} hearts • Click to adjust`}
                        >
                          <span className="inline-flex items-center gap-1 text-[var(--ink-muted)] font-normal text-[10px]">
                            <Heart className="h-3 w-3 fill-current text-[var(--ink-primary)]" />
                            Hearts
                          </span>
                          <span>{formatHeartCount(work.likeCount, true)}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const matched = matchedMock || work
                            setSelectedWorkForSaves({
                              ...work,
                              ...matched,
                              id: work.id,
                              title: work.title,
                              saveCount: effectiveSaves,
                              totalSaves: effectiveSaves,
                            })
                          }}
                          className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold text-[var(--ink-primary)] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] hover:border-[var(--ink-primary)] hover:bg-[var(--bg-canvas)] transition cursor-pointer"
                          title={`${effectiveSaves.toLocaleString()} library saves • Click to adjust`}
                        >
                          <span className="inline-flex items-center gap-1 text-[var(--ink-muted)] font-normal text-[10px]">
                            <Bookmark className="h-3 w-3 fill-current text-[var(--ink-primary)]" />
                            Saves
                          </span>
                          <span>{effectiveSaves.toLocaleString()}</span>
                        </button>
                      </div>
                    </td>

                    {/* 6. Curation & Actions */}
                    <td className="py-3.5 px-4 text-right min-w-[235px]">
                      <div className="inline-flex flex-col items-end gap-1.5">
                        {/* Primary Actions Row */}
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedWorkForDetails(work)}
                            className="inline-flex items-center gap-1 rounded-md bg-[var(--ink-primary)] text-[var(--accent-contrast)] px-2.5 py-1 text-[11px] font-mono font-semibold hover:opacity-90 cursor-pointer shadow-2xs"
                            title={`Inspect full details, chapters, metrics & audit logs for "${work.title}"`}
                          >
                            <FileSearch className="h-3 w-3" />
                            <span>Details</span>
                          </button>

                          <Link
                            to="/admin-work-editor/$workId"
                            params={{ workId: work.id }}
                            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-mono font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] no-underline cursor-pointer"
                            title="Edit manuscript fields, acts, and chapters"
                          >
                            <Edit className="h-3 w-3" />
                            <span>Edit</span>
                          </Link>

                          <button
                            type="button"
                            onClick={() =>
                              openPostChapterModal(
                                { id: work.id, title: work.title },
                                work.author.name
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-1 text-[11px] font-mono font-medium text-[var(--ink-primary)] hover:border-[var(--ink-primary)] cursor-pointer"
                            title={`Add chapter to ${work.title}`}
                          >
                            <Plus className="h-3 w-3" />
                            <span>Part</span>
                          </button>
                        </div>

                        {/* Quick Curation & Utility Toggles Row */}
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            disabled={togglingTrendingWorkId === work.id}
                            onClick={() => handleToggleTrending(work)}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono transition-all cursor-pointer border ${
                              work.trendingMarkedByAdmin
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/40 font-semibold'
                                : 'bg-[var(--bg-subtle)] text-[var(--ink-muted)] border-[var(--border-subtle)] hover:text-[var(--ink-primary)]'
                            }`}
                            title={
                              work.trendingMarkedByAdmin
                                ? `Pinned to Trending • Click to unpin`
                                : `Pin "${work.title}" to Trending`
                            }
                          >
                            <TrendingUp className="h-2.5 w-2.5" />
                            <span>{work.trendingMarkedByAdmin ? 'Pinned' : 'Pin'}</span>
                          </button>

                          <button
                            type="button"
                            disabled={togglingHitWorkId === work.id}
                            onClick={() => handleToggleHatchpenHit(work)}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono transition-all cursor-pointer border ${
                              work.isHatchpenHit
                                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/40 font-semibold'
                                : 'bg-[var(--bg-subtle)] text-[var(--ink-muted)] border-[var(--border-subtle)] hover:text-[var(--ink-primary)]'
                            }`}
                            title={
                              work.isHatchpenHit
                                ? `Featured in HatchPen Hits • Click to remove`
                                : `Feature "${work.title}" in HatchPen Hits`
                            }
                          >
                            <Flame className="h-2.5 w-2.5" />
                            <span>Hit</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openChangeCoverModal(work)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[10px] font-mono text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:border-[var(--ink-primary)] cursor-pointer"
                            title={`Change cover for "${work.title}"`}
                          >
                            <Camera className="h-2.5 w-2.5" />
                            <span>Cover</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openReassignModal(work)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-purple-500/30 bg-purple-500/10 text-[10px] font-mono text-purple-500 hover:bg-purple-500/20 cursor-pointer"
                            title={`Reassign ownership of "${work.title}"`}
                          >
                            <UserCheck className="h-2.5 w-2.5" />
                          </button>

                          {work.activeLocalTestPromotion && (
                            <button
                              type="button"
                              disabled={
                                undoingTestPromoKey === work.id ||
                                undoingTestPromoKey === work.activeLocalTestPromotion.id
                              }
                              onClick={() =>
                                void handleUndoLocalhostPromotion(
                                  work.id,
                                  work.title,
                                  work.activeLocalTestPromotion?.id
                                )
                              }
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-500/40 bg-amber-500/15 text-[10px] font-mono font-semibold text-amber-800 dark:text-amber-300 hover:bg-rose-500/15 hover:text-rose-700 dark:hover:text-rose-300 hover:border-rose-500/40 cursor-pointer disabled:opacity-50"
                              title={`Undo localhost test boost (${work.activeLocalTestPromotion.placement}) for "${work.title}"`}
                            >
                              <X className="h-2.5 w-2.5" />
                              <span>Undo Boost</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Controls (50 per page) */}
      {worksTotalPages > 1 && (
        <div className="flex items-center justify-between pt-2 text-xs font-mono">
          <span className="text-[var(--ink-muted)]">
            Page {worksPage} of {worksTotalPages} ({worksTotalCount} total manuscripts)
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={worksPage <= 1 || loadingWorks}
              onClick={() => adminToken && fetchWorks(adminToken, worksPage - 1)}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
            >
              Previous
            </button>
            <button
              disabled={worksPage >= worksTotalPages || loadingWorks}
              onClick={() => adminToken && fetchWorks(adminToken, worksPage + 1)}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
