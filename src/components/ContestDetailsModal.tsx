import { useState, useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'motion/react'
import { Trophy, X, Users, Heart, ArrowRight, Loader2, Calendar } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { getActiveContestServerFn, type ContestPublicPageData } from '../server/contests'
import { useScrollLock } from '../lib/scrollLock'

export interface ContestDetailsModalProps {
  isOpen: boolean
  onClose: () => void
  initialData?: ContestPublicPageData | null
}

function ContestHowToWinBanner({ formattedMonth, prizeAmount }: { formattedMonth: string; prizeAmount: string }) {
  return (
    <div className="hidden sm:block rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-[11px] text-[var(--ink-secondary)] space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-primary)]">
          How to Win • {prizeAmount}
        </span>
        <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-semibold shrink-0">
          100% Free
        </span>
      </div>
      <p className="leading-snug font-sans">
        Publish in {formattedMonth} • Collect verified reader likes • Top story wins {prizeAmount} via direct UPI.
      </p>
    </div>
  )
}

export function ContestDetailsModal({ isOpen, onClose, initialData }: ContestDetailsModalProps) {
  const [data, setData] = useState<ContestPublicPageData | null>(initialData || null)
  const [isLoading, setIsLoading] = useState(false)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  // Lock background scroll with scrollbar compensation to eliminate layout shift
  useScrollLock(isOpen)

  useEffect(() => {
    if (initialData) {
      setData(initialData)
    }
  }, [initialData])

  // Fetch fresh active contest details whenever the modal opens
  useEffect(() => {
    if (!isOpen) return

    let isMounted = true
    if (!data) {
      setIsLoading(true)
    }
    getActiveContestServerFn({ data: 'monthly-indie-contest' })
      .then((res) => {
        if (isMounted && res) {
          setData(res)
        }
      })
      .catch((err) => {
        console.warn('[ContestDetailsModal] Error fetching contest:', err)
      })
      .finally(() => {
        if (isMounted) setIsLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [isOpen])

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown)
      return () => window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, onClose])

  const contest = data?.contest
  const winnerWork = data?.winnerWork
  const totalContestants = data?.totalContestants ?? (
    (data?.leaderboard?.length || 0) + (contest?.participant_boost_count || 0)
  )

  const contestDate = useMemo(() => {
    return contest?.start_date ? new Date(contest.start_date) : new Date()
  }, [contest?.start_date])

  const formattedMonth = useMemo(() => {
    return contestDate.toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    })
  }, [contestDate])

  const prizeAmount = contest?.prize_inr ? `₹${contest.prize_inr.toLocaleString()}` : '₹2,000'
  const targetGenre = contest?.genre && contest.genre.trim() ? contest.genre : 'All Genres'
  const contestTheme = contest?.theme && contest.theme.trim() ? contest.theme : 'Open Theme'
  const contestCategory =
    contest?.category_restriction && contest.category_restriction.toLowerCase() !== 'all'
      ? contest.category_restriction
      : 'All Categories'

  if (!mounted || typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4">
          {/* Full-screen Backdrop Overlay */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-xs touch-none"
          />

          {/* Modal Window: Unified Single-Screen Responsive Layout */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="relative w-full max-w-md sm:max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-4 sm:p-6 shadow-2xl text-[var(--ink-primary)] z-10 my-auto transform-gpu will-change-[transform,opacity]"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--ink-primary)] font-semibold">
                    <Calendar className="w-2.5 h-2.5 text-[var(--ink-muted)]" />
                    <span>{formattedMonth}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-semibold uppercase">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    <span>Free Entry</span>
                  </span>
                </div>
                <h3 className="font-serif text-lg sm:text-xl font-bold text-[var(--ink-primary)] tracking-tight leading-snug">
                  {contest?.title || `The HatchPen Indie Writer Contest — ${prizeAmount} Cash Prize`}
                </h3>
              </div>
              <button
                onClick={onClose}
                className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer shrink-0"
                aria-label="Close modal"
              >
                <X className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </div>

            {isLoading && !data ? (
              <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-[var(--ink-muted)] font-mono">
                <Loader2 className="w-5 h-5 animate-spin text-[var(--ink-primary)]" />
                <span>Loading live contest details...</span>
              </div>
            ) : (
              <div className="pt-3.5 space-y-2.5 sm:space-y-3">
                {/* 1. Target Genre Spotlight */}
                <div className="p-3 rounded-xl border-2 border-[var(--ink-primary)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2.5 shadow-2xs">
                  <div className="min-w-0">
                    <span className="text-[9.5px] uppercase font-mono font-bold tracking-widest text-[var(--ink-muted)] block">
                      Target Genre (Key Highlight)
                    </span>
                    <p className="font-serif text-base sm:text-lg font-bold text-[var(--ink-primary)] truncate mt-0.5">
                      {targetGenre}
                    </p>
                  </div>
                  <span className="shrink-0 px-2.5 py-0.5 rounded-full bg-[var(--ink-primary)] text-[var(--accent-contrast)] text-[9.5px] font-mono font-bold uppercase tracking-wider">
                    Primary Focus
                  </span>
                </div>

                {/* 2. 3-Column Metrics Strip */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60">
                    <span className="text-[9px] uppercase font-mono text-[var(--ink-muted)] block truncate">
                      Cash Prize
                    </span>
                    <span className="text-sm sm:text-base font-bold font-mono text-[var(--ink-primary)] block mt-0.5">
                      {prizeAmount}
                    </span>
                    <span className="text-[9.5px] text-[var(--ink-muted)] block truncate">
                      Via UPI
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60">
                    <span className="text-[9px] uppercase font-mono text-[var(--ink-muted)] block truncate">
                      Writers
                    </span>
                    <span className="text-sm sm:text-base font-bold font-mono text-[var(--ink-primary)] flex items-center justify-center gap-1 mt-0.5">
                      <Users className="w-3 h-3 text-[var(--ink-muted)] shrink-0" />
                      <span>{totalContestants.toLocaleString()}</span>
                    </span>
                    <span className="text-[9.5px] text-[var(--ink-muted)] block truncate">
                      Competing
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60">
                    <span className="text-[9px] uppercase font-mono text-[var(--ink-muted)] block truncate">
                      Winning Rule
                    </span>
                    <span className="text-sm sm:text-base font-bold font-mono text-[var(--ink-primary)] flex items-center justify-center gap-1 mt-0.5">
                      <Heart className="w-3 h-3 fill-rose-500 text-rose-500 shrink-0" />
                      <span>Likes</span>
                    </span>
                    <span className="text-[9.5px] text-[var(--ink-muted)] block truncate">
                      Max Hearts
                    </span>
                  </div>
                </div>

                {/* 3. Theme & Category Specs */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="p-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                    <span className="text-[9px] uppercase font-mono text-[var(--ink-muted)] block">
                      Theme (Optional)
                    </span>
                    <span className="font-medium text-[var(--ink-primary)] text-xs sm:text-[13px] block mt-0.5 truncate" title={contestTheme}>
                      {contestTheme}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                    <span className="text-[9px] uppercase font-mono text-[var(--ink-muted)] block">
                      Category
                    </span>
                    <span className="font-medium text-[var(--ink-primary)] text-xs sm:text-[13px] block mt-0.5 truncate" title={contestCategory}>
                      {contestCategory}
                    </span>
                  </div>
                </div>

                {/* 4. Desktop How to Win Card */}
                <ContestHowToWinBanner formattedMonth={formattedMonth} prizeAmount={prizeAmount} />

                {/* 5. Previous Month Winner Mini-Strip (when visible) */}
                {winnerWork && (
                  <Link
                    to="/works/$workId"
                    params={{ workId: winnerWork.slug || winnerWork.id }}
                    onClick={onClose}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/15 transition-colors no-underline"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Trophy className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span className="text-[11px] font-sans text-[var(--ink-primary)] truncate">
                        <span className="font-mono font-bold text-amber-700 dark:text-amber-300">
                          {winnerWork.contestMonthLabel ? `${winnerWork.contestMonthLabel} Winner:` : 'Prev. Winner:'}
                        </span>{' '}
                        <span className="font-serif font-semibold">{winnerWork.title}</span>
                      </span>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
                  </Link>
                )}

                {/* 6. Primary CTA */}
                <div className="pt-0.5">
                  <Link
                    to="/writing-contests"
                    onClick={onClose}
                    className="w-full py-2.5 sm:py-3 px-4 rounded-xl bg-[#18181B] text-white hover:bg-black dark:bg-white dark:text-[#18181B] dark:hover:bg-neutral-100 font-semibold text-xs sm:text-sm transition-all shadow-xs inline-flex items-center justify-center gap-2 no-underline cursor-pointer"
                  >
                    <Trophy className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    <span>Open Writing Contest Page</span>
                    <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  </Link>
                </div>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  )
}
