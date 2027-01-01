import React, { useMemo } from 'react'
import { CheckCircle2, Circle } from 'lucide-react'
import { evaluateStoryHealth } from '../../lib/storyHealth'

interface WorkHealthProgressBarProps {
  cover?: string | null
  description?: string | null
  category?: string | null
  genre?: string | null
  tags?: Array<string | null | undefined> | null
  defaultCoverAsset: string
}

export const WorkHealthProgressBar: React.FC<WorkHealthProgressBarProps> = ({
  cover,
  description,
  category,
  genre,
  tags,
  defaultCoverAsset,
}) => {
  const storyHealth = useMemo(
    () =>
      evaluateStoryHealth(
        {
          cover,
          description,
          category,
          genre,
          tags,
        },
        { defaultCoverAsset }
      ),
    [cover, description, category, genre, tags, defaultCoverAsset]
  )

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 sm:px-4 shadow-2xs space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-[var(--ink-primary)]">
            Work Health
          </span>
          <span className="text-xs font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {storyHealth.percentage}%
          </span>
        </div>

        <span className="text-[11px] text-[var(--ink-muted)]">
          {storyHealth.isComplete
            ? 'All 5 checks complete — ready for keyword search'
            : `${storyHealth.totalCount - storyHealth.completedCount} remaining for 100% search visibility`}
        </span>
      </div>

      <div className="grid grid-cols-5 gap-1.5">
        {storyHealth.checks.map((check) => (
          <div key={check.key} className="space-y-1 min-w-0">
            <div
              className={`h-2 w-full rounded-full transition-colors duration-300 ${
                check.completed
                  ? 'bg-emerald-500'
                  : 'bg-neutral-200 dark:bg-neutral-800'
              }`}
            />
            <div className="hidden sm:flex items-center gap-1 text-[10.5px] truncate">
              {check.completed ? (
                <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Circle className="h-3 w-3 shrink-0 text-neutral-400 dark:text-neutral-500" />
              )}
              <span
                className={`truncate ${
                  check.completed
                    ? 'text-[var(--ink-primary)] font-medium'
                    : 'text-[var(--ink-secondary)]'
                }`}
              >
                {check.completed ? check.label : check.missingLabel}
              </span>
            </div>
          </div>
        ))}
      </div>

      <p className="sm:hidden text-[10.5px] text-[var(--ink-secondary)]">
        {storyHealth.isComplete
          ? 'All checks complete.'
          : `Remaining: ${storyHealth.checks
              .filter((c) => !c.completed)
              .map((c) => c.missingLabel)
              .join(' · ')}`}
      </p>
    </div>
  )
}
