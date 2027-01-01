import React, { useState, useEffect, useMemo } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { Heart, X, ChevronDown, ChevronRight, Plus, Minus, Save, Check, RotateCcw } from 'lucide-react'
import { type Work, type Act, type Chapter } from '../data/mockData'
import { adminBatchSaveHeartsServerFn, getAdminWorkActsAnalyticsServerFn } from '../server/admin'
import { AdminMetricDistributePanel } from './admin/AdminMetricDistributePanel'

interface HeartsBreakdownModalProps {
  isOpen: boolean
  onClose: () => void
  work: Work
  adminToken?: string | null
  allowAdminAdjust?: boolean
  onHeartsUpdated?: (newTotalHearts: number, updatedChapters: Array<{ id: string; heartCount: number }>) => void
}

export const HeartsBreakdownModal: React.FC<HeartsBreakdownModalProps> = ({
  isOpen,
  onClose,
  work,
  adminToken,
  allowAdminAdjust = false,
  onHeartsUpdated,
}) => {
  const canAdminAdjust = Boolean(allowAdminAdjust && adminToken)
  const [expandedActs, setExpandedActs] = useState<Record<string, boolean>>({})
  const [isSaving, setIsSaving] = useState(false)
  const [hasChanges, setHasChanges] = useState(false)
  const [saveSuccess, setSaveSuccess] = useState(false)
  const [isLoadingDb, setIsLoadingDb] = useState(false)
  const [loadedActs, setLoadedActs] = useState<Act[]>([])
  const [loadedChapters, setLoadedChapters] = useState<Chapter[]>([])

  // Local state: Chapter hearts map and Story-level hearts
  const [chapterHeartsMap, setChapterHeartsMap] = useState<Record<string, number>>({})
  const [storyHearts, setStoryHearts] = useState<number>(0)
  const [initialState, setInitialState] = useState<{
    storyHearts: number
    chapterHearts: Record<string, number>
  }>({ storyHearts: 0, chapterHearts: {} })

  // Derived: Sum of all chapter hearts
  const sumOfChapterHearts = useMemo(() => {
    return Object.values(chapterHeartsMap).reduce((acc, val) => acc + (val || 0), 0)
  }, [chapterHeartsMap])

  // Derived: Total work hearts = Story Hearts + Sum of Chapter Hearts
  const totalWorkHearts = useMemo(() => {
    return storyHearts + sumOfChapterHearts
  }, [storyHearts, sumOfChapterHearts])

  // Initialize or fetch accurate DB counts when modal opens
  useEffect(() => {
    if (!isOpen || !work?.id) return

    const initialWorkHearts = Math.max(0, Number(work.likeCount ?? (work as any)?.like_count ?? 0))
    const initialChMap: Record<string, number> = {}

    ;(work.chapters || []).forEach((ch) => {
      initialChMap[ch.id] = Math.max(0, Number(ch.likeCount ?? (ch as any)?.like_count ?? 0))
    })

    const initialChaptersSum = Object.values(initialChMap).reduce((a, b) => a + (b || 0), 0)
    const initialStory = Math.max(0, initialWorkHearts - initialChaptersSum)

    setChapterHeartsMap(initialChMap)
    setStoryHearts(initialStory)
    setLoadedActs(work.acts || [])
    setLoadedChapters(work.chapters || [])
    setInitialState({
      storyHearts: initialStory,
      chapterHearts: { ...initialChMap },
    })
    setHasChanges(false)
    setSaveSuccess(false)

    // Expand all acts by default
    const actExpandMap: Record<string, boolean> = {}
    ;(work.acts || []).forEach((a) => {
      actExpandMap[a.id] = true
    })
    setExpandedActs(actExpandMap)

    // Fetch live DB counts if adminToken is available
    if (adminToken && work.id) {
      setIsLoadingDb(true)
      getAdminWorkActsAnalyticsServerFn({
        data: { adminToken, workId: work.id },
      })
        .then((res) => {
          if (res) {
            const dbWorkHearts = Math.max(0, Number(res.totalHearts ?? initialWorkHearts))
            const dbChMap: Record<string, number> = {}
            const dbActsMapped: Act[] = []
            const dbChaptersMapped: Chapter[] = []

            res.acts.forEach((a) => {
              actExpandMap[a.id] = true
              dbActsMapped.push({
                id: a.id,
                workId: work.id,
                number: a.actNumber,
                title: a.title,
                slug: `act-${a.actNumber}`,
                description: a.description || '',
                status: 'published' as const,
              } as any)
              a.chapters.forEach((c) => {
                dbChMap[c.id] = Math.max(0, Number(c.heartCount ?? 0))
                dbChaptersMapped.push({
                  id: c.id,
                  number: c.chapterNumber,
                  title: c.title,
                  actId: a.id,
                  actNumber: a.actNumber,
                  likeCount: Math.max(0, Number(c.heartCount ?? 0)),
                  status: 'published',
                } as any)
              })
            })

            const dbChaptersSum = Object.values(dbChMap).reduce((a, b) => a + (b || 0), 0)
            const dbStory = Math.max(0, dbWorkHearts - dbChaptersSum)

            setChapterHeartsMap(dbChMap)
            setStoryHearts(dbStory)
            if (dbActsMapped.length > 0) setLoadedActs(dbActsMapped)
            if (dbChaptersMapped.length > 0) setLoadedChapters(dbChaptersMapped)
            setInitialState({
              storyHearts: dbStory,
              chapterHearts: { ...dbChMap },
            })
            setExpandedActs(actExpandMap)
          }
        })
        .catch((e) => console.warn('[HeartsBreakdownModal] DB load error:', e))
        .finally(() => setIsLoadingDb(false))
    }
  }, [isOpen, work?.id, adminToken])

  if (!isOpen) return null

  const toggleAct = (actId: string) => {
    setExpandedActs((prev) => ({ ...prev, [actId]: !prev[actId] }))
  }

  // Adjust total directly (automatically rebalances story hearts)
  const handleAdjustTotalHearts = (delta: number) => {
    setHasChanges(true)
    setSaveSuccess(false)
    setStoryHearts((prev) => Math.max(0, prev + delta))
  }

  const handleSetDirectTotalHearts = (value: number) => {
    setHasChanges(true)
    setSaveSuccess(false)
    const targetTotal = Math.max(0, isNaN(value) ? 0 : value)
    // Story hearts takes the remainder (clamped to 0)
    const rebalancedStory = Math.max(0, targetTotal - sumOfChapterHearts)
    setStoryHearts(rebalancedStory)
  }

  // Chapter-level hearts adjustments
  const handleAdjustChapterHearts = (chapterId: string, delta: number) => {
    setHasChanges(true)
    setSaveSuccess(false)

    setChapterHeartsMap((prev) => {
      const cur = prev[chapterId] || 0
      const next = Math.max(0, cur + delta)
      return { ...prev, [chapterId]: next }
    })
  }

  const handleSetDirectChapterHearts = (chapterId: string, value: number) => {
    setHasChanges(true)
    setSaveSuccess(false)

    const next = Math.max(0, isNaN(value) ? 0 : value)
    setChapterHeartsMap((prev) => ({ ...prev, [chapterId]: next }))
  }

  // Apply distributed chapter likes to local state only (nothing saves until admin clicks Save Hearts)
  const handleDistributeHearts = (values: number[]) => {
    if (!canAdminAdjust) return
    const chaptersToUpdate = loadedChapters.length > 0 ? loadedChapters : (work.chapters || [])
    if (chaptersToUpdate.length === 0) return

    setHasChanges(true)
    setSaveSuccess(false)

    const updated: Record<string, number> = {}
    chaptersToUpdate.forEach((ch, idx) => {
      updated[ch.id] = Math.max(0, Math.round(values[idx] ?? 0))
    })
    setChapterHeartsMap(updated)
    // Ensure Total Work Hearts === exact distributed sum across chapters
    setStoryHearts(0)
  }

  const handleReset = () => {
    setStoryHearts(initialState.storyHearts)
    setChapterHeartsMap({ ...initialState.chapterHearts })
    setHasChanges(false)
    setSaveSuccess(false)
  }

  // Save changes to database
  const handleSaveAll = async () => {
    if (!adminToken || !work?.id) return
    setIsSaving(true)

    try {
      const chapterHeartsList = Object.entries(chapterHeartsMap).map(([chapterId, count]) => ({
        chapterId,
        heartCount: Math.max(0, Math.round(count)),
      }))

      // Total work hearts is guaranteed to be storyHearts + sumOfChapterHearts
      const finalWorkHearts = storyHearts + sumOfChapterHearts

      const res = await adminBatchSaveHeartsServerFn({
        data: {
          adminToken,
          workId: work.id,
          workHearts: finalWorkHearts,
          chapterHearts: chapterHeartsList,
        },
      })

      if (res.success) {
        setHasChanges(false)
        setSaveSuccess(true)
        setInitialState({
          storyHearts,
          chapterHearts: { ...chapterHeartsMap },
        })

        onHeartsUpdated?.(
          finalWorkHearts,
          chapterHeartsList.map((c) => ({ id: c.chapterId, heartCount: c.heartCount }))
        )

        setTimeout(() => setSaveSuccess(false), 3000)
      }
    } catch (err: any) {
      console.error('[HeartsBreakdownModal] Save error:', err)
      alert(`Failed to save hearts: ${err?.message || 'Unknown error'}`)
    } finally {
      setIsSaving(false)
    }
  }

  // Map acts with chapters (prefers live DB-loaded acts/chapters when opened from admin tables)
  const rawActs = loadedActs.length > 0 ? loadedActs : (work.acts || [])
  const chaptersList = loadedChapters.length > 0 ? loadedChapters : (work.chapters || [])

  const actsList: Array<{
    id: string
    number: number
    title: string
    chapters: Chapter[]
  }> =
    rawActs.length > 0
      ? rawActs.map((act) => {
          const actChs = chaptersList.filter(
            (c) => c.actId === act.id
          )
          return {
            id: act.id,
            number: act.number,
            title: act.title,
            chapters: actChs,
          }
        })
      : [
          {
            id: `act-1-${work.id}`,
            number: 1,
            title: 'Act I: Main Manuscript',
            chapters: chaptersList,
          },
        ]

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="w-full max-w-xl rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden flex flex-col"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
                <Heart className="h-4 w-4 fill-current text-[var(--ink-primary)]" />
              </div>
              <div>
                <h3 className="font-serif text-sm font-semibold text-[var(--ink-primary)] flex items-center gap-2">
                  <span>Adjust Hearts & Appreciation</span>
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
              onClick={onClose}
              className="p-1.5 rounded-md hover:bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition cursor-pointer"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Compact Total Work Hearts Row */}
          <div className="px-5 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 bg-[var(--bg-subtle)]/40">
            <div className="min-w-0">
              <div className="font-mono text-xs font-semibold text-[var(--ink-primary)]">
                Total Work Hearts
              </div>
              <div className="text-[10px] font-mono text-[var(--ink-muted)] truncate">
                {storyHearts > 0
                  ? `${sumOfChapterHearts.toLocaleString()} chapters + ${storyHearts.toLocaleString()} direct story likes`
                  : `${chaptersList.length} ${chaptersList.length === 1 ? 'chapter' : 'chapters'} synced`}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {canAdminAdjust ? (
                <>
                  <input
                    type="number"
                    min={sumOfChapterHearts}
                    value={totalWorkHearts}
                    onChange={(e) => handleSetDirectTotalHearts(parseInt(e.target.value) || 0)}
                    className="w-20 px-2 py-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-right font-mono text-xs font-bold text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)]"
                    title="Type total work hearts directly"
                  />
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => handleAdjustTotalHearts(1)}
                      className="p-1 rounded hover:bg-[var(--ink-primary)] hover:text-[var(--accent-contrast)] text-[var(--ink-secondary)] border border-[var(--border-subtle)] transition cursor-pointer"
                      title="+1 Total Heart"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAdjustTotalHearts(-1)}
                      disabled={storyHearts <= 0}
                      className="p-1 rounded hover:bg-[var(--ink-primary)] hover:text-[var(--accent-contrast)] text-[var(--ink-secondary)] border border-[var(--border-subtle)] transition cursor-pointer disabled:opacity-40"
                      title="-1 Total Heart"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                  </div>
                </>
              ) : (
                <span className="font-mono text-base font-bold text-[var(--ink-primary)]">
                  {totalWorkHearts.toLocaleString()}
                </span>
              )}
            </div>
          </div>

          {/* Body */}
          <div className="p-4 sm:p-5 max-h-[60vh] overflow-y-auto space-y-4">
            {/* Admin-only Auto-Distribute by Total & Range */}
            {canAdminAdjust && chaptersList.length > 0 && (
              <AdminMetricDistributePanel
                metricLabel="Likes"
                chapterCount={chaptersList.length}
                currentTotal={totalWorkHearts}
                onDistribute={(values) => handleDistributeHearts(values)}
              />
            )}

            {/* Acts & Chapters List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h5 className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)] font-semibold">
                  Chapter Hearts Breakdown ({chaptersList.length})
                </h5>
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                    Sum: <strong className="text-[var(--ink-primary)]">{sumOfChapterHearts.toLocaleString()}</strong>
                  </span>
                  {canAdminAdjust && hasChanges && (
                    <button
                      type="button"
                      onClick={handleReset}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-medium border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition cursor-pointer"
                      title="Reset to original counts"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>
              </div>

              {actsList.map((act) => {
                const isExpanded = expandedActs[act.id] !== false
                const actChs = act.chapters || []
                const actHearts = actChs.reduce(
                  (sum, c) => sum + (chapterHeartsMap[c.id] || 0),
                  0
                )

                return (
                  <div
                    key={act.id}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden"
                  >
                    {/* Act Header */}
                    <div
                      onClick={() => toggleAct(act.id)}
                      className="flex items-center justify-between px-3.5 py-2 cursor-pointer hover:bg-[var(--bg-subtle)] transition select-none"
                    >
                      <div className="flex items-center gap-2 font-mono text-xs font-semibold text-[var(--ink-primary)] truncate">
                        {isExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5 text-[var(--ink-muted)] shrink-0" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 text-[var(--ink-muted)] shrink-0" />
                        )}
                        <span className="truncate">Act {act.number}: {act.title}</span>
                      </div>

                      <div className="flex items-center gap-1 font-mono text-[11px] text-[var(--ink-muted)] shrink-0">
                        <Heart className="h-3 w-3 fill-current text-[var(--ink-primary)]" />
                        <span>{actHearts.toLocaleString()}</span>
                      </div>
                    </div>

                    {/* Chapters under Act */}
                    {isExpanded && actChs.length > 0 && (
                      <div className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                        {actChs.map((ch) => {
                          const chHeartCount = chapterHeartsMap[ch.id] ?? 0

                          return (
                            <div
                              key={ch.id}
                              className="flex items-center justify-between px-3.5 py-2 pl-6 sm:pl-7 text-xs"
                            >
                              <span className="font-serif text-[var(--ink-secondary)] truncate pr-2">
                                {ch.number}. {ch.title}
                              </span>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {canAdminAdjust ? (
                                  <>
                                    <input
                                      type="number"
                                      min={0}
                                      value={chHeartCount}
                                      onChange={(e) =>
                                        handleSetDirectChapterHearts(ch.id, parseInt(e.target.value) || 0)
                                      }
                                      className="w-16 px-1.5 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-right font-mono text-[11px] font-medium text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)]"
                                      title="Type chapter hearts directly"
                                    />
                                    <div className="flex items-center gap-0.5">
                                      <button
                                        type="button"
                                        onClick={() => handleAdjustChapterHearts(ch.id, 1)}
                                        className="p-1 rounded hover:bg-[var(--ink-primary)] hover:text-[var(--accent-contrast)] text-[var(--ink-secondary)] border border-[var(--border-subtle)] transition cursor-pointer"
                                        title="+1 Heart"
                                      >
                                        <Plus className="h-2.5 w-2.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleAdjustChapterHearts(ch.id, -1)}
                                        disabled={chHeartCount <= 0}
                                        className="p-1 rounded hover:bg-[var(--ink-primary)] hover:text-[var(--accent-contrast)] text-[var(--ink-secondary)] border border-[var(--border-subtle)] transition cursor-pointer disabled:opacity-40"
                                        title="-1 Heart"
                                      >
                                        <Minus className="h-2.5 w-2.5" />
                                      </button>
                                    </div>
                                  </>
                                ) : (
                                  <span className="font-mono text-[11px] text-[var(--ink-primary)] font-medium">
                                    {chHeartCount.toLocaleString()}
                                  </span>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {/* Footer with Save / Close */}
          <div className="px-5 py-3 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] flex items-center justify-between">
            <div className="text-[11px] font-mono text-[var(--ink-muted)]">
              {saveSuccess && (
                <span className="text-emerald-500 flex items-center gap-1 font-semibold">
                  <Check className="h-3 w-3" /> Saved to Database!
                </span>
              )}
              {hasChanges && !saveSuccess && (
                <span className="text-amber-500 font-semibold">
                  Unsaved changes
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] text-xs font-mono text-[var(--ink-primary)] transition cursor-pointer"
              >
                {hasChanges ? 'Cancel' : 'Close'}
              </button>

              {canAdminAdjust && (
                <button
                  type="button"
                  onClick={handleSaveAll}
                  disabled={isSaving || !hasChanges}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-mono font-semibold transition cursor-pointer shadow-xs ${
                    hasChanges
                      ? 'bg-[var(--ink-primary)] text-[var(--accent-contrast)] hover:opacity-90'
                      : 'bg-[var(--bg-subtle)] text-[var(--ink-muted)] border border-[var(--border-subtle)] cursor-not-allowed'
                  }`}
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{isSaving ? 'Saving...' : 'Save Hearts'}</span>
                </button>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
