import React, { useMemo, useState } from 'react'
import { Shuffle, SlidersHorizontal } from 'lucide-react'
import {
  distributeTotalAcrossChapters,
  type DistributeAcrossChaptersResult,
} from '../../lib/adminMetricDistributor'

interface AdminMetricDistributePanelProps {
  metricLabel: 'Views' | 'Likes'
  chapterCount: number
  currentTotal: number
  onDistribute: (values: number[], meta: { total: number; min: number; max: number }) => void
}

export const AdminMetricDistributePanel: React.FC<AdminMetricDistributePanelProps> = ({
  metricLabel,
  chapterCount,
  currentTotal,
  onDistribute,
}) => {
  const [totalInput, setTotalInput] = useState<string>(String(Math.max(0, currentTotal || 0)))
  const [minInput, setMinInput] = useState<string>('0')
  const [maxInput, setMaxInput] = useState<string>(() => {
    const avg = chapterCount > 0 ? Math.ceil(Math.max(100, currentTotal || 0) / chapterCount) : 100
    return String(Math.max(avg * 2, 100))
  })
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [lastPreview, setLastPreview] = useState<string | null>(null)

  const parsedMin = minInput.trim() === '' ? NaN : Math.floor(Number(minInput))
  const parsedMax = maxInput.trim() === '' ? NaN : Math.floor(Number(maxInput))
  const parsedTotal = totalInput.trim() === '' ? NaN : Math.floor(Number(totalInput))

  const feasibleHint = useMemo(() => {
    if (
      chapterCount < 1 ||
      !Number.isFinite(parsedMin) ||
      !Number.isFinite(parsedMax) ||
      parsedMin < 0 ||
      parsedMax < parsedMin
    ) {
      return null
    }
    return {
      minPossible: chapterCount * parsedMin,
      maxPossible: chapterCount * parsedMax,
    }
  }, [chapterCount, parsedMin, parsedMax])

  const handleApplyDistribute = () => {
    setErrorMsg(null)
    setLastPreview(null)

    const result: DistributeAcrossChaptersResult = distributeTotalAcrossChapters({
      chapterCount,
      targetTotal: parsedTotal,
      minPerChapter: parsedMin,
      maxPerChapter: parsedMax,
    })

    if (!result.ok) {
      setErrorMsg(result.error)
      return
    }

    onDistribute(result.values, {
      total: result.total,
      min: parsedMin,
      max: parsedMax,
    })
    setLastPreview(
      `Previewed ${result.total.toLocaleString()} ${metricLabel.toLowerCase()} across ${chapterCount} ch (each ${result.min.toLocaleString()}–${result.max.toLocaleString()}). Click Save to persist.`
    )
  }

  return (
    <div className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)]/70 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-mono font-semibold text-[var(--ink-primary)]">
          <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
          <span>Auto-Distribute {metricLabel} by Range</span>
        </div>
        <span className="text-[10px] font-mono text-[var(--ink-muted)]">
          {chapterCount} {chapterCount === 1 ? 'chapter' : 'chapters'}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <label className="space-y-0.5">
          <span className="block text-[10px] font-mono text-[var(--ink-muted)]">Total Sum</span>
          <input
            type="number"
            min={0}
            value={totalInput}
            onChange={(e) => {
              setTotalInput(e.target.value)
              setErrorMsg(null)
            }}
            placeholder="e.g. 5000"
            className="w-full px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-mono font-semibold text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)]"
          />
        </label>

        <label className="space-y-0.5">
          <span className="block text-[10px] font-mono text-[var(--ink-muted)]">Min / Ch</span>
          <input
            type="number"
            min={0}
            value={minInput}
            onChange={(e) => {
              setMinInput(e.target.value)
              setErrorMsg(null)
            }}
            placeholder="e.g. 400"
            className="w-full px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-mono font-semibold text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)]"
          />
        </label>

        <label className="space-y-0.5">
          <span className="block text-[10px] font-mono text-[var(--ink-muted)]">Max / Ch</span>
          <input
            type="number"
            min={0}
            value={maxInput}
            onChange={(e) => {
              setMaxInput(e.target.value)
              setErrorMsg(null)
            }}
            placeholder="e.g. 1800"
            className="w-full px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-mono font-semibold text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)]"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <span className="text-[10px] font-mono text-[var(--ink-muted)]">
          {feasibleHint
            ? `Feasible total: ${feasibleHint.minPossible.toLocaleString()} – ${feasibleHint.maxPossible.toLocaleString()}`
            : 'Enter valid non-negative integers'}
        </span>

        <button
          type="button"
          disabled={chapterCount < 1}
          onClick={handleApplyDistribute}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[var(--ink-primary)] text-[var(--accent-contrast)] hover:opacity-90 disabled:opacity-40 text-[11px] font-mono font-semibold transition cursor-pointer disabled:cursor-not-allowed"
        >
          <Shuffle className="h-3 w-3" />
          <span>{lastPreview ? 'Shuffle Again' : 'Distribute'}</span>
        </button>
      </div>

      {errorMsg && (
        <p className="text-[10px] font-mono text-rose-600 dark:text-rose-400 leading-snug">
          {errorMsg}
        </p>
      )}
      {lastPreview && !errorMsg && (
        <p className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 leading-snug">
          {lastPreview}
        </p>
      )}
    </div>
  )
}
