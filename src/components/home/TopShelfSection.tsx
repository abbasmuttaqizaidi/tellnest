import { useRef, useMemo } from 'react'
import { Heart, ChevronLeft, ChevronRight } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import type { Work } from '../../data/mockData'
import { getTopShelfWorks } from '../../lib/recommendations/topShelf'
import { formatViewCount, formatHeartCount } from '../../lib/utils'
import { TopShelfSectionSkeleton } from './HomeSkeletons'
import { HomeStoryCard } from './HomeStoryCard'
import { isReligiousWork } from '../../lib/discover/filters'

export interface TopShelfSectionProps {
  works?: Work[]
  initialTopShelfWorks?: Work[]
  currentUserId?: string | null
  currentUserProfileId?: string | null
  limit?: number
  className?: string
  id?: string
  showControls?: boolean
  showSkeleton?: boolean
}

export function TopShelfSection({
  works: propWorks,
  initialTopShelfWorks,
  currentUserId = null,
  currentUserProfileId = null,
  limit = 10,
  className = '',
  id = 'top-shelf',
  showControls = true,
  showSkeleton = true,
}: TopShelfSectionProps) {
  const { allWorks, isOwnWork, isWorksLoading } = useApp()
  const carouselRef = useRef<HTMLDivElement>(null)

  const candidatePool = useMemo(() => {
    const raw = propWorks && propWorks.length > 0 ? propWorks : allWorks
    return raw.filter((w) => !isReligiousWork(w))
  }, [propWorks, allWorks])

  const topShelfWorks = useMemo(() => {
    // Optimization: If precomputed / server-provided Top Shelf works exist, consume directly
    if (initialTopShelfWorks && initialTopShelfWorks.length > 0) {
      return initialTopShelfWorks.filter((w) => !isOwnWork(w.id) && !isReligiousWork(w)).slice(0, limit)
    }

    const candidateWorks = candidatePool.filter((w) => !isOwnWork(w.id))
    return getTopShelfWorks(candidateWorks, {
      currentUserId,
      currentUserProfileId,
      limit,
    })
  }, [initialTopShelfWorks, candidatePool, isOwnWork, currentUserId, currentUserProfileId, limit])

  const scrollCarousel = (direction: -1 | 1) => {
    if (!carouselRef.current) return
    const container = carouselRef.current
    const scrollAmount = Math.max(280, container.clientWidth * 0.6) * direction
    container.scrollBy({ left: scrollAmount, behavior: 'smooth' })
  }

  if (topShelfWorks.length === 0) {
    if (isWorksLoading && showSkeleton) {
      return (
        <section
          id={id}
          className={`w-full space-y-4 ${className}`}
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
            <div className="space-y-1">
              <h3 className="font-serif text-2xl sm:text-3xl font-bold text-[var(--ink-primary)] tracking-tight">
                Top Shelf
              </h3>
              <p className="font-serif text-xs sm:text-sm text-[var(--ink-secondary)]">
                The community's most-saved manuscripts. Stories readers couldn't let go of.
              </p>
            </div>
          </div>
          <TopShelfSectionSkeleton />
        </section>
      )
    }
    return null
  }

  return (
    <section
      id={id}
      className={`w-full space-y-4 ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
        <div className="space-y-1">
          <h3 className="font-serif text-2xl sm:text-3xl font-bold text-[var(--ink-primary)] tracking-tight">
            Top Shelf
          </h3>
          <p className="font-serif text-xs sm:text-sm text-[var(--ink-secondary)]">
            The most saved and cherished manuscripts across the HatchPen reading community.
          </p>
        </div>

        {showControls && (
          <div className="hidden sm:flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => scrollCarousel(-1)}
              className="p-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
              title="Previous manuscripts"
              aria-label="Previous manuscripts"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollCarousel(1)}
              className="p-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
              title="Next manuscripts"
              aria-label="Next manuscripts"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      <div
        ref={carouselRef}
        className="flex items-stretch gap-3 sm:gap-3.5 overflow-x-auto scroll-smooth py-1 px-0.5 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
        style={{ scrollSnapType: 'x mandatory' }}
      >
        {topShelfWorks.map((work, idx) => {
          const savesCount = Number(work.totalSaves || (work as any).save_count || 0)
          const rawLikes = Number(work.likeCount ?? (work as any).like_count ?? (work as any).likesCount ?? work.ratingCount ?? 0)

          return (
            <HomeStoryCard
              key={work.id}
              work={work}
              priority={idx < 5}
              bookmarkActiveClassName="fill-current text-purple-400"
              topLeftBadgeTitle={`${formatViewCount(savesCount, false)} Saves`}
              topLeftBadge={
                <>
                  <span className="text-purple-400 font-extrabold">#{idx + 1}</span>
                  <span>{formatViewCount(savesCount, true)} Saves</span>
                </>
              }
              footerRight={
                <span
                  title={`${formatHeartCount(rawLikes, false)} Likes`}
                  className="text-[9px] text-[var(--ink-primary)] font-semibold flex items-center gap-1 shrink-0 ml-1"
                >
                  <Heart className="h-2.5 w-2.5 fill-current" />
                  <span>{formatHeartCount(rawLikes, true)}</span>
                </span>
              }
            />
          )
        })}
      </div>
    </section>
  )
}

export default TopShelfSection
