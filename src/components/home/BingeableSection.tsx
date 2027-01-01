import { useRef, useMemo } from 'react'
import { Zap, ChevronLeft, ChevronRight } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import type { Work } from '../../data/mockData'
import { getWorkPublishedChapterCount, calculateBingeableReads } from '../../lib/recommendations/bingeable'
import { SectionCarouselSkeleton } from './HomeSkeletons'
import { HomeStoryCard } from './HomeStoryCard'
import { isReligiousWork } from '../../lib/discover/filters'

export interface BingeableSectionProps {
  works?: Work[]
  initialBingeableWorks?: Work[]
  id?: string
  className?: string
  title?: string
  subtitle?: string
  showControls?: boolean
  showSkeleton?: boolean
}

export function BingeableSection({
  works = [],
  initialBingeableWorks,
  id = 'bingeable-reads',
  className = '',
  title = 'Bingeable Reads for You',
  subtitle = 'Quick, complete stories and two-chapter arcs you can finish in one sitting.',
  showControls = true,
  showSkeleton = true,
}: BingeableSectionProps) {
  const { allWorks, isOwnWork, isWorksLoading } = useApp()
  const carouselRef = useRef<HTMLDivElement>(null)

  const candidatePool = useMemo(() => {
    const raw = works && works.length > 0 ? works : allWorks
    return raw.filter((w) => !isReligiousWork(w))
  }, [works, allWorks])

  const bingeableWorksList = useMemo(() => {
    if (initialBingeableWorks && Array.isArray(initialBingeableWorks) && initialBingeableWorks.length > 0) {
      return initialBingeableWorks
        .filter((w) => ((w as any).isPromoted || !isOwnWork(w.id)) && !isReligiousWork(w))
        .slice(0, 10)
    }
    const candidates = candidatePool.filter((w) => (w as any).isPromoted || !isOwnWork(w.id))
    return calculateBingeableReads({
      candidateWorks: candidates,
      readingHistory: [],
      userPreferences: null,
    }).slice(0, 10)
  }, [initialBingeableWorks, candidatePool, isOwnWork])

  const scrollCarousel = (direction: -1 | 1) => {
    if (!carouselRef.current) return
    const container = carouselRef.current
    const scrollAmount = Math.max(240, container.clientWidth * 0.6) * direction
    container.scrollBy({ left: scrollAmount, behavior: 'smooth' })
  }

  const isLoading = showSkeleton && isWorksLoading && bingeableWorksList.length === 0

  return (
    <section id={id} className={`w-full space-y-4 ${className}`}>
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
        <div className="space-y-1">
          <h3 className="font-serif text-2xl sm:text-3xl font-bold text-[var(--ink-primary)] tracking-tight">
            {title}
          </h3>
          {subtitle && (
            <p className="font-serif text-xs sm:text-sm text-[var(--ink-secondary)]">
              {subtitle}
            </p>
          )}
        </div>

        {showControls && bingeableWorksList.length > 0 && (
          <div className="hidden sm:flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => scrollCarousel(-1)}
              className="p-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
              title="Previous bingeable reads"
              aria-label="Previous bingeable reads"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollCarousel(1)}
              className="p-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
              title="Next bingeable reads"
              aria-label="Next bingeable reads"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {bingeableWorksList.length > 0 ? (
        <div
          ref={carouselRef}
          className="flex items-stretch gap-3 sm:gap-3.5 overflow-x-auto scroll-smooth py-1 px-0.5 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
          style={{ scrollSnapType: 'x mandatory' }}
        >
          {bingeableWorksList.map((work, idx) => {
            const chCount = getWorkPublishedChapterCount(work)
            return (
              <HomeStoryCard
                key={work.id}
                work={work}
                priority={idx < 5}
                topLeftBadge={
                  <span className="text-amber-400 flex items-center gap-1">
                    <Zap className="h-2.5 w-2.5 fill-current" />
                    <span>{chCount === 1 ? '1 Chapter' : '2 Chapters'}</span>
                  </span>
                }
                footerRight={
                  <span className="text-[9px] text-amber-600 dark:text-amber-400 font-semibold uppercase shrink-0 ml-1">
                    {work.status === 'Completed' ? 'Complete' : 'Quick Arc'}
                  </span>
                }
              />
            )
          })}
        </div>
      ) : isLoading ? (
        <SectionCarouselSkeleton count={5} />
      ) : null}
    </section>
  )
}
