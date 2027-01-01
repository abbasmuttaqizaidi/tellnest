import type { StoryHealthResult } from '../../lib/storyHealth'

interface StoryHealthBadgeProps {
  health?: StoryHealthResult | null
  showMissingHint?: boolean
  className?: string
}

export function StoryHealthBadge({
  health,
  showMissingHint = false,
  className = '',
}: StoryHealthBadgeProps) {
  if (!health) return null

  const pct = Math.max(0, Math.min(100, Number(health.percentage) || 0))
  const isComplete = Boolean(health.isComplete || pct >= 100)
  const isMid = !isComplete && pct >= 60

  const badgeClasses = isComplete
    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
    : isMid
      ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25'
      : 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25'

  const barClasses = isComplete
    ? 'bg-emerald-500'
    : isMid
      ? 'bg-amber-500'
      : 'bg-rose-500'

  const missingCheckLabels = Array.isArray(health.checks)
    ? health.checks.filter((c) => !c.completed).map((c) => c.missingLabel)
    : Array.isArray(health.missingLabels)
      ? health.missingLabels
      : []

  const tooltip = isComplete
    ? `Story Health: 100% (${health.completedCount}/${health.totalCount} complete)`
    : `Story Health: ${pct}% (${health.completedCount}/${health.totalCount}) • Missing: ${missingCheckLabels.join(', ')}`

  const shortMissingText =
    !isComplete && Array.isArray(health.missingLabels) && health.missingLabels.length > 0
      ? health.missingLabels.length === 1
        ? `Missing: ${health.missingLabels[0]}`
        : `Missing: ${health.missingLabels.slice(0, 2).join(', ')}${health.missingLabels.length > 2 ? ` +${health.missingLabels.length - 2}` : ''}`
      : null

  return (
    <div className={`inline-flex flex-col gap-0.5 ${className}`} title={tooltip}>
      <span
        className={`inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded border font-mono text-[10px] font-semibold whitespace-nowrap w-fit ${badgeClasses}`}
      >
        <span className="h-1.5 w-8 rounded-full bg-current/15 overflow-hidden shrink-0">
          <span
            className={`block h-full rounded-full ${barClasses}`}
            style={{ width: `${pct}%` }}
          />
        </span>
        <span>{pct}%</span>
      </span>
      {showMissingHint && shortMissingText && (
        <span className="font-mono text-[9px] text-[var(--ink-muted)] leading-tight max-w-[140px] truncate">
          {shortMissingText}
        </span>
      )}
    </div>
  )
}
