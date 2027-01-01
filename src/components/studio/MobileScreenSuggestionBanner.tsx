import { useState, useEffect } from 'react'
import { Monitor, X } from 'lucide-react'

export interface MobileScreenSuggestionBannerProps {
  storageKey?: string
  className?: string
  title?: string
  message?: string
}

export function MobileScreenSuggestionBanner({
  storageKey = 'hatchpen_dismiss_desktop_suggestion',
  className = '',
  title = 'Best Experienced on Desktop',
  message = 'Manuscript drafting, cover binding, and literary typesetting are optimized for larger displays. For the best studio workflow, we recommend opening HatchPen on a desktop or laptop.',
}: MobileScreenSuggestionBannerProps) {
  const [dismissed, setDismissed] = useState(true)

  useEffect(() => {
    try {
      const isDismissed = sessionStorage.getItem(storageKey) === 'true'
      setDismissed(isDismissed)
    } catch {
      setDismissed(false)
    }
  }, [storageKey])

  const handleDismiss = () => {
    setDismissed(true)
    try {
      sessionStorage.setItem(storageKey, 'true')
    } catch {}
  }

  if (dismissed) return null

  return (
    <div
      className={`lg:hidden rounded-xl border border-amber-500/45 bg-amber-500/10 p-3.5 sm:p-4 shadow-2xs transition-all ${className}`}
      role="region"
      aria-label="Screen size recommendation"
    >
      <div className="flex items-start gap-3">
        <div className="p-2 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5">
          <Monitor className="h-4 w-4" />
        </div>
        <div className="flex-1 min-w-0 pr-1">
          <p className="font-serif font-semibold text-xs text-amber-900 dark:text-amber-200">
            {title}
          </p>
          <p className="font-serif text-[11px] sm:text-xs text-amber-800/90 dark:text-amber-300/90 leading-relaxed mt-0.5">
            {message}
          </p>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          className="p-1 rounded-md text-amber-700/70 hover:text-amber-900 hover:bg-amber-500/20 dark:text-amber-300/70 dark:hover:text-amber-100 transition-colors cursor-pointer shrink-0 -mr-1 -mt-1"
          aria-label="Dismiss recommendation"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}
