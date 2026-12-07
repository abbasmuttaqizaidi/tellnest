import { useEffect, useRef } from 'react'
import {
  buildChapterAnalyticsParams,
  trackAnalyticsEvent,
  type AnalyticsChapterInput,
  type AnalyticsWorkInput,
  type ChapterProgressMilestone,
} from '../googleAnalytics.ts'

export interface ChapterEngagementConfig {
  milestones: readonly ChapterProgressMilestone[]
  minFloorSeconds: number
  maxCapSeconds: number
  wordsPerSecondThreshold: number
  maxSingleTickMs: number
}

export const DEFAULT_CHAPTER_ENGAGEMENT_CONFIG: ChapterEngagementConfig = {
  milestones: [25, 50, 75, 90, 100],
  minFloorSeconds: 5,
  maxCapSeconds: 60,
  wordsPerSecondThreshold: 12,
  maxSingleTickMs: 5000,
}

export function getResolvedChapterEngagementConfig(
  overrides?: Partial<ChapterEngagementConfig>
): ChapterEngagementConfig {
  let envMinFloor: number | undefined
  try {
    const raw =
      typeof import.meta !== 'undefined'
        ? (import.meta as any).env?.VITE_GA_MIN_CHAPTER_READ_SECONDS
        : undefined
    const parsed = raw !== undefined ? Number(raw) : NaN
    if (Number.isFinite(parsed) && parsed > 0) {
      envMinFloor = Math.round(parsed)
    }
  } catch {
    // Ignore env read errors
  }

  return {
    ...DEFAULT_CHAPTER_ENGAGEMENT_CONFIG,
    ...(envMinFloor !== undefined ? { minFloorSeconds: envMinFloor } : {}),
    ...overrides,
  }
}

export function calculateMinActiveReadingSeconds(
  wordCount: number,
  config: ChapterEngagementConfig = DEFAULT_CHAPTER_ENGAGEMENT_CONFIG
): number {
  const safeWords = Number.isFinite(wordCount) && wordCount > 0 ? wordCount : 0
  if (safeWords <= 0) return config.minFloorSeconds
  const computed = Math.round(safeWords / Math.max(1, config.wordsPerSecondThreshold))
  return Math.min(config.maxCapSeconds, Math.max(config.minFloorSeconds, computed))
}

export interface ArticleViewportRect {
  top: number
  height: number
  bottom: number
}

export interface ChapterReadingSnapshot {
  hasStarted: boolean
  hasCompleted: boolean
  activeReadingSeconds: number
  maxScrollPercent: number
  firedMilestones: ChapterProgressMilestone[]
  isShortChapter: boolean
  minRequiredSeconds: number
}

export interface ChapterReadingEngineCallbacks {
  onStart: () => void
  onProgress: (milestone: ChapterProgressMilestone, readingTimeSeconds: number) => void
  onComplete: (readingTimeSeconds: number) => void
}

/**
 * Pure, deterministic state machine for chapter reading visibility,
 * container-scoped scroll progress, active reading time, and completion gating.
 */
export class ChapterReadingTrackerEngine {
  private config: ChapterEngagementConfig
  private minRequiredSeconds: number
  private callbacks: ChapterReadingEngineCallbacks

  private hasStarted = false
  private hasCompleted = false
  private firedMilestones = new Set<ChapterProgressMilestone>()

  private maxScrollPercent = 0
  private isShortChapter = false
  private isContentVisible = false
  private isEndVisible = false
  private isTabVisible = true
  private isBlockedByModal = false

  private activeReadingMs = 0
  private lastTickTimestamp: number | null = null

  constructor(options: {
    wordCount: number
    config?: Partial<ChapterEngagementConfig>
    isTabVisible?: boolean
    isBlockedByModal?: boolean
    callbacks: ChapterReadingEngineCallbacks
  }) {
    this.config = getResolvedChapterEngagementConfig(options.config)
    this.minRequiredSeconds = calculateMinActiveReadingSeconds(options.wordCount, this.config)
    this.isTabVisible = options.isTabVisible ?? true
    this.isBlockedByModal = options.isBlockedByModal ?? false
    this.callbacks = options.callbacks
  }

  private isActivelyReading(): boolean {
    return this.isTabVisible && !this.isBlockedByModal && this.isContentVisible
  }

  private flushElapsed(now: number): void {
    if (this.lastTickTimestamp !== null && this.isActivelyReading()) {
      const rawDelta = Math.max(0, now - this.lastTickTimestamp)
      const cappedDelta = Math.min(this.config.maxSingleTickMs, rawDelta)
      this.activeReadingMs += cappedDelta
      this.lastTickTimestamp = now
    }
  }

  private syncTimerAnchor(now: number): void {
    if (this.isActivelyReading()) {
      if (this.lastTickTimestamp === null) {
        this.lastTickTimestamp = now
      }
    } else {
      this.lastTickTimestamp = null
    }
  }

  setContentVisible(visible: boolean, now = Date.now()): void {
    if (this.isContentVisible === visible) return
    if (!visible) {
      this.flushElapsed(now)
    }
    this.isContentVisible = visible
    this.syncTimerAnchor(now)
    this.evaluate(now)
  }

  setEndVisible(visible: boolean, now = Date.now()): void {
    if (this.isEndVisible === visible) return
    this.flushElapsed(now)
    this.isEndVisible = visible
    this.syncTimerAnchor(now)
    this.evaluate(now)
  }

  setTabVisible(visible: boolean, now = Date.now()): void {
    if (this.isTabVisible === visible) return
    if (!visible) {
      this.flushElapsed(now)
    }
    this.isTabVisible = visible
    this.syncTimerAnchor(now)
    if (visible) {
      this.evaluate(now)
    }
  }

  setBlockedByModal(blocked: boolean, now = Date.now()): void {
    if (this.isBlockedByModal === blocked) return
    if (blocked) {
      this.flushElapsed(now)
    }
    this.isBlockedByModal = blocked
    this.syncTimerAnchor(now)
    if (!blocked) {
      this.evaluate(now)
    }
  }

  updateViewportMetrics(
    rect: ArticleViewportRect,
    viewportHeight: number,
    now = Date.now()
  ): void {
    if (!rect || rect.height <= 0 || viewportHeight <= 0) return

    this.flushElapsed(now)

    const isIntersectingArticle = rect.bottom > 0 && rect.top < viewportHeight
    this.isContentVisible = isIntersectingArticle

    // Short chapter detection: the whole article fits within the viewport without scrolling
    if (rect.top >= -8 && rect.bottom <= viewportHeight + 24) {
      this.isShortChapter = true
    }

    const visibleBottomInArticle = Math.min(rect.height, Math.max(0, viewportHeight - rect.top))
    const currentPercent = Math.min(100, Math.max(0, (visibleBottomInArticle / rect.height) * 100))
    if (currentPercent > this.maxScrollPercent) {
      this.maxScrollPercent = currentPercent
    }

    if (rect.bottom <= viewportHeight + 16 && rect.top < viewportHeight) {
      this.isEndVisible = true
    }

    this.syncTimerAnchor(now)
    this.evaluate(now)
  }

  tick(now = Date.now()): void {
    this.flushElapsed(now)
    this.syncTimerAnchor(now)
    this.evaluate(now)
  }

  private evaluate(now: number): void {
    if (!this.isActivelyReading()) return

    if (!this.hasStarted) {
      this.hasStarted = true
      if (this.lastTickTimestamp === null) {
        this.lastTickTimestamp = now
      }
      this.callbacks.onStart()
    }

    const activeSeconds = Math.floor(this.activeReadingMs / 1000)

    for (const milestone of this.config.milestones) {
      if (this.firedMilestones.has(milestone)) continue

      if (milestone < 100) {
        const minTimeForMilestone = this.isShortChapter
          ? Math.max(1, Math.round((this.minRequiredSeconds * milestone) / 100))
          : Math.max(1, Math.floor((this.minRequiredSeconds * milestone) / 200))

        const scrollSatisfied = this.isShortChapter
          ? this.isContentVisible
          : this.maxScrollPercent >= milestone

        if (scrollSatisfied && activeSeconds >= minTimeForMilestone) {
          this.firedMilestones.add(milestone)
          this.callbacks.onProgress(milestone, activeSeconds)
        }
      } else {
        // 100% milestone & chapter_complete require chapter-end visibility AND minimum active reading time
        const endReached = this.isEndVisible || this.maxScrollPercent >= 98
        if (endReached && activeSeconds >= this.minRequiredSeconds) {
          this.firedMilestones.add(100)
          this.callbacks.onProgress(100, activeSeconds)
          if (!this.hasCompleted) {
            this.hasCompleted = true
            this.callbacks.onComplete(activeSeconds)
          }
        }
      }
    }
  }

  getSnapshot(): ChapterReadingSnapshot {
    return {
      hasStarted: this.hasStarted,
      hasCompleted: this.hasCompleted,
      activeReadingSeconds: Math.floor(this.activeReadingMs / 1000),
      maxScrollPercent: Math.round(this.maxScrollPercent),
      firedMilestones: Array.from(this.firedMilestones),
      isShortChapter: this.isShortChapter,
      minRequiredSeconds: this.minRequiredSeconds,
    }
  }

  destroy(): void {
    this.lastTickTimestamp = null
  }
}

export interface UseChapterReadingAnalyticsOptions {
  articleRef: React.RefObject<HTMLElement | null>
  endSentinelRef: React.RefObject<HTMLElement | null>
  work: AnalyticsWorkInput | undefined
  chapter: AnalyticsChapterInput | undefined
  chapterNumber?: number
  wordCount: number
  isLoggedIn: boolean
  isFreeChapter: boolean
  enabled: boolean
  isBlockedByModal: boolean
  onContentVisibleStart?: () => void
}

export function useChapterReadingAnalytics(options: UseChapterReadingAnalyticsOptions) {
  const {
    articleRef,
    endSentinelRef,
    work,
    chapter,
    chapterNumber,
    wordCount,
    isLoggedIn,
    isFreeChapter,
    enabled,
    isBlockedByModal,
    onContentVisibleStart,
  } = options

  const engineRef = useRef<ChapterReadingTrackerEngine | null>(null)
  const latestMetaRef = useRef({
    work,
    chapter,
    chapterNumber,
    isLoggedIn,
    isFreeChapter,
    onContentVisibleStart,
  })
  latestMetaRef.current = {
    work,
    chapter,
    chapterNumber,
    isLoggedIn,
    isFreeChapter,
    onContentVisibleStart,
  }

  const blockedRef = useRef(isBlockedByModal)
  blockedRef.current = isBlockedByModal

  useEffect(() => {
    engineRef.current?.setBlockedByModal(isBlockedByModal, Date.now())
  }, [isBlockedByModal])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return
    if (!enabled || !work?.id || !chapter?.id) {
      engineRef.current = null
      return
    }

    let isDisposed = false
    let settleTimer: ReturnType<typeof setTimeout> | null = null
    let intervalId: ReturnType<typeof setInterval> | null = null
    let articleObserver: IntersectionObserver | null = null
    let endObserver: IntersectionObserver | null = null
    let scrollRafId: number | null = null

    const instanceToken = `${work.id}:${chapter.id}`

    const engine = new ChapterReadingTrackerEngine({
      wordCount,
      isTabVisible: document.visibilityState !== 'hidden',
      isBlockedByModal: blockedRef.current,
      callbacks: {
        onStart: () => {
          if (isDisposed) return
          const meta = latestMetaRef.current
          if (!meta.work || !meta.chapter) return
          const params = buildChapterAnalyticsParams(meta.work, meta.chapter, {
            chapterNumber: meta.chapterNumber,
            isLoggedIn: meta.isLoggedIn,
            isFreeChapter: meta.isFreeChapter,
          })
          trackAnalyticsEvent('chapter_start', params, {
            dedupeKey: `chapter_start:${instanceToken}`,
            dedupeWindowMs: 2500,
          })
          meta.onContentVisibleStart?.()
        },
        onProgress: (milestone, readingTimeSeconds) => {
          if (isDisposed) return
          const meta = latestMetaRef.current
          if (!meta.work || !meta.chapter) return
          const base = buildChapterAnalyticsParams(meta.work, meta.chapter, {
            chapterNumber: meta.chapterNumber,
            isLoggedIn: meta.isLoggedIn,
            isFreeChapter: meta.isFreeChapter,
          })
          trackAnalyticsEvent(
            'chapter_progress',
            {
              ...base,
              reading_progress_percent: milestone,
              reading_time_seconds: readingTimeSeconds,
            },
            {
              dedupeKey: `chapter_progress:${instanceToken}:${milestone}`,
              dedupeWindowMs: 2500,
            }
          )
        },
        onComplete: (readingTimeSeconds) => {
          if (isDisposed) return
          const meta = latestMetaRef.current
          if (!meta.work || !meta.chapter) return
          const base = buildChapterAnalyticsParams(meta.work, meta.chapter, {
            chapterNumber: meta.chapterNumber,
            isLoggedIn: meta.isLoggedIn,
            isFreeChapter: meta.isFreeChapter,
          })
          trackAnalyticsEvent(
            'chapter_complete',
            {
              ...base,
              reading_progress_percent: 100,
              reading_time_seconds: readingTimeSeconds,
            },
            {
              dedupeKey: `chapter_complete:${instanceToken}`,
              dedupeWindowMs: 2500,
            }
          )
        },
      },
    })

    engineRef.current = engine

    const measureArticle = () => {
      if (isDisposed) return
      const articleEl = articleRef.current
      if (!articleEl) return
      const rect = articleEl.getBoundingClientRect()
      engine.updateViewportMetrics(
        { top: rect.top, height: rect.height, bottom: rect.bottom },
        window.innerHeight || document.documentElement.clientHeight || 800,
        Date.now()
      )
    }

    const handleScrollOrResize = () => {
      if (scrollRafId !== null) return
      scrollRafId = window.requestAnimationFrame(() => {
        scrollRafId = null
        measureArticle()
      })
    }

    const handleVisibilityChange = () => {
      engine.setTabVisible(document.visibilityState !== 'hidden', Date.now())
    }

    const handlePageHide = () => {
      engine.setTabVisible(false, Date.now())
    }

    // Small initial settle delay so synchronous modal triggers (e.g. Chapter 1 prompt or StrictMode)
    // settle before firing chapter_start.
    settleTimer = setTimeout(() => {
      if (isDisposed) return
      const articleEl = articleRef.current
      const endEl = endSentinelRef.current

      if (typeof IntersectionObserver !== 'undefined') {
        articleObserver = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              engine.setContentVisible(entry.isIntersecting, Date.now())
            }
            measureArticle()
          },
          { threshold: 0.01 }
        )
        if (articleEl) articleObserver.observe(articleEl)

        endObserver = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              if (entry.isIntersecting) {
                engine.setEndVisible(true, Date.now())
              }
            }
          },
          { threshold: 0.01 }
        )
        if (endEl) endObserver.observe(endEl)
      }

      measureArticle()

      intervalId = setInterval(() => {
        if (!isDisposed) {
          engine.tick(Date.now())
        }
      }, 1000)
    }, 150)

    window.addEventListener('scroll', handleScrollOrResize, { passive: true })
    window.addEventListener('resize', handleScrollOrResize, { passive: true })
    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('pagehide', handlePageHide)

    return () => {
      isDisposed = true
      if (settleTimer !== null) clearTimeout(settleTimer)
      if (intervalId !== null) clearInterval(intervalId)
      if (scrollRafId !== null) window.cancelAnimationFrame(scrollRafId)
      articleObserver?.disconnect()
      endObserver?.disconnect()
      window.removeEventListener('scroll', handleScrollOrResize)
      window.removeEventListener('resize', handleScrollOrResize)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pagehide', handlePageHide)
      engine.destroy()
      if (engineRef.current === engine) {
        engineRef.current = null
      }
    }
  }, [work?.id, chapter?.id, wordCount, enabled, articleRef, endSentinelRef])

  return {
    getSnapshot: (): ChapterReadingSnapshot | null => engineRef.current?.getSnapshot() ?? null,
  }
}
