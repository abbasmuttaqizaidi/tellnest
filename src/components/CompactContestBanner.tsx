import { useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Check, Copy, Heart, Trophy } from 'lucide-react'

interface CompactContestBannerProps {
  storyTitle: string
  workSlugOrId: string
  manageWorkId?: string
  likeCount?: number | null
  className?: string
}

/**
 * Compact, author-only banner shown when an author's story is already entered in a contest.
 * Minimal UI: Linked book title (/write/manage/$workId), copy/share subheading, likes pill, and Copy button.
 */
export function CompactContestBanner({
  storyTitle,
  workSlugOrId,
  manageWorkId,
  likeCount,
  className = '',
}: CompactContestBannerProps) {
  const [copied, setCopied] = useState(false)
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const displayTitle = storyTitle?.trim() || 'Your story'
  const safeSlugOrId = workSlugOrId?.trim() || ''
  const safeManageId = manageWorkId?.trim() || safeSlugOrId
  const parsedLikes =
    likeCount !== null && likeCount !== undefined && Number.isFinite(Number(likeCount))
      ? Math.max(0, Math.floor(Number(likeCount)))
      : null

  useEffect(() => {
    return () => {
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current)
    }
  }, [])

  const copyViaFallback = (text: string): boolean => {
    if (typeof document === 'undefined') return false
    try {
      const textarea = document.createElement('textarea')
      textarea.value = text
      textarea.setAttribute('readonly', '')
      textarea.style.position = 'fixed'
      textarea.style.top = '-9999px'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.focus()
      textarea.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(textarea)
      return ok
    } catch {
      return false
    }
  }

  const handleCopy = async () => {
    if (!safeSlugOrId) return
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://hatchpen.com'
    const storyUrl = `${origin}/works/${encodeURIComponent(safeSlugOrId)}`

    let didCopy = false
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(storyUrl)
        didCopy = true
      } catch {
        didCopy = copyViaFallback(storyUrl)
      }
    } else {
      didCopy = copyViaFallback(storyUrl)
    }

    if (!didCopy) return
    setCopied(true)
    if (resetTimerRef.current) clearTimeout(resetTimerRef.current)
    resetTimerRef.current = setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div
      className={`rounded-xl border border-amber-500/35 bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-[var(--bg-surface)] px-3 py-2.5 sm:px-4 sm:py-3 flex items-center gap-3 shadow-2xs ${className}`.trim()}
    >
      <div className="hidden sm:flex h-8 w-8 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/25 items-center justify-center shrink-0">
        <Trophy className="w-4 h-4" />
      </div>

      <div className="flex-1 min-w-0 space-y-1">
        <p className="w-full font-serif text-xs sm:text-sm font-bold text-[var(--ink-primary)] leading-snug">
          {safeManageId ? (
            <Link
              to="/write/manage/$workId"
              params={{ workId: safeManageId }}
              className="underline decoration-amber-500/60 underline-offset-2 hover:text-amber-600 dark:hover:text-amber-400 transition-colors"
            >
              &ldquo;{displayTitle}&rdquo;
            </Link>
          ) : (
            <>&ldquo;{displayTitle}&rdquo;</>
          )}{' '}
          is participating in the contest
        </p>

        <div className="flex items-center justify-between gap-2 sm:gap-3">
          <p className="text-[11px] sm:text-xs text-[var(--ink-muted)] leading-snug min-w-0">
            Copy and share link to generate as many likes as possible on this story.
          </p>

          <div className="flex items-center gap-1.5 shrink-0">
            {parsedLikes !== null && (
              <div
                title={`${parsedLikes.toLocaleString()} current likes`}
                aria-label={`${parsedLikes.toLocaleString()} current likes`}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/25 bg-rose-500/10 px-2 h-7 sm:h-auto sm:px-2.5 sm:py-1 text-[11px] sm:text-xs font-mono font-bold text-rose-600 dark:text-rose-400"
              >
                <Heart className="w-3 h-3 fill-rose-500 text-rose-500 shrink-0" />
                <span>{parsedLikes.toLocaleString()}</span>
                <span className="hidden sm:inline font-medium">
                  {parsedLikes === 1 ? 'like' : 'likes'}
                </span>
              </div>
            )}

            {safeSlugOrId && (
              <button
                type="button"
                onClick={() => void handleCopy()}
                title={copied ? 'Link copied!' : `Copy link for ${displayTitle}`}
                aria-label={`Copy story link for ${displayTitle}`}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] h-7 w-7 sm:h-auto sm:w-auto sm:px-2.5 sm:py-1 text-[11px] sm:text-xs font-mono font-semibold text-[var(--ink-primary)] shrink-0 cursor-pointer transition-colors shadow-2xs"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span className="hidden sm:inline">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">Copy</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
