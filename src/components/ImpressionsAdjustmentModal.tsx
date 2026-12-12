import React, { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { BarChart3, X, Plus, Minus, Save, Check, RotateCcw, Sparkles, AlertTriangle } from 'lucide-react'
import {
  adminUpdateWorkImpressionsServerFn,
  getAdminWorkImpressionsServerFn,
} from '../server/admin'

interface ImpressionsAdjustmentModalProps {
  isOpen: boolean
  onClose: () => void
  work: {
    id: string
    title: string
    cover?: string | null
    author?: {
      name?: string
      handle?: string
    }
    impressionCount?: number
    impression_count?: number
    viewCount?: number
  } | null
  adminToken?: string | null
  onImpressionsUpdated?: (newTotalImpressions: number) => void
}

export const ImpressionsAdjustmentModal: React.FC<ImpressionsAdjustmentModalProps> = ({
  isOpen,
  onClose,
  work,
  adminToken,
  onImpressionsUpdated,
}) => {
  const [impressionCount, setImpressionCount] = useState<number>(0)
  const [initialCount, setInitialCount] = useState<number>(0)
  const [uniqueTableCount, setUniqueTableCount] = useState<number | null>(null)
  const [liveViewCount, setLiveViewCount] = useState<number>(0)
  const [isSaving, setIsSaving] = useState(false)
  const [saveSuccess, setSaveSuccess] = useState(false)
  const [isLoadingDb, setIsLoadingDb] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen || !work?.id) return

    const initial = Math.max(
      0,
      Number(work.impressionCount ?? work.impression_count ?? 0)
    )
    setImpressionCount(initial)
    setInitialCount(initial)
    setLiveViewCount(Math.max(0, Number(work.viewCount ?? 0)))
    setUniqueTableCount(null)
    setSaveSuccess(false)
    setErrorMessage(null)

    if (adminToken && work.id) {
      setIsLoadingDb(true)
      getAdminWorkImpressionsServerFn({
        data: { adminToken, workId: work.id },
      })
        .then((res) => {
          if (res?.success) {
            if (typeof res.impressionCount === 'number') {
              setImpressionCount(res.impressionCount)
              setInitialCount(res.impressionCount)
            }
            if (typeof res.viewCount === 'number') {
              setLiveViewCount(res.viewCount)
            }
            setUniqueTableCount(
              typeof res.uniqueImpressionsTableCount === 'number'
                ? res.uniqueImpressionsTableCount
                : null
            )
          }
        })
        .catch((err) => {
          console.warn('[ImpressionsAdjustmentModal] Live DB fetch error:', err)
        })
        .finally(() => {
          setIsLoadingDb(false)
        })
    }
  }, [isOpen, work?.id, adminToken])

  if (!isOpen || !work) return null

  const hasChanges = impressionCount !== initialCount
  const delta = impressionCount - initialCount

  const handleAdjust = (amount: number) => {
    setErrorMessage(null)
    setImpressionCount((prev) => Math.max(0, prev + amount))
  }

  const handleSetDirect = (value: number) => {
    if (isNaN(value)) return
    setErrorMessage(null)
    setImpressionCount(Math.max(0, Math.round(value)))
  }

  const handleReset = () => {
    setErrorMessage(null)
    setImpressionCount(initialCount)
  }

  const handleSave = async () => {
    if (!adminToken || !work.id || !hasChanges) return

    setIsSaving(true)
    setErrorMessage(null)
    try {
      const res = await adminUpdateWorkImpressionsServerFn({
        data: {
          adminToken,
          workId: work.id,
          impressionCount,
        },
      })

      if (res?.success) {
        setSaveSuccess(true)
        setInitialCount(res.newImpressionCount)
        onImpressionsUpdated?.(res.newImpressionCount)
        setTimeout(() => {
          setSaveSuccess(false)
          onClose()
        }, 700)
      }
    } catch (err) {
      console.error('[ImpressionsAdjustmentModal] Save error:', err)
      setErrorMessage(err instanceof Error ? err.message : 'Failed to update impressions')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="w-full max-w-lg rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden flex flex-col"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400">
                <BarChart3 className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-serif text-sm font-semibold text-[var(--ink-primary)] flex items-center gap-2">
                  <span>Adjust Story Impressions</span>
                  {isLoadingDb && (
                    <span className="font-mono text-[10px] text-[var(--ink-muted)] font-normal animate-pulse">
                      (Syncing DB...)
                    </span>
                  )}
                </h3>
                <p className="font-serif text-xs text-[var(--ink-muted)] truncate max-w-sm sm:max-w-md">
                  {work.title}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md hover:bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition cursor-pointer"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Modal Content */}
          <div className="p-5 space-y-4">
            {/* Story Summary Card */}
            <div className="p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {work.cover ? (
                  <img
                    src={work.cover}
                    alt={work.title}
                    className="h-12 w-9 rounded object-cover border border-[var(--border-subtle)] shrink-0 shadow-2xs"
                  />
                ) : (
                  <div className="h-12 w-9 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--ink-muted)] shrink-0">
                    <BarChart3 className="h-4 w-4" />
                  </div>
                )}
                <div className="min-w-0">
                  <h4 className="text-xs font-semibold text-[var(--ink-primary)] truncate font-serif">
                    {work.title}
                  </h4>
                  {work.author?.name && (
                    <p className="text-[11px] text-[var(--ink-muted)] font-mono truncate">
                      By {work.author.name} {work.author.handle ? `(@${work.author.handle})` : ''}
                    </p>
                  )}
                </div>
              </div>

              {/* Delta Pill */}
              <div className="text-right shrink-0">
                {delta !== 0 ? (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono font-bold ${
                      delta > 0
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                        : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                    }`}
                  >
                    {delta > 0 ? `+${delta.toLocaleString()}` : delta.toLocaleString()}
                  </span>
                ) : (
                  <span className="text-[10px] font-mono text-[var(--ink-faint)]">
                    No change
                  </span>
                )}
              </div>
            </div>

            {errorMessage && (
              <div className="p-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-mono flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Main Counter Input */}
            <div className="p-5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-center space-y-4">
              <span className="text-[10px] font-mono uppercase tracking-widest text-[var(--ink-muted)]">
                Stored Impressions Count (works.impression_count)
              </span>

              <div className="flex items-center justify-center gap-4">
                <button
                  type="button"
                  onClick={() => handleAdjust(-1)}
                  disabled={impressionCount <= 0}
                  className="h-9 w-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-canvas)] flex items-center justify-center text-[var(--ink-primary)] hover:border-[var(--ink-primary)] transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  title="Minus 1 impression"
                >
                  <Minus className="h-4 w-4" />
                </button>

                <div>
                  <input
                    type="number"
                    min={0}
                    value={impressionCount}
                    onChange={(e) => handleSetDirect(parseInt(e.target.value, 10) || 0)}
                    className="w-40 text-center text-3xl font-mono font-bold text-[var(--ink-primary)] bg-transparent border-b-2 border-[var(--border-strong)] focus:border-[var(--ink-primary)] focus:outline-none transition py-1"
                  />
                  <div className="text-[10px] font-mono text-[var(--ink-muted)] mt-1">
                    Type directly or use quick step buttons
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleAdjust(1)}
                  className="h-9 w-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-canvas)] flex items-center justify-center text-[var(--ink-primary)] hover:border-[var(--ink-primary)] transition cursor-pointer"
                  title="Plus 1 impression"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>

              {/* Quick Step Pills */}
              <div className="pt-2 border-t border-[var(--border-subtle)]">
                <div className="text-[11px] font-mono text-[var(--ink-muted)] mb-2 flex items-center justify-center gap-1.5">
                  <Sparkles className="h-3 w-3 text-amber-500" />
                  <span>Quick Increments / Decrements:</span>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {[-500, -100, -10, +10, +100, +500, +1000].map((step) => (
                    <button
                      key={step}
                      type="button"
                      onClick={() => handleAdjust(step)}
                      disabled={step < 0 && impressionCount + step < 0}
                      className="px-2.5 py-1 rounded-md text-xs font-mono font-medium border border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-canvas)] hover:border-[var(--ink-primary)] text-[var(--ink-primary)] transition cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      {step > 0 ? `+${step.toLocaleString()}` : step.toLocaleString()}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Telemetry Context */}
            <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2.5">
                <div className="text-[10px] text-[var(--ink-muted)]">Unique Event Rows</div>
                <div className="font-bold text-[var(--ink-primary)]">
                  {uniqueTableCount !== null ? `${uniqueTableCount.toLocaleString()} rows` : '—'}
                </div>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2.5">
                <div className="text-[10px] text-[var(--ink-muted)]">Current Views / Reads</div>
                <div className="font-bold text-[var(--ink-primary)]">
                  {liveViewCount.toLocaleString()}
                </div>
              </div>
            </div>

            {impressionCount < liveViewCount && (
              <div className="text-[11px] font-mono text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/25 p-2.5 rounded-lg">
                Note: Impressions ({impressionCount.toLocaleString()}) is currently lower than Reads ({liveViewCount.toLocaleString()}).
              </div>
            )}

            <div className="text-[11px] font-mono text-[var(--ink-muted)] bg-[var(--bg-subtle)] p-3 rounded-lg border border-[var(--border-subtle)]">
              Updating <code className="text-[10px] bg-[var(--bg-canvas)] px-1 py-0.5 rounded">works.impression_count</code> logs an audit entry and does not alter the manuscript's Last Edited timestamp.
            </div>
          </div>

          {/* Footer Controls */}
          <div className="flex items-center justify-between px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
            <button
              type="button"
              onClick={handleReset}
              disabled={!hasChanges || isSaving}
              className="inline-flex items-center gap-1 text-xs font-mono text-[var(--ink-muted)] hover:text-[var(--ink-primary)] disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="px-3.5 py-1.5 rounded-lg border border-[var(--border-subtle)] text-xs font-mono font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleSave}
                disabled={!hasChanges || isSaving}
                className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-mono font-semibold transition cursor-pointer ${
                  saveSuccess
                    ? 'bg-emerald-600 text-white'
                    : hasChanges
                    ? 'bg-[var(--ink-primary)] text-[var(--accent-contrast)] hover:opacity-90 shadow-xs'
                    : 'bg-[var(--bg-subtle)] text-[var(--ink-muted)] border border-[var(--border-subtle)] cursor-not-allowed'
                }`}
              >
                {isSaving ? (
                  <>
                    <span className="h-3 w-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : saveSuccess ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>Saved!</span>
                  </>
                ) : (
                  <>
                    <Save className="h-3.5 w-3.5" />
                    <span>Save Impressions</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
