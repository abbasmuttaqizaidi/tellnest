import React from 'react'
import { Link } from '@tanstack/react-router'
import { Bookmark } from 'lucide-react'
import { useUser } from '@clerk/react'
import type { Work } from '../../data/mockData'
import { getWorkSlug } from '../../data/mockData'
import { useApp } from '../../context/AppContext'
import { OptimizedImage } from '../OptimizedImage'

export interface HomeStoryCardProps {
  work: Work
  topLeftBadge?: React.ReactNode
  topLeftBadgeTitle?: string
  footerRight?: React.ReactNode
  bookmarkActiveClassName?: string
  priority?: boolean
  className?: string
  style?: React.CSSProperties
}

/**
 * Unified Home Section Story Card matching the "Trending Serials Today" layout and size.
 * Keeps fixed Trending card widths (145/160/170px) and strict 2:3 cover aspect ratio
 * so covers never distort or crop when a section has fewer cards.
 */
export function HomeStoryCard({
  work,
  topLeftBadge,
  topLeftBadgeTitle,
  footerRight,
  bookmarkActiveClassName = 'fill-current text-amber-400',
  priority = false,
  className = '',
  style,
}: HomeStoryCardProps) {
  const { isWorkSaved, toggleSaveWork, openAuthModal } = useApp()
  const { isSignedIn } = useUser()
  const saved = isWorkSaved(work.id)
  const wSlug = getWorkSlug(work)
  const genre = work.genre || (work.genres && work.genres[0]?.name) || 'Fiction'
  const status = work.status || (work as any).publicationStatus || 'Ongoing'

  const handleBookmarkClick = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!isSignedIn) {
      openAuthModal(undefined, {
        canClose: true,
        title: 'Save to Library',
        reason: 'Sign in to save stories and keep track of your reading list.',
      })
      return
    }
    toggleSaveWork(work.id)
  }

  return (
    <div
      style={{ scrollSnapAlign: 'start', ...style }}
      className={`shrink-0 w-[145px] sm:w-[160px] md:w-[170px] flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] hover:border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-xs hover:shadow-md transition-all duration-300 overflow-hidden group active:scale-[0.98] ${className}`}
    >
      {/* Cover with Trending-identical 2:3 aspect ratio & corner overlays */}
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-[var(--bg-subtle)]">
        <Link
          to="/works/$workId"
          params={{ workId: wSlug }}
          preload="intent"
          className="block w-full h-full no-underline"
        >
          <OptimizedImage
            src={work.cover}
            alt={`${work.title} by ${work.author?.name || 'Author'} — ${genre} story cover on HatchPen`}
            width={170}
            height={255}
            priority={priority}
            containerClassName="w-full h-full"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        </Link>

        {/* Top-Left Badge */}
        {topLeftBadge && (
          <span
            title={topLeftBadgeTitle}
            className="absolute top-2 left-2 z-10 rounded bg-black/85 backdrop-blur-xs px-1.5 py-0.5 text-[9px] font-sans font-bold text-white border border-white/20 shadow-xs flex items-center gap-1 pointer-events-none"
          >
            {topLeftBadge}
          </span>
        )}

        {/* Top-Right Bookmark Toggle */}
        <button
          type="button"
          onClick={handleBookmarkClick}
          className="absolute top-2 right-2 z-10 p-1.5 rounded-full bg-black/60 hover:bg-black/85 text-white/90 hover:text-white backdrop-blur-xs transition cursor-pointer"
          title={saved ? 'Remove from Saved' : 'Save to Shelf'}
          aria-label={saved ? 'Remove from Saved' : 'Save to Shelf'}
        >
          <Bookmark className={`h-3.5 w-3.5 ${saved ? bookmarkActiveClassName : ''}`} />
        </button>
      </div>

      {/* Info */}
      <div className="p-3 flex flex-col flex-1 justify-between gap-2">
        <div className="space-y-1">
          <Link
            to="/works/$workId"
            params={{ workId: wSlug }}
            preload="intent"
            className="font-serif text-xs sm:text-sm font-bold text-[var(--ink-primary)] line-clamp-1 group-hover:underline no-underline block"
          >
            {work.title}
          </Link>
          <p className="font-sans text-[10px] sm:text-[11px] text-[var(--ink-muted)] truncate">
            {work.author?.name || 'Unknown Author'}
          </p>
        </div>

        <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[10px] font-sans text-[var(--ink-muted)]">
          <span className="truncate">{genre}</span>
          {footerRight !== undefined ? (
            footerRight
          ) : (
            <span className="text-[9px] text-amber-600 dark:text-amber-400 font-semibold uppercase shrink-0 ml-1">
              {status}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

export default HomeStoryCard
