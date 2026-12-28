import { useState, useMemo, useRef } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import type { Work } from '../../data/mockData'
import { formatViewCount } from '../../lib/utils'
import { SectionCarouselSkeleton } from './HomeSkeletons'
import { HomeStoryCard } from './HomeStoryCard'
import { isReligiousWork } from '../../lib/discover/filters'

export interface TrendingSectionProps {
  works?: Work[]
  initialTrendingWorks?: Work[]
  id?: string
  className?: string
  title?: string
  subtitle?: string
  showControls?: boolean
  showSkeleton?: boolean
}

const GENRE_TABS = [
  { id: 'all', label: 'All Genres' },
  { id: 'romance', label: 'Romance' },
  { id: 'speculative', label: 'Speculative' },
  { id: 'historical', label: 'Historical' },
]

export function TrendingSection({
  works = [],
  initialTrendingWorks,
  id = 'trending-serials',
  className = '',
  title = 'Trending Serials Today',
  subtitle = 'Community ranked serials updated with weekly canonical rankings.',
  showControls = true,
  showSkeleton = true,
}: TrendingSectionProps) {
  const { allWorks, isOwnWork, isWorksLoading } = useApp()
  const [activeGenre, setActiveGenre] = useState<string>('all')
  const carouselRef = useRef<HTMLDivElement>(null)

  const candidatePool = useMemo(() => {
    const raw = works && works.length > 0 ? works : allWorks
    return raw.filter((w) => !isReligiousWork(w))
  }, [works, allWorks])

  const trendingSerials = useMemo(() => {
    let list = candidatePool.filter((w) => Boolean(w.trending) && !isOwnWork(w.id))
    list.sort((a, b) => ((a as any).trendingRank ?? 999) - ((b as any).trendingRank ?? 999))
    if (activeGenre !== 'all') {
      list = list.filter((w) => {
        const primary = (w.genre || '').toLowerCase()
        const secondary = Array.isArray(w.genres) ? w.genres.map((g) => (g.name || g.slug || '').toLowerCase()) : []
        const target = activeGenre.toLowerCase()
        return primary.includes(target) || secondary.some((g) => g.includes(target))
      })
    }
    return list.slice(0, 10)
  }, [candidatePool, isOwnWork, activeGenre])

  const trendingWorksList = useMemo(() => {
    if (activeGenre === 'all' && initialTrendingWorks && Array.isArray(initialTrendingWorks) && initialTrendingWorks.length > 0) {
      return initialTrendingWorks.filter((w) => !isOwnWork(w.id) && !isReligiousWork(w)).slice(0, 10)
    }
    return trendingSerials.slice(0, 10)
  }, [initialTrendingWorks, trendingSerials, activeGenre, isOwnWork])

  const scrollCarousel = (direction: -1 | 1) => {
    if (!carouselRef.current) return
    const container = carouselRef.current
    const scrollAmount = Math.max(240, container.clientWidth * 0.6) * direction
    container.scrollBy({ left: scrollAmount, behavior: 'smooth' })
  }

  const isLoading = showSkeleton && isWorksLoading && trendingWorksList.length === 0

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

        <div className="flex items-center gap-2 shrink-0">
          {/* Genre Filters (Horizontal scrollable pills) */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none font-mono text-xs py-0.5">
            {GENRE_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveGenre(tab.id)}
                className={`px-2.5 py-1 rounded-full transition-all cursor-pointer whitespace-nowrap text-xs font-mono ${
                  activeGenre === tab.id
                    ? 'bg-[var(--ink-primary)] text-[var(--bg-canvas)] font-semibold shadow-xs'
                    : 'bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] border border-[var(--border-subtle)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Desktop Left/Right Carousel Controls */}
          {showControls && trendingWorksList.length > 0 && (
            <div className="hidden sm:flex items-center gap-1 shrink-0 ml-1">
              <button
                type="button"
                onClick={() => scrollCarousel(-1)}
                className="p-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
                title="Previous trending stories"
                aria-label="Previous trending stories"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollCarousel(1)}
                className="p-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
                title="Next trending stories"
                aria-label="Next trending stories"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {trendingWorksList.length > 0 ? (
        <div
          ref={carouselRef}
          className="flex items-stretch gap-3 sm:gap-3.5 overflow-x-auto scroll-smooth py-1 px-0.5 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
          style={{ scrollSnapType: 'x mandatory' }}
        >
          {trendingWorksList.map((work, idx) => {
            const rank = (work as any).trendingRank ?? (idx + 1)
            return (
              <HomeStoryCard
                key={work.id}
                work={work}
                priority={idx < 5}
                topLeftBadgeTitle={`${formatViewCount(work.totalReads, false)} Reads`}
                topLeftBadge={
                  <>
                    <span className="text-amber-400 font-extrabold">#{rank}</span>
                    <span>{formatViewCount(work.totalReads, true)} Reads</span>
                  </>
                }
              />
            )
          })}
        </div>
      ) : isLoading ? (
        <SectionCarouselSkeleton count={5} />
      ) : (
        <div className="py-8 px-4 text-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <p className="font-serif text-sm text-[var(--ink-secondary)]">
            No stories trending in this genre right now.
          </p>
        </div>
      )}
    </section>
  )
}
