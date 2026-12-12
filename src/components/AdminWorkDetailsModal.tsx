import React, { useState, useEffect, useCallback } from 'react'
import { Link } from '@tanstack/react-router'
import { motion, AnimatePresence } from 'motion/react'
import {
  X,
  RefreshCw,
  Copy,
  Check,
  ExternalLink,
  PenTool,
  Calendar,
  Clock,
  Edit3,
  Globe,
  ShieldAlert,
  Eye,
  EyeOff,
  BarChart3,
  Heart,
  BookOpen,
  Layers,
  FileText,
  Sparkles,
  Trophy,
  Flag,
  History,
  Tag,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  SlidersHorizontal,
} from 'lucide-react'
import {
  getAdminWorkFullDetailsServerFn,
  type AdminWorkFullDetails,
  type AdminWorkDetailChapter,
  type AdminWorkRow,
} from '../server/admin'
import {
  formatAdminDateTime,
  formatRelativeTimeShort,
} from '../lib/adminWorkHelpers'
import { Badge, Button } from '../design-system'
import { UnisexAvatar } from './UnisexAvatar'

type DetailsTabKey = 'overview' | 'metrics' | 'chapters' | 'timeline' | 'governance'

interface AdminWorkFullDetailsContentProps {
  workId: string
  adminToken: string | null
  initialSummary?: AdminWorkRow | null
  onOpenImpressionsAdjust?: (details: AdminWorkFullDetails) => void
  onClose?: () => void
  isEmbedded?: boolean
}

export const AdminWorkFullDetailsContent: React.FC<AdminWorkFullDetailsContentProps> = ({
  workId,
  adminToken,
  initialSummary,
  onOpenImpressionsAdjust,
  onClose,
  isEmbedded = false,
}) => {
  const [details, setDetails] = useState<AdminWorkFullDetails | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<DetailsTabKey>('overview')
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [expandedChapterId, setExpandedChapterId] = useState<string | null>(null)
  const [revealedUpiIds, setRevealedUpiIds] = useState<Record<string, boolean>>({})
  const [expandedAuditIds, setExpandedAuditIds] = useState<Record<string, boolean>>({})

  const loadDetails = useCallback(async () => {
    if (!adminToken || !workId) {
      setIsLoading(false)
      return
    }
    setIsLoading(true)
    setError(null)
    try {
      const res = await getAdminWorkFullDetailsServerFn({
        data: { adminToken, workId },
      })
      setDetails(res)
    } catch (err: any) {
      setError(err?.message || 'Failed to load full work details')
    } finally {
      setIsLoading(false)
    }
  }, [adminToken, workId])

  useEffect(() => {
    void loadDetails()
  }, [loadDetails])

  const handleCopy = (label: string, value: string) => {
    if (!value) return
    navigator.clipboard?.writeText(value).catch(() => {})
    setCopiedKey(label)
    setTimeout(() => setCopiedKey(null), 1500)
  }

  const toggleUpiReveal = (entryId: string) => {
    setRevealedUpiIds((prev) => ({ ...prev, [entryId]: !prev[entryId] }))
  }

  const toggleAuditMeta = (id: string) => {
    setExpandedAuditIds((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  if (isLoading && !details) {
    return (
      <div className="p-8 sm:p-12 flex flex-col items-center justify-center gap-3 text-xs font-mono text-[var(--ink-muted)]">
        <RefreshCw className="h-6 w-6 animate-spin text-[var(--ink-faint)]" />
        <span>Loading complete manuscript telemetry & metadata...</span>
      </div>
    )
  }

  if (error && !details) {
    return (
      <div className="p-6 space-y-4">
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex items-start gap-3 text-xs font-mono text-amber-800 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">Could not load Supabase record for "{initialSummary?.title || workId}"</p>
            <p className="opacity-85">{error}</p>
            {initialSummary?.author.isMock && (
              <p className="text-[11px] opacity-80">
                Note: Client-only mock catalog items without a database row do not have extended telemetry records.
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadDetails()} leftIcon={<RefreshCw className="h-3.5 w-3.5" />}>
            Retry Fetch
          </Button>
          {onClose && (
            <Button variant="ghost" size="sm" onClick={onClose}>
              Close
            </Button>
          )}
        </div>
      </div>
    )
  }

  if (!details) return null

  const { lifecycle, metrics } = details

  const renderChapterRow = (ch: AdminWorkDetailChapter) => {
    const isExpanded = expandedChapterId === ch.id
    return (
      <div
        key={ch.id}
        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden"
      >
        <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-bold text-[var(--ink-faint)]">Ch. {ch.chapterNumber}</span>
              <span className="font-serif font-semibold text-sm text-[var(--ink-primary)] truncate">
                {ch.title}
              </span>
              <Badge
                variant={ch.status === 'published' ? 'default' : 'outline'}
                size="sm"
                className="font-mono text-[9px] uppercase"
              >
                {ch.status}
              </Badge>
              {!ch.isIndexable && (
                <span className="px-1.5 py-0.5 rounded bg-zinc-500/10 text-[var(--ink-muted)] font-mono text-[9px] border border-[var(--border-subtle)]">
                  noindex
                </span>
              )}
            </div>
            {ch.subtitle && (
              <p className="text-[11px] font-serif italic text-[var(--ink-muted)]">{ch.subtitle}</p>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono text-[var(--ink-muted)]">
              <span>/{ch.slug}</span>
              <span>• {ch.wordCount.toLocaleString()} words ({ch.readingTimeMinutes} min)</span>
              <span>• {ch.viewCount.toLocaleString()} views</span>
              <span>• {ch.likeCount.toLocaleString()} hearts</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] font-mono text-[var(--ink-muted)]">
              <span>
                Pub:{' '}
                <strong className="text-[var(--ink-secondary)]">
                  {ch.publishedAt ? formatAdminDateTime(ch.publishedAt) : 'Not published'}
                </strong>
              </span>
              <span>
                Last Edit:{' '}
                <strong className="text-[var(--ink-secondary)]">
                  {formatAdminDateTime(ch.lastEditedAt)}
                </strong>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setExpandedChapterId(isExpanded ? null : ch.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:border-[var(--ink-primary)] text-[11px] font-mono text-[var(--ink-primary)] cursor-pointer transition"
            >
              {isExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
              <span>{isExpanded ? 'Hide Text' : 'Preview Text'}</span>
            </button>
            <Link
              to="/read/$workId/$chapterId"
              params={{ workId: details.id, chapterId: ch.id }}
              target="_blank"
              className="p-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:border-[var(--ink-primary)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition"
              title="Open reader view"
            >
              <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        </div>

        {isExpanded && (
          <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-2.5">
            {ch.excerpt && (
              <div className="text-[11px] font-mono text-[var(--ink-muted)] bg-[var(--bg-subtle)] p-2 rounded border border-[var(--border-subtle)]">
                <span className="font-semibold text-[var(--ink-secondary)]">Excerpt:</span> {ch.excerpt}
              </div>
            )}
            <div className="max-h-72 overflow-y-auto pr-2 font-serif text-sm leading-relaxed text-[var(--ink-primary)] whitespace-pre-wrap">
              {ch.content ? ch.content : <span className="italic text-[var(--ink-muted)]">(Empty chapter content)</span>}
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full">
      {/* Top Header Strip (shown in modal, condensed if embedded) */}
      {!isEmbedded && (
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            {details.cover ? (
              <img
                src={details.cover}
                alt={details.title}
                className="h-16 w-11 rounded-md object-cover border border-[var(--border-strong)] shrink-0 shadow-2xs"
              />
            ) : (
              <div className="h-16 w-11 rounded-md bg-[var(--bg-subtle)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 text-[var(--ink-muted)]">
                <BookOpen className="h-5 w-5" />
              </div>
            )}
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="outline" size="sm" className="font-mono text-[9px] uppercase">
                  {details.status}
                </Badge>
                <Badge
                  variant={details.visibility === 'public' ? 'default' : 'outline'}
                  size="sm"
                  className="font-mono text-[9px] uppercase"
                >
                  {details.visibility}
                </Badge>
                <Badge variant="subtle" size="sm" className="font-mono text-[9px] uppercase">
                  pub: {details.publicationStatus}
                </Badge>
                <span className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] font-mono text-[9px] text-[var(--ink-muted)] uppercase">
                  {details.isIndexable ? 'Indexable' : 'Noindex'}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] font-mono text-[9px] text-[var(--ink-muted)] uppercase">
                  {details.contentRating}
                </span>
              </div>
              <h2 className="font-serif text-lg sm:text-xl font-bold text-[var(--ink-primary)] truncate">
                {details.title}
              </h2>
              {details.subtitle && (
                <p className="text-xs font-serif italic text-[var(--ink-muted)]">{details.subtitle}</p>
              )}
              <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-[var(--ink-muted)]">
                <button
                  type="button"
                  onClick={() => handleCopy('id', details.id)}
                  className="inline-flex items-center gap-1 hover:text-[var(--ink-primary)] cursor-pointer"
                  title="Copy Work UUID"
                >
                  <span>ID: {details.id.slice(0, 8)}...</span>
                  {copiedKey === 'id' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                </button>
                <span>•</span>
                <button
                  type="button"
                  onClick={() => handleCopy('slug', details.slug)}
                  className="inline-flex items-center gap-1 hover:text-[var(--ink-primary)] cursor-pointer"
                  title="Copy Slug"
                >
                  <span>/{details.slug}</span>
                  {copiedKey === 'slug' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadDetails()}
              disabled={isLoading}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[11px] font-mono text-[var(--ink-secondary)] cursor-pointer"
            >
              <RefreshCw className={`h-3 w-3 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <Link
              to="/admin-work-editor/$workId"
              params={{ workId: details.id }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--ink-primary)] text-[var(--accent-contrast)] text-[11px] font-mono font-semibold hover:opacity-90"
            >
              <PenTool className="h-3 w-3" />
              <span>Edit Folio</span>
            </Link>
            <Link
              to="/works/$workId"
              params={{ workId: details.slug || details.id }}
              target="_blank"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[11px] font-mono text-[var(--ink-primary)]"
            >
              <ExternalLink className="h-3 w-3" />
              <span>Public</span>
            </Link>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Always-Visible Publish & Editorial Edit Lifecycle Strip */}
      <div className="px-5 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            <Globe className="h-3 w-3 text-emerald-500" />
            <span>First Published</span>
          </div>
          <div className="mt-1 text-xs font-mono font-semibold text-[var(--ink-primary)]">
            {lifecycle.publishedAt ? (
              <>
                <div>{formatAdminDateTime(lifecycle.publishedAt)}</div>
                <div className="text-[10px] font-normal text-[var(--ink-muted)]">
                  {formatRelativeTimeShort(lifecycle.publishedAt)}
                </div>
              </>
            ) : (
              <span className="inline-block px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px]">
                Unpublished Draft
              </span>
            )}
          </div>
        </div>

        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            <Calendar className="h-3 w-3 text-blue-500" />
            <span>Last Published</span>
          </div>
          <div className="mt-1 text-xs font-mono font-semibold text-[var(--ink-primary)]">
            {lifecycle.lastPublishedAt ? (
              <>
                <div>{formatAdminDateTime(lifecycle.lastPublishedAt)}</div>
                <div className="text-[10px] font-normal text-[var(--ink-muted)]">
                  {formatRelativeTimeShort(lifecycle.lastPublishedAt)}
                </div>
              </>
            ) : (
              <span className="text-[var(--ink-muted)] font-normal">Never published</span>
            )}
          </div>
        </div>

        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            <Edit3 className="h-3 w-3 text-amber-500" />
            <span>Last Editorial Edit</span>
          </div>
          <div className="mt-1 text-xs font-mono font-semibold text-[var(--ink-primary)]">
            <div>{formatAdminDateTime(lifecycle.lastEditedAt)}</div>
            <div className="text-[10px] font-normal text-[var(--ink-muted)] truncate" title={lifecycle.lastEditSummary || ''}>
              {formatRelativeTimeShort(lifecycle.lastEditedAt)}
              {lifecycle.lastEditSummary ? ` • ${lifecycle.lastEditSummary}` : ''}
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            <Clock className="h-3 w-3 text-[var(--ink-faint)]" />
            <span>Created</span>
          </div>
          <div className="mt-1 text-xs font-mono font-semibold text-[var(--ink-primary)]">
            <div>{formatAdminDateTime(lifecycle.createdAt)}</div>
            <div className="text-[10px] font-normal text-[var(--ink-muted)]">
              {formatRelativeTimeShort(lifecycle.createdAt)}
            </div>
          </div>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="px-5 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] flex items-center gap-1 overflow-x-auto">
        {(
          [
            { id: 'overview', label: 'Overview & Taxonomy', icon: BookOpen },
            { id: 'metrics', label: 'Metrics & Reconciliation', icon: BarChart3 },
            {
              id: 'chapters',
              label: `Acts & Chapters (${metrics.chapterCountTotal})`,
              icon: Layers,
            },
            { id: 'timeline', label: `Activity & Audit (${details.auditLogs.length})`, icon: History },
            {
              id: 'governance',
              label: `Lore, Contests & Reports (${details.loreEntities.length + details.contestEntries.length + details.moderationReports.length})`,
              icon: ShieldAlert,
            },
          ] as { id: DetailsTabKey; label: string; icon: React.ComponentType<any> }[]
        ).map((tab) => {
          const Icon = tab.icon
          const active = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-mono border-b-2 whitespace-nowrap transition cursor-pointer ${
                active
                  ? 'border-[var(--ink-primary)] text-[var(--ink-primary)] font-bold'
                  : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          )
        })}
      </div>

      {/* Tab Body */}
      <div className="p-5 overflow-y-auto space-y-5 flex-1">
        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Left 2 columns: Synopsis, Taxonomy, Safety */}
            <div className="lg:col-span-2 space-y-4">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 p-4 space-y-2">
                <h4 className="text-[11px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
                  Synopsis / Description
                </h4>
                <p className="text-sm font-serif leading-relaxed text-[var(--ink-primary)] whitespace-pre-wrap">
                  {details.description || <span className="italic text-[var(--ink-muted)]">No synopsis provided.</span>}
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
                <h4 className="text-[11px] font-mono uppercase tracking-wider text-[var(--ink-muted)] flex items-center gap-1.5">
                  <Tag className="h-3.5 w-3.5" />
                  <span>Taxonomy, Language & Flags</span>
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs font-mono">
                  <div>
                    <div className="text-[10px] text-[var(--ink-muted)]">Category</div>
                    <div className="font-semibold text-[var(--ink-primary)]">{details.category?.name || 'Uncategorized'}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--ink-muted)]">Language</div>
                    <div className="font-semibold text-[var(--ink-primary)] uppercase">{details.language}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--ink-muted)]">Content Rating</div>
                    <div className="font-semibold text-[var(--ink-primary)] capitalize">{details.contentRating}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--ink-muted)]">Trending Pin</div>
                    <div className="font-semibold text-[var(--ink-primary)]">
                      {details.trendingMarkedByAdmin ? 'Pinned' : 'No'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--ink-muted)]">HatchPen Hit</div>
                    <div className="font-semibold text-[var(--ink-primary)]">
                      {details.isHatchpenHit ? 'Yes' : 'No'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--ink-muted)]">SEO Indexable</div>
                    <div className="font-semibold text-[var(--ink-primary)]">
                      {details.isIndexable ? 'true' : 'false'}
                    </div>
                  </div>
                </div>

                {details.genres.length > 0 && (
                  <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                    <div className="text-[10px] font-mono text-[var(--ink-muted)]">Genres</div>
                    <div className="flex flex-wrap gap-1.5">
                      {details.genres.map((g) => (
                        <Badge key={g.id} variant="subtle" size="sm" className="font-mono text-[10px]">
                          {g.name}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {details.tags.length > 0 && (
                  <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                    <div className="text-[10px] font-mono text-[var(--ink-muted)]">Tags</div>
                    <div className="flex flex-wrap gap-1.5">
                      {details.tags.map((t) => (
                        <Badge key={t.id} variant="outline" size="sm" className="font-mono text-[10px]">
                          #{t.name}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {details.curatedCollections.length > 0 && (
                  <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                    <div className="text-[10px] font-mono text-[var(--ink-muted)]">Curated Collections</div>
                    <div className="flex flex-wrap gap-1.5">
                      {details.curatedCollections.map((c) => (
                        <span
                          key={c}
                          className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-300 font-mono text-[10px]"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {(details.contentWarningRequired || details.contentWarningText || details.contentWarningTags.length > 0) && (
                <div className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-4 space-y-2">
                  <h4 className="text-[11px] font-mono uppercase tracking-wider text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    <span>Content Warnings ({details.contentWarningRequired ? 'Required' : 'Advisory'})</span>
                  </h4>
                  {details.contentWarningText && (
                    <p className="text-xs text-[var(--ink-primary)]">{details.contentWarningText}</p>
                  )}
                  {details.contentWarningTags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {details.contentWarningTags.map((cw) => (
                        <span
                          key={cw.id}
                          className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/20 font-mono text-[10px]"
                        >
                          {cw.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right column: Author Card */}
            <div className="space-y-4">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-[11px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
                    Author Identity
                  </h4>
                  {details.author.isMock ? (
                    <span className="px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-600 dark:text-purple-300 font-mono text-[10px] font-semibold">
                      Mock Persona
                    </span>
                  ) : (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-mono text-[10px] font-semibold">
                      Real Member
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <UnisexAvatar src={details.author.avatar || undefined} name={details.author.name} size="md" />
                  <div className="min-w-0">
                    <div className="font-serif font-semibold text-sm text-[var(--ink-primary)] truncate">
                      {details.author.name}
                    </div>
                    <div className="text-xs font-mono text-[var(--ink-muted)] truncate">
                      @{details.author.handle}
                    </div>
                  </div>
                </div>

                {details.author.bio && (
                  <p className="text-xs text-[var(--ink-secondary)] leading-relaxed border-t border-[var(--border-subtle)] pt-2">
                    {details.author.bio}
                  </p>
                )}

                <div className="border-t border-[var(--border-subtle)] pt-2.5 space-y-1.5 text-[11px] font-mono">
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--ink-muted)]">Account Status</span>
                    <span className="font-semibold text-[var(--ink-primary)] uppercase">{details.author.accountStatus}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--ink-muted)]">Username Verified</span>
                    <span className="font-semibold text-[var(--ink-primary)]">
                      {details.author.isUsernameVerified ? 'Yes' : 'No'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--ink-muted)]">Last Seen</span>
                    <span className="text-[var(--ink-primary)]">
                      {details.author.lastSeenAt ? formatRelativeTimeShort(details.author.lastSeenAt) : 'Unknown'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--ink-muted)]">Profile ID</span>
                    <button
                      type="button"
                      onClick={() => handleCopy('authorId', details.author.id)}
                      className="inline-flex items-center gap-1 text-[var(--ink-primary)] hover:underline cursor-pointer"
                    >
                      <span>{details.author.id.slice(0, 8)}...</span>
                      {copiedKey === 'authorId' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                    </button>
                  </div>
                  {details.author.clerkUserId && (
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--ink-muted)]">Clerk ID</span>
                      <span className="truncate max-w-[140px]" title={details.author.clerkUserId}>
                        {details.author.clerkUserId}
                      </span>
                    </div>
                  )}
                </div>

                <Link
                  to="/author/$authorId"
                  params={{ authorId: details.author.handle }}
                  target="_blank"
                  className="inline-flex items-center justify-center gap-1.5 w-full py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:border-[var(--ink-primary)] text-[11px] font-mono text-[var(--ink-primary)] transition"
                >
                  <span>View Author Profile</span>
                  <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'metrics' && (
          <div className="space-y-5">
            {/* Summary KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 p-3.5">
                <div className="text-[10px] font-mono uppercase text-[var(--ink-muted)] flex items-center gap-1">
                  <Eye className="h-3 w-3 text-amber-500" />
                  <span>Views / Reads</span>
                </div>
                <div className="text-xl font-mono font-bold text-[var(--ink-primary)] mt-1">
                  {metrics.viewCount.toLocaleString()}
                </div>
                <div className="text-[10px] font-mono text-[var(--ink-muted)] mt-0.5">
                  Ch. sum: {metrics.chapterViewsSum.toLocaleString()}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 p-3.5">
                <div className="flex items-center justify-between gap-1">
                  <div className="text-[10px] font-mono uppercase text-[var(--ink-muted)] flex items-center gap-1">
                    <BarChart3 className="h-3 w-3 text-amber-500" />
                    <span>Impressions</span>
                  </div>
                  {onOpenImpressionsAdjust && (
                    <button
                      type="button"
                      onClick={() => onOpenImpressionsAdjust(details)}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--ink-primary)] text-[10px] font-mono font-semibold text-[var(--ink-primary)] cursor-pointer"
                    >
                      <SlidersHorizontal className="h-2.5 w-2.5" />
                      <span>Adjust</span>
                    </button>
                  )}
                </div>
                <div className="text-xl font-mono font-bold text-[var(--ink-primary)] mt-1">
                  {metrics.impressionCount.toLocaleString()}
                </div>
                <div className="text-[10px] font-mono text-[var(--ink-muted)] mt-0.5">
                  {metrics.impressionCount > 0
                    ? `View/Impr: ${((metrics.viewCount / metrics.impressionCount) * 100).toFixed(1)}%`
                    : 'No impressions recorded'}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 p-3.5">
                <div className="text-[10px] font-mono uppercase text-[var(--ink-muted)] flex items-center gap-1">
                  <Heart className="h-3 w-3 fill-current" />
                  <span>Hearts / Saves</span>
                </div>
                <div className="text-xl font-mono font-bold text-[var(--ink-primary)] mt-1">
                  {metrics.likeCount.toLocaleString()} <span className="text-xs font-normal text-[var(--ink-muted)]">/ {metrics.saveCount.toLocaleString()}</span>
                </div>
                <div className="text-[10px] font-mono text-[var(--ink-muted)] mt-0.5">
                  Ch. hearts: {metrics.chapterLikesSum.toLocaleString()}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 p-3.5">
                <div className="text-[10px] font-mono uppercase text-[var(--ink-muted)] flex items-center gap-1">
                  <FileText className="h-3 w-3" />
                  <span>Manuscript Volume</span>
                </div>
                <div className="text-xl font-mono font-bold text-[var(--ink-primary)] mt-1">
                  {metrics.wordCount.toLocaleString()} <span className="text-xs font-normal text-[var(--ink-muted)]">w</span>
                </div>
                <div className="text-[10px] font-mono text-[var(--ink-muted)] mt-0.5">
                  {metrics.publishedChapterCount} pub / {metrics.draftChapterCount} draft • {metrics.readingTimeMinutes} min
                </div>
              </div>
            </div>

            {/* Counter Reconciliation Table */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex items-center justify-between">
                <h4 className="text-xs font-mono font-semibold text-[var(--ink-primary)]">
                  Counter Reconciliation (Stored `works` Columns vs Backing Tables)
                </h4>
                <span className="text-[10px] font-mono text-[var(--ink-muted)]">
                  Reading history rows: {metrics.readingHistoryReadersCount !== null ? metrics.readingHistoryReadersCount.toLocaleString() : '—'}
                </span>
              </div>
              <table className="w-full text-left text-xs font-mono">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[10px] uppercase text-[var(--ink-muted)]">
                    <th className="py-2.5 px-4">Metric</th>
                    <th className="py-2.5 px-4 text-right">Stored Counter</th>
                    <th className="py-2.5 px-4 text-right">Backing Table</th>
                    <th className="py-2.5 px-4 text-right">Delta</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {details.reconciliations.map((row) => (
                    <tr key={row.key}>
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-[var(--ink-primary)]">{row.label}</div>
                        <div className="text-[10px] text-[var(--ink-muted)]">{row.sourceLabel}</div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-bold text-[var(--ink-primary)]">
                        {row.storedCount.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 text-right text-[var(--ink-secondary)]">
                        {row.sourceCount !== null ? row.sourceCount.toLocaleString() : 'N/A'}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {row.delta === null ? (
                          <span className="text-[var(--ink-faint)]">—</span>
                        ) : row.delta === 0 ? (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px]">
                            In Sync (0)
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[10px]">
                            {row.delta > 0 ? `+${row.delta.toLocaleString()}` : row.delta.toLocaleString()}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'chapters' && (
          <div className="space-y-4">
            {details.acts.length === 0 && details.unassignedChapters.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-8 text-center text-xs font-mono text-[var(--ink-muted)]">
                No acts or chapters found in database for this work yet.
              </div>
            ) : (
              <>
                {details.acts.map((act) => (
                  <div
                    key={act.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 p-4 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-[var(--ink-primary)] text-[var(--accent-contrast)] font-mono text-[10px] font-bold">
                            ACT {act.actNumber}
                          </span>
                          <h4 className="font-serif text-sm font-semibold text-[var(--ink-primary)]">
                            {act.title}
                          </h4>
                          <Badge variant="outline" size="sm" className="font-mono text-[9px] uppercase">
                            {act.status}
                          </Badge>
                        </div>
                        {act.description && (
                          <p className="text-xs text-[var(--ink-muted)] mt-1">{act.description}</p>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--ink-muted)] flex flex-wrap items-center gap-3">
                        <span>{act.chapters.length} ch</span>
                        <span>{act.wordCount.toLocaleString()} w</span>
                        <span>{act.viewCount.toLocaleString()} views</span>
                        <span>{act.likeCount.toLocaleString()} hearts</span>
                      </div>
                    </div>

                    {act.chapters.length === 0 ? (
                      <p className="text-xs font-mono text-[var(--ink-muted)] italic">No chapters linked to this act.</p>
                    ) : (
                      <div className="space-y-2">{act.chapters.map(renderChapterRow)}</div>
                    )}
                  </div>
                ))}

                {details.unassignedChapters.length > 0 && (
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 p-4 space-y-3">
                    <h4 className="font-mono text-xs font-semibold uppercase text-[var(--ink-muted)]">
                      Chapters Without Act Assignment ({details.unassignedChapters.length})
                    </h4>
                    <div className="space-y-2">{details.unassignedChapters.map(renderChapterRow)}</div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {activeTab === 'timeline' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-2.5 text-xs font-mono">
              <h4 className="text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                Raw Work Activity & Timestamp Metadata
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <span className="text-[var(--ink-muted)]">Last Activity At: </span>
                  <span className="text-[var(--ink-primary)] font-semibold">
                    {formatAdminDateTime(lifecycle.lastActivityAt)}
                  </span>
                </div>
                <div>
                  <span className="text-[var(--ink-muted)]">Last Activity Type: </span>
                  <span className="text-[var(--ink-primary)] font-semibold">
                    {lifecycle.lastActivityType || 'N/A'}
                  </span>
                </div>
                <div>
                  <span className="text-[var(--ink-muted)]">Row Updated At: </span>
                  <span className="text-[var(--ink-primary)]">{formatAdminDateTime(lifecycle.updatedAt)}</span>
                </div>
                <div>
                  <span className="text-[var(--ink-muted)]">Last Edit Summary: </span>
                  <span className="text-[var(--ink-primary)]">{lifecycle.lastEditSummary || '—'}</span>
                </div>
              </div>
              {lifecycle.lastActivityDetail && Object.keys(lifecycle.lastActivityDetail).length > 0 && (
                <pre className="mt-2 p-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[10px] overflow-x-auto text-[var(--ink-secondary)]">
                  {JSON.stringify(lifecycle.lastActivityDetail, null, 2)}
                </pre>
              )}
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
                <h4 className="text-xs font-mono font-semibold text-[var(--ink-primary)]">
                  Audit Logs & Moderation Actions ({details.auditLogs.length})
                </h4>
              </div>
              {details.auditLogs.length === 0 ? (
                <div className="p-6 text-center text-xs font-mono text-[var(--ink-muted)]">
                  No audit or moderation events recorded for this manuscript yet.
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {details.auditLogs.map((log) => (
                    <div key={log.id} className="p-3.5 text-xs font-mono space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge variant={log.source === 'moderation_action' ? 'default' : 'outline'} size="sm" className="text-[9px] uppercase">
                            {log.source === 'moderation_action' ? 'Moderation' : 'Audit'}
                          </Badge>
                          <span className="font-bold text-[var(--ink-primary)]">{log.action}</span>
                        </div>
                        <span className="text-[10px] text-[var(--ink-muted)]">
                          {formatAdminDateTime(log.createdAt)}
                        </span>
                      </div>
                      {log.reason && <p className="text-[var(--ink-secondary)]">Reason: {log.reason}</p>}
                      {log.metadata && Object.keys(log.metadata).length > 0 && (
                        <div>
                          <button
                            type="button"
                            onClick={() => toggleAuditMeta(log.id)}
                            className="text-[10px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] underline cursor-pointer"
                          >
                            {expandedAuditIds[log.id] ? 'Hide Metadata' : 'View Metadata'}
                          </button>
                          {expandedAuditIds[log.id] && (
                            <pre className="mt-1.5 p-2 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[10px] overflow-x-auto">
                              {JSON.stringify(log.metadata, null, 2)}
                            </pre>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'governance' && (
          <div className="space-y-5">
            {/* Contest Entries */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex items-center gap-2">
                <Trophy className="h-3.5 w-3.5 text-amber-500" />
                <h4 className="text-xs font-mono font-semibold text-[var(--ink-primary)]">
                  Contest Submissions ({details.contestEntries.length})
                </h4>
              </div>
              {details.contestEntries.length === 0 ? (
                <div className="p-5 text-xs font-mono text-[var(--ink-muted)]">
                  This work has not been submitted to any contests.
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {details.contestEntries.map((ce) => {
                    const isRevealed = Boolean(revealedUpiIds[ce.id])
                    return (
                      <div key={ce.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-serif text-sm font-semibold text-[var(--ink-primary)]">
                              {ce.contestTitle}
                            </span>
                            <Badge variant="outline" size="sm" className="text-[9px] uppercase">
                              {ce.status}
                            </Badge>
                            <span className="text-[10px] text-[var(--ink-muted)]">({ce.contestStatus})</span>
                          </div>
                          <div className="text-[10px] text-[var(--ink-muted)]">
                            Submitted: {formatAdminDateTime(ce.submittedAt)}
                          </div>
                        </div>

                        {ce.upiIdMasked && (
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-1 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[11px]">
                              UPI: {isRevealed ? ce.upiIdRaw : ce.upiIdMasked}
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleUpiReveal(ce.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--border-subtle)] hover:border-[var(--ink-primary)] text-[10px] cursor-pointer"
                            >
                              {isRevealed ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                              <span>{isRevealed ? 'Hide' : 'Reveal'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Moderation Reports */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex items-center gap-2">
                <Flag className="h-3.5 w-3.5 text-rose-500" />
                <h4 className="text-xs font-mono font-semibold text-[var(--ink-primary)]">
                  Moderation Reports ({details.moderationReports.length})
                </h4>
              </div>
              {details.moderationReports.length === 0 ? (
                <div className="p-5 text-xs font-mono text-[var(--ink-muted)]">
                  No moderation reports targeting this work or its chapters.
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {details.moderationReports.map((rep) => (
                    <div key={rep.id} className="p-3.5 text-xs font-mono space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge variant={rep.status === 'pending' ? 'default' : 'outline'} size="sm" className="text-[9px] uppercase">
                            {rep.status}
                          </Badge>
                          <span className="font-semibold text-[var(--ink-primary)]">{rep.reason}</span>
                          <span className="text-[10px] text-[var(--ink-muted)]">({rep.targetType})</span>
                        </div>
                        <span className="text-[10px] text-[var(--ink-muted)]">
                          {formatAdminDateTime(rep.createdAt)}
                        </span>
                      </div>
                      {rep.description && <p className="text-[var(--ink-secondary)]">{rep.description}</p>}
                      {rep.resolution && (
                        <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                          Resolution: {rep.resolution}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Lore Bible Entities */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                <h4 className="text-xs font-mono font-semibold text-[var(--ink-primary)]">
                  Story Lore Bible ({details.loreEntities.length})
                </h4>
              </div>
              {details.loreEntities.length === 0 ? (
                <div className="p-5 text-xs font-mono text-[var(--ink-muted)]">
                  No lore bible entries stored in DB for this manuscript.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4">
                  {details.loreEntities.map((le) => (
                    <div key={le.id} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 p-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-serif text-sm font-semibold text-[var(--ink-primary)]">{le.name}</span>
                        <Badge variant="outline" size="sm" className="font-mono text-[9px] uppercase">
                          {le.entityType}
                        </Badge>
                      </div>
                      <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">{le.description}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

interface AdminWorkDetailsModalProps {
  isOpen: boolean
  onClose: () => void
  workId: string | null
  adminToken: string | null
  initialSummary?: AdminWorkRow | null
  onOpenImpressionsAdjust?: (details: AdminWorkFullDetails) => void
}

export const AdminWorkDetailsModal: React.FC<AdminWorkDetailsModalProps> = ({
  isOpen,
  onClose,
  workId,
  adminToken,
  initialSummary,
  onOpenImpressionsAdjust,
}) => {
  if (!isOpen || !workId) return null

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-5 bg-black/60 backdrop-blur-xs"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose()
        }}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.97, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, y: 12 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="w-full max-w-5xl h-[88vh] rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden flex flex-col"
        >
          <AdminWorkFullDetailsContent
            workId={workId}
            adminToken={adminToken}
            initialSummary={initialSummary}
            onOpenImpressionsAdjust={onOpenImpressionsAdjust}
            onClose={onClose}
          />
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
