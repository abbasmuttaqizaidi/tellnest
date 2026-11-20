import React from 'react'
import { useApp } from '../../context/AppContext'
import { useScrollLock } from '../../lib/scrollLock'

/**
 * Alert modal displayed upon completion of background manuscript extraction.
 * Complies with strict live instructions:
 * - Minimal text ("Manuscript Extracted", "Your manuscript data has been extracted.")
 * - Absolutely NO icons
 * - Non-dismissible by backdrop click or Escape key (only dismissed by clicking "View Story")
 */
export function ManuscriptExtractedAlertModal() {
  const { showExtractionCompletionModal, dismissCompletionAndOpenReview } = useApp()

  useScrollLock(showExtractionCompletionModal)

  if (!showExtractionCompletionModal) return null

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="manuscript-extracted-title"
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] shadow-2xl p-6 text-center space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-1.5">
          <h2
            id="manuscript-extracted-title"
            className="text-base font-serif font-bold text-[var(--ink-primary)]"
          >
            Manuscript Extracted
          </h2>
          <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
            Your manuscript data has been extracted.
          </p>
        </div>

        <div className="pt-2">
          <button
            type="button"
            onClick={dismissCompletionAndOpenReview}
            className="w-full py-2.5 px-4 rounded-xl bg-black hover:bg-stone-800 text-white dark:bg-white dark:text-black text-xs font-semibold transition-colors cursor-pointer"
          >
            View Story
          </button>
        </div>
      </div>
    </div>
  )
}
