/**
 * Shared pure helpers for Admin work details inspection, publish/edit lifecycle formatting,
 * metric reconciliation, and sensitive identifier masking.
 */

export interface PublishEditLifecycle {
  createdAt: string
  publishedAt: string | null
  lastPublishedAt: string | null
  lastEditedAt: string | null
  lastEditSummary: string | null
  isPublished: boolean
}

export interface CounterReconciliationItem {
  key: 'views' | 'impressions' | 'hearts' | 'saves' | 'comments'
  label: string
  storedCount: number
  sourceCount: number | null
  sourceLabel: string
  delta: number | null
  hasDiscrepancy: boolean
}

/**
 * Masks sensitive payout identifiers (e.g. UPI handles) for default display in Admin UI.
 */
export function maskUpiId(upi: string | null | undefined): string | null {
  const raw = typeof upi === 'string' ? upi.trim() : ''
  if (!raw) return null

  const atIndex = raw.indexOf('@')
  if (atIndex > 0) {
    const local = raw.slice(0, atIndex)
    const domain = raw.slice(atIndex)
    const prefixLen = local.length <= 2 ? 1 : 2
    return `${local.slice(0, prefixLen)}***${domain}`
  }

  if (raw.length <= 4) {
    return `${raw.slice(0, 1)}***`
  }
  return `${raw.slice(0, 2)}***${raw.slice(-2)}`
}

/**
 * Returns true when an edit summary/activity payload was authored by an administrator
 * rather than the story's writer. Admin changes must never appear in "Last Edit".
 */
export function isAdminAuthoredEdit(
  activityDetail?: Record<string, any> | null,
  explicitSummary?: string | null
): boolean {
  const detail = activityDetail && typeof activityDetail === 'object' ? activityDetail : null
  if (detail?.action === 'work_reassigned') return true
  if (detail?.updatedBy === 'admin' || detail?.actor === 'admin' || detail?.isAdminEdit === true) {
    return true
  }

  const candidates = [explicitSummary, detail?.summaryText, detail?.summary]
  const adminPattern = /\b(?:by|from)\s+admin(?:istrator)?\b|\badmin(?:istrator)?\s+(?:updated|edited|changed|removed|deleted|added|reassigned)\b/i
  return candidates.some((c) => typeof c === 'string' && adminPattern.test(c))
}

/**
 * Produces a concise human-readable summary of the last editorial edit from
 * explicit `last_edit_summary` or fallback `last_activity_type` / `last_activity_detail`.
 */
export function deriveEditSummary(
  activityType?: string | null,
  activityDetail?: Record<string, any> | null,
  explicitSummary?: string | null
): string | null {
  if (isAdminAuthoredEdit(activityDetail, explicitSummary)) {
    return null
  }
  if (typeof explicitSummary === 'string' && explicitSummary.trim()) {
    return explicitSummary.trim()
  }

  const detail = activityDetail && typeof activityDetail === 'object' ? activityDetail : {}
  const chNum = detail.chapter_number ?? detail.chapterNumber
  const chTitle = detail.chapter_title ?? detail.chapterTitle
  const actNum = detail.act_number ?? detail.actNumber
  const actTitle = detail.act_title ?? detail.actTitle

  switch (activityType) {
    case 'chapter_published':
      return chNum ? `Chapter ${chNum}${chTitle ? `: ${String(chTitle).slice(0, 48)}` : ''} (published)` : 'Chapter published'
    case 'chapter_updated':
      return chNum ? `Chapter ${chNum}${chTitle ? `: ${String(chTitle).slice(0, 48)}` : ''} (edited)` : 'Chapter edited'
    case 'chapter_drafted':
      return chNum ? `Chapter ${chNum}${chTitle ? `: ${String(chTitle).slice(0, 48)}` : ''} (drafted)` : 'Chapter drafted'
    case 'act_created':
      return actNum ? `Act ${actNum}${actTitle ? `: ${String(actTitle).slice(0, 48)}` : ''} (added)` : 'Act added'
    case 'act_updated':
      return actNum ? `Act ${actNum}${actTitle ? `: ${String(actTitle).slice(0, 48)}` : ''} (edited)` : 'Act edited'
    case 'work_metadata_updated':
      return typeof detail.summaryText === 'string' && detail.summaryText.trim()
        ? detail.summaryText.trim()
        : 'Manuscript details updated'
    case 'work_created':
      return 'Manuscript created'
    default:
      return null
  }
}

/**
 * Normalizes a work row's publish and last-edit lifecycle timestamps with safe fallbacks
 * for environments before migration 20261213000040 has been applied.
 */
export function resolvePublishAndEditDates(raw: Record<string, any>): PublishEditLifecycle {
  const createdAt =
    raw.created_at ||
    raw.createdAt ||
    raw.published_at ||
    raw.publishedAt ||
    new Date().toISOString()

  const rawPublishedAt = raw.published_at ?? raw.publishedAt ?? null
  const rawLastPublishedAt = raw.last_published_at ?? raw.lastPublishedAt ?? rawPublishedAt
  const pubStatus = String(raw.publication_status ?? raw.publicationStatus ?? '').toLowerCase()
  const visStatus = String(raw.visibility ?? '').toLowerCase()

  const isPublished =
    Boolean(rawPublishedAt) ||
    pubStatus === 'published' ||
    visStatus === 'public' ||
    visStatus === 'unlisted'

  const detail =
    typeof raw.last_activity_detail === 'object'
      ? raw.last_activity_detail
      : typeof raw.lastActivityDetail === 'object'
        ? raw.lastActivityDetail
        : null

  const explicitSummary = raw.last_edit_summary ?? raw.lastEditSummary ?? null
  const hideAdminEdit = isAdminAuthoredEdit(detail, explicitSummary)

  const lastEditedAt = hideAdminEdit
    ? null
    : (raw.last_edited_at ??
      raw.lastEditedAt ??
      raw.last_activity_at ??
      raw.lastActivityAt ??
      raw.updated_at ??
      raw.updatedAt ??
      createdAt)

  const lastEditSummary = hideAdminEdit
    ? null
    : deriveEditSummary(
        raw.last_activity_type ?? raw.lastActivityType ?? null,
        detail,
        explicitSummary
      )

  return {
    createdAt: new Date(createdAt).toISOString(),
    publishedAt: rawPublishedAt ? new Date(rawPublishedAt).toISOString() : null,
    lastPublishedAt: rawLastPublishedAt ? new Date(rawLastPublishedAt).toISOString() : null,
    lastEditedAt: lastEditedAt ? new Date(lastEditedAt).toISOString() : null,
    lastEditSummary,
    isPublished,
  }
}

export function formatAdminDateTime(iso: string | null | undefined, fallback = 'Not set'): string {
  if (!iso) return fallback
  const d = new Date(iso)
  if (isNaN(d.getTime())) return fallback
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function formatAdminDateShort(iso: string | null | undefined, fallback = 'N/A'): string {
  if (!iso) return fallback
  const d = new Date(iso)
  if (isNaN(d.getTime())) return fallback
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export function formatRelativeTimeShort(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  const diffMs = Date.now() - d.getTime()
  if (diffMs < 0) return 'just now'
  const mins = Math.floor(diffMs / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days}d ago`
  const months = Math.floor(days / 30)
  if (months < 12) return `${months}mo ago`
  return `${Math.floor(months / 12)}y ago`
}

/**
 * Compares stored counter columns on `works` against backing event/row tables.
 */
export function computeWorkReconciliations(input: {
  storedViews: number
  uniqueViewsTableCount: number | null
  storedImpressions: number
  uniqueImpressionsTableCount: number | null
  storedLikes: number
  backingLikesCount: number | null
  storedSaves: number
  bookmarksTableCount: number | null
  storedComments: number
  commentsTableCount: number | null
}): CounterReconciliationItem[] {
  const build = (
    key: CounterReconciliationItem['key'],
    label: string,
    storedCount: number,
    sourceCount: number | null,
    sourceLabel: string
  ): CounterReconciliationItem => {
    const safeStored = Math.max(0, Number(storedCount || 0))
    const delta = sourceCount !== null ? safeStored - sourceCount : null
    return {
      key,
      label,
      storedCount: safeStored,
      sourceCount,
      sourceLabel,
      delta,
      hasDiscrepancy: delta !== null && delta !== 0,
    }
  }

  return [
    build('views', 'Views / Reads', input.storedViews, input.uniqueViewsTableCount, 'unique_views rows'),
    build('impressions', 'Impressions', input.storedImpressions, input.uniqueImpressionsTableCount, 'unique_impressions rows'),
    build('hearts', 'Hearts / Likes', input.storedLikes, input.backingLikesCount, 'work_likes + chapter_likes'),
    build('saves', 'Library Saves', input.storedSaves, input.bookmarksTableCount, 'bookmarks rows'),
    build('comments', 'Comments', input.storedComments, input.commentsTableCount, 'comments rows'),
  ]
}
