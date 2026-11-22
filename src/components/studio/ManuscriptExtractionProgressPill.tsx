import React from 'react'
import { useApp } from '../../context/AppContext'
import { Loader2, Maximize2 } from 'lucide-react'

/**
 * Floating Progress Pill displayed when manuscript extraction is active in the background
 * and the main import modal is minimized / closed.
 * Allows user to monitor progress and click to re-open modal.
 */
export function ManuscriptExtractionProgressPill() {
  const { isExtractingManuscript, extractionElapsedSeconds, isImportModalOpen, openImportModal } = useApp()

  // Only show when actively extracting in the background while modal is closed
  if (!isExtractingManuscript || isImportModalOpen) {
    return null
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-6 right-6 z-40 animate-in fade-in slide-in-from-bottom-3 duration-200"
    >
      <button
        type="button"
        onClick={openImportModal}
        className="flex items-center gap-2.5 px-3.5 py-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--ink-primary)] shadow-lg shadow-black/10 text-[var(--ink-primary)] text-xs font-medium cursor-pointer transition-all duration-150 group"
        title="Click to view manuscript extraction progress"
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--ink-primary)] shrink-0" />
        <span className="font-sans font-medium">Extracting manuscript...</span>
        <span className="px-1.5 py-0.5 rounded-md bg-[var(--bg-subtle)] text-[10px] font-mono text-[var(--ink-muted)]">
          {extractionElapsedSeconds}s
        </span>
        <Maximize2 className="h-3 w-3 text-[var(--ink-muted)] group-hover:text-[var(--ink-primary)] transition-colors shrink-0" />
      </button>
    </div>
  )
}
