import React, { useState, useRef, useEffect, useCallback } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useUser } from '@clerk/react'
import { useApp } from '../../context/AppContext'
import { useScrollLock } from '../../lib/scrollLock'
import {
  X,
  FileUp,
  Key,
  ExternalLink,
  Sparkles,
  Loader2,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  BookOpen,
  ChevronDown,
  ChevronUp,
  FileText,
  ShieldCheck,
  Clock,
  RotateCcw,
} from 'lucide-react'
import {
  importParsedStoryServerFn,
  getUserGeminiApiKeyStatusServerFn,
  type ParseStoryPdfResult,
  type ExtractedChapter,
} from '../../server/storyPdfImport'

export interface PdfStoryImportModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess?: (workId: string, slug: string) => void
}

const CACHE_STORAGE_KEY = 'hatchpen_cached_pdf_imports'

export interface CachedPdfStory {
  fileName: string
  fileSize: number
  extractedAt: number
  parseResult: ParseStoryPdfResult
}

function getCachedPdfStory(fileName: string, fileSize: number): CachedPdfStory | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = sessionStorage.getItem(CACHE_STORAGE_KEY)
    if (!raw) return null
    const store: Record<string, CachedPdfStory> = JSON.parse(raw)
    const key = `${fileName.toLowerCase().trim()}_${fileSize}`
    return store[key] || null
  } catch {
    return null
  }
}

function saveCachedPdfStory(fileName: string, fileSize: number, parseResult: ParseStoryPdfResult) {
  if (typeof window === 'undefined') return
  try {
    const raw = sessionStorage.getItem(CACHE_STORAGE_KEY)
    const store: Record<string, CachedPdfStory> = raw ? JSON.parse(raw) : {}
    const key = `${fileName.toLowerCase().trim()}_${fileSize}`
    store[key] = {
      fileName,
      fileSize,
      extractedAt: Date.now(),
      parseResult,
    }
    sessionStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(store))
  } catch {}
}

export function PdfStoryImportModal({
  isOpen,
  onClose,
  onSuccess,
}: PdfStoryImportModalProps) {
  const { user } = useUser()
  const navigate = useNavigate()
  const {
    showToast,
    categories,
    genres,
    reloadWriterWorksFromDb,
    isExtractingManuscript,
    extractionElapsedSeconds,
    extractionError,
    extractedManuscriptResult,
    startBackgroundExtraction,
    cancelExtractedManuscript,
    clearExtractedManuscript,
  } = useApp()

  // Lock background scrolling while modal is open, modal itself remains scrollable
  useScrollLock(isOpen)

  // Database-backed Gemini Key Status
  const [isKeyConfigured, setIsKeyConfigured] = useState<boolean>(false)
  const [maskedKey, setMaskedKey] = useState<string | null>(null)
  const [isCheckingKey, setIsCheckingKey] = useState(false)

  // File & Local UI State
  const [file, setFile] = useState<File | null>(null)
  const [isDragOver, setIsDragOver] = useState(false)
  const [extractionStepText, setExtractionStepText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [cachedDuplicate, setCachedDuplicate] = useState<CachedPdfStory | null>(null)

  // Extracted Story Review State
  const [extractedStory, setExtractedStory] = useState<ParseStoryPdfResult | null>(null)
  const [title, setTitle] = useState('')
  const [synopsis, setSynopsis] = useState('')
  const [category, setCategory] = useState('Novels')
  const [genre, setGenre] = useState('Literary Fiction')
  const [chapters, setChapters] = useState<ExtractedChapter[]>([])
  const [expandedChapterIndex, setExpandedChapterIndex] = useState<number | null>(0)

  // Final Import State
  const [isImporting, setIsImporting] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)

  // Check key configuration in DB on modal open
  useEffect(() => {
    if (isOpen && user?.id) {
      setIsCheckingKey(true)
      getUserGeminiApiKeyStatusServerFn({ data: { clerkUserId: user.id } })
        .then((res) => {
          setIsKeyConfigured(res.isConfigured)
          setMaskedKey(res.maskedKey)
        })
        .catch(() => {
          setIsKeyConfigured(false)
          setMaskedKey(null)
        })
        .finally(() => setIsCheckingKey(false))
    }
  }, [isOpen, user?.id])

  // Sync background extraction errors
  useEffect(() => {
    if (extractionError) {
      setError(extractionError)
    }
  }, [extractionError])

  // Check and apply cached duplicate if available
  const inspectFileForCache = (selectedFile: File) => {
    const cached = getCachedPdfStory(selectedFile.name, selectedFile.size)
    setCachedDuplicate(cached)
  }

  // File drop & select handlers
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0]
    if (selected) {
      if (!selected.name.toLowerCase().endsWith('.pdf')) {
        setError('Please select a valid PDF file (.pdf).')
        return
      }
      if (selected.size > 25 * 1024 * 1024) {
        setError('PDF file size exceeds 25MB limit.')
        return
      }
      setFile(selected)
      setError(null)
      inspectFileForCache(selected)
    }
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragOver(true)
  }

  const handleDragLeave = () => {
    setIsDragOver(false)
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragOver(false)
    const dropped = e.dataTransfer.files?.[0]
    if (dropped) {
      if (!dropped.name.toLowerCase().endsWith('.pdf')) {
        setError('Please drop a valid PDF file (.pdf).')
        return
      }
      if (dropped.size > 25 * 1024 * 1024) {
        setError('PDF file size exceeds 25MB limit.')
        return
      }
      setFile(dropped)
      setError(null)
      inspectFileForCache(dropped)
    }
  }

  // Apply parsed story result into review state while sanitizing genre & category
  const applyStoryResult = useCallback(
    (parseResult: ParseStoryPdfResult) => {
      const matchedGenre = genres.find(
        (g) => g.name.toLowerCase() === (parseResult.suggestedGenre || '').toLowerCase()
      )
      const initialGenre = matchedGenre?.name || (genres.length > 0 ? genres[0].name : 'Literary Fiction')

      const matchedCategory = categories.find(
        (c) => c.name.toLowerCase() === (parseResult.suggestedCategory || '').toLowerCase()
      )
      const initialCategory = matchedCategory?.name || (categories.length > 0 ? categories[0].name : 'Novels')

      setExtractedStory(parseResult)
      setTitle(parseResult.title || 'Untitled Manuscript')
      setSynopsis(parseResult.synopsis || '')
      setCategory(initialCategory)
      setGenre(initialGenre)
      setChapters(parseResult.chapters || [])
      setExpandedChapterIndex(0)
    },
    [categories, genres]
  )

  // Sync background extraction result from AppContext when ready
  useEffect(() => {
    if (extractedManuscriptResult && !extractedStory) {
      applyStoryResult(extractedManuscriptResult)
    }
  }, [extractedManuscriptResult, extractedStory, applyStoryResult])

  // Use cached result to save API tokens
  const handleLoadFromCache = () => {
    if (!cachedDuplicate) return
    applyStoryResult(cachedDuplicate.parseResult)
    showToast('Loaded extracted manuscript from local session cache (0 tokens used)', 'info')
  }

  // Execute in-memory PDF extraction in background using user's DB key
  const handleExtractPdf = async () => {
    if (!file) {
      setError('Please select a PDF file first.')
      return
    }
    if (!user?.id) {
      setError('You must be signed in to extract stories.')
      return
    }
    if (!isKeyConfigured) {
      setError('Google Gemini API key is not configured. Please configure your key in User Settings.')
      return
    }

    setError(null)
    setExtractionStepText('Analyzing manuscript layout & dividing chapters...')

    try {
      await startBackgroundExtraction(file, user.id)
    } catch (err: any) {
      console.error('[PdfStoryImportModal] Extraction error:', err)
      setError(err?.message || 'Failed to extract story from PDF. Please check your API key and file.')
    }
  }

  // Reset/cancel and discard extracted story (Instruction 6: can only close via cancel or build)
  const handleCancelExtraction = useCallback(() => {
    setFile(null)
    setExtractedStory(null)
    setError(null)
    setCachedDuplicate(null)
    cancelExtractedManuscript()
    onClose()
  }, [cancelExtractedManuscript, onClose])

  // Normal close when in pre-extraction state
  const handleClose = useCallback(() => {
    if (isExtractingManuscript || isImporting) return
    // Instruction 6: Neither modal can be closed if extracted manuscript is awaiting review, until cancelled or built
    if (extractedStory || extractedManuscriptResult) {
      return
    }
    setFile(null)
    setError(null)
    setCachedDuplicate(null)
    onClose()
  }, [isExtractingManuscript, isImporting, extractedStory, extractedManuscriptResult, onClose])

  // Save story to Hatchpen Studio
  const handleImportToStudio = async () => {
    if (!user?.id) {
      setError('You must be signed in to import manuscripts.')
      return
    }
    if (!title.trim()) {
      setError('Story title cannot be empty.')
      return
    }
    if (chapters.length === 0) {
      setError('At least one chapter is required.')
      return
    }

    setIsImporting(true)
    setError(null)

    try {
      const result = await importParsedStoryServerFn({
        data: {
          clerkUserId: user.id,
          title: title.trim(),
          synopsis: synopsis.trim(),
          categoryName: category,
          genreName: genre,
          chapters: chapters.map((ch) => ({
            title: ch.title,
            content: ch.content,
          })),
        },
      })

      showToast(`Manuscript "${title}" successfully built with ${result.chaptersCount} chapters!`, 'success')

      try {
        await reloadWriterWorksFromDb()
      } catch {}

      clearExtractedManuscript()
      setFile(null)
      setExtractedStory(null)
      onClose()

      if (onSuccess) {
        onSuccess(result.workId, result.slug)
      } else {
        navigate({
          to: '/write/manage/$workId',
          params: { workId: result.workId },
        })
      }
    } catch (err: any) {
      console.error('[PdfStoryImportModal] Import error:', err)
      setError(err?.message || 'Failed to import story into Writer Studio.')
    } finally {
      setIsImporting(false)
    }
  }

  if (!isOpen) return null

  const isReviewMode = Boolean(extractedStory || extractedManuscriptResult)

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={() => {
        // Backdrop click cannot close if in review mode (Instruction 6) or extracting
        if (isReviewMode || isExtractingManuscript || isImporting) return
        handleClose()
      }}
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-150"
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] shadow-2xl overflow-hidden my-auto flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header - Strictly theme compliant, NO ICON (Instruction 3) */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-subtle)] shrink-0">
          <div>
            <h2 className="text-base font-serif font-bold text-[var(--ink-primary)]">
              {isReviewMode ? 'Review & Import Manuscript' : 'Import manuscript'}
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              {isReviewMode
                ? 'Verify extracted manuscript details and chapters before binding.'
                : 'Convert digital or scanned PDFs into full Hatchpen chapters in-memory.'}
            </p>
          </div>
          {/* Top X button is hidden in review mode per Instruction 6 (only Cancel or Build closes) */}
          {!isReviewMode && !isExtractingManuscript && !isImporting && (
            <button
              type="button"
              onClick={handleClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
              aria-label="Close modal"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--ink-primary)] text-xs">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[var(--ink-primary)]" />
              <div className="flex-1">{error}</div>
            </div>
          )}

          {/* INSTRUCTION 4: During extraction, SHOW ONLY PROGRESS VIEW */}
          {isExtractingManuscript ? (
            <div className="flex flex-col items-center justify-center py-12 px-4 space-y-4 text-center">
              <div className="relative flex items-center justify-center">
                <Loader2 className="h-10 w-10 text-[var(--ink-primary)] animate-spin" />
                <span className="absolute text-[10px] font-mono font-bold text-[var(--ink-primary)]">
                  {extractionElapsedSeconds}s
                </span>
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                  Extracting Manuscript...
                </h3>
                <p className="text-xs text-[var(--ink-muted)]">
                  {extractionStepText || 'Analyzing manuscript layout & dividing chapters...'}
                </p>
              </div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--ink-muted)]">
                <Clock className="h-3 w-3" />
                <span>Elapsed: {extractionElapsedSeconds}s</span>
              </div>
              <p className="text-[11px] text-[var(--ink-muted)] max-w-sm pt-1">
                Extraction continues in the background. Please keep this browser tab open. You can continue reading or writing on HatchPen.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => onClose()}
                  className="px-4 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--ink-primary)] text-xs font-semibold cursor-pointer transition-colors"
                >
                  Continue in Background
                </button>
              </div>
            </div>
          ) : isReviewMode && extractedStory ? (
            /* STEP 2: STORY REVIEW & IMPORT */
            <div className="space-y-4">
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-[var(--ink-primary)] mb-1">
                    Story Title
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full text-xs font-serif font-bold px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--ink-primary)]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--ink-primary)] mb-1">
                    Synopsis / Summary
                  </label>
                  <textarea
                    rows={3}
                    value={synopsis}
                    onChange={(e) => setSynopsis(e.target.value)}
                    className="w-full text-xs px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--ink-primary)] resize-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--ink-primary)] mb-1">
                      Category
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full text-xs px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)]"
                    >
                      {categories.map((c) => (
                        <option key={c.id || c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[var(--ink-primary)] mb-1">
                      Genre
                    </label>
                    <select
                      value={genre}
                      onChange={(e) => setGenre(e.target.value)}
                      className="w-full text-xs px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)]"
                    >
                      {genres.map((g) => (
                        <option key={g.id || g.name} value={g.name}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Extracted Chapters Accordion */}
              <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--ink-primary)]">
                    Extracted Chapters ({chapters.length})
                  </span>
                  <span className="text-[11px] text-[var(--ink-muted)]">
                    Total Words: ~{chapters.reduce((acc, ch) => acc + (ch.content.split(/\s+/).filter(Boolean).length), 0).toLocaleString()}
                  </span>
                </div>

                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {chapters.map((ch, idx) => {
                    const isExpanded = expandedChapterIndex === idx
                    const words = ch.content.split(/\s+/).filter(Boolean).length

                    return (
                      <div
                        key={idx}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => setExpandedChapterIndex(isExpanded ? null : idx)}
                          className="w-full flex items-center justify-between px-3.5 py-2.5 text-left hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <BookOpen className="h-3.5 w-3.5 text-[var(--ink-muted)] shrink-0" />
                            <span className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                              {ch.title}
                            </span>
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className="text-[10px] font-mono text-[var(--ink-muted)]">
                              {words.toLocaleString()} words
                            </span>
                            {isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                            )}
                          </div>
                        </button>

                        {isExpanded && (
                          <div className="p-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs text-[var(--ink-muted)] font-serif leading-relaxed max-h-36 overflow-y-auto whitespace-pre-wrap">
                            {ch.content.slice(0, 500)}
                            {ch.content.length > 500 && '...'}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          ) : (
            /* STEP 1: INITIAL UPLOAD OR KEY CONFIGURATION */
            <>
              {/* Database-Backed API Key Status Card - "(DB Saved)" removed per Instruction 2 */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Key className="h-4 w-4 text-[var(--ink-secondary)]" />
                    <span className="text-xs font-semibold text-[var(--ink-primary)]">
                      Google Gemini API Key
                    </span>
                  </div>

                  {isKeyConfigured ? (
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--ink-primary)] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] px-2 py-0.5 rounded-full">
                        <CheckCircle2 className="h-3 w-3 text-[var(--ink-primary)]" />
                        Configured
                      </span>
                      <Link
                        to="/settings"
                        search={{ section: 'ai-tools' }}
                        onClick={() => onClose()}
                        className="text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] underline cursor-pointer"
                      >
                        Settings
                      </Link>
                    </div>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--ink-muted)] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] px-2 py-0.5 rounded-full">
                      Not Configured
                    </span>
                  )}
                </div>

                {isKeyConfigured ? (
                  <div className="flex items-center justify-between text-xs text-[var(--ink-muted)] pt-0.5">
                    <span className="font-mono text-[11px]">
                      {maskedKey || '••••••••••••••••'}
                    </span>
                    <span className="text-[11px] text-[var(--ink-muted)]">
                      Loaded securely from your database settings
                    </span>
                  </div>
                ) : (
                  <div className="space-y-2 pt-1">
                    <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                      To enable manuscript digitization, please configure your free Google Gemini API key in User Settings. Google provides <strong>1,500 requests/day 100% free</strong>.
                    </p>
                    <div className="pt-1">
                      <Link
                        to="/settings"
                        search={{ section: 'ai-tools' }}
                        onClick={() => onClose()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--ink-primary)] text-[var(--accent-contrast)] text-xs font-semibold hover:opacity-90 transition-opacity no-underline cursor-pointer"
                      >
                        <span>Configure Key in Settings</span>
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    </div>
                  </div>
                )}
              </div>

              {/* INSTRUCTION 2: IF KEY NOT CONFIGURED, DO NOT RENDER ANY LOWER COMPONENTS */}
              {isKeyConfigured && (
                <>
                  {/* Drag and Drop Zone - Theme Compliant */}
                  <div
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                    className={`flex flex-col items-center justify-center p-7 rounded-2xl border-2 border-dashed transition-all cursor-pointer ${
                      isDragOver
                        ? 'border-[var(--ink-primary)] bg-[var(--bg-subtle)]'
                        : file
                        ? 'border-[var(--ink-primary)] bg-[var(--bg-subtle)]/40'
                        : 'border-[var(--border-strong)] hover:border-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]/50'
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,application/pdf"
                      className="hidden"
                      onChange={handleFileChange}
                    />

                    {file ? (
                      <div className="flex flex-col items-center text-center space-y-2">
                        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--bg-subtle)] text-[var(--ink-primary)] border border-[var(--border-subtle)]">
                          <FileText className="h-5 w-5" />
                        </span>
                        <div>
                          <p className="font-semibold text-xs text-[var(--ink-primary)] max-w-xs truncate">
                            {file.name}
                          </p>
                          <p className="text-[11px] text-[var(--ink-muted)] font-mono">
                            {(file.size / (1024 * 1024)).toFixed(2)} MB
                          </p>
                        </div>
                        <span className="text-[11px] text-[var(--ink-muted)] hover:underline pt-0.5">
                          Click to choose a different PDF
                        </span>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center text-center space-y-2">
                        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--bg-subtle)] text-[var(--ink-muted)] border border-[var(--border-subtle)]">
                          <FileUp className="h-5 w-5" />
                        </span>
                        <div>
                          <p className="text-xs font-semibold text-[var(--ink-primary)]">
                            Drop your manuscript PDF here, or <span className="underline">browse</span>
                          </p>
                          <p className="text-[11px] text-[var(--ink-muted)] pt-0.5">
                            Supports digital manuscripts, exported PDFs, and clean scans (up to 25MB).
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* COMPACT DUPLICATE CACHE ADVISORY BANNER - Theme Compliant */}
                  {cachedDuplicate && (
                    <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--ink-primary)] text-xs animate-in fade-in duration-150">
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[var(--ink-primary)]" />
                      <div className="flex-1 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-xs">
                            Duplicate Manuscript Detected: "{file?.name}"
                          </span>
                          <span className="text-[10px] font-mono text-[var(--ink-muted)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-1.5 py-0.5 rounded">
                            Extracted {Math.round((Date.now() - cachedDuplicate.extractedAt) / 1000 / 60)}m ago
                          </span>
                        </div>
                        <p className="text-[11px] leading-relaxed text-[var(--ink-muted)]">
                          This file was already parsed in your session. To optimize your Google API tokens and avoid duplicate costs, you can load the cached manuscript instantly. If you modified the file, please rename it (e.g. <em>manuscript-v2.pdf</em>).
                        </p>
                        <div className="flex items-center gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={handleLoadFromCache}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--ink-primary)] text-[var(--accent-contrast)] hover:opacity-90 font-medium text-[11px] shadow-xs cursor-pointer transition-colors"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Use Cached Story (0 Tokens)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="px-2.5 py-1.5 rounded-lg border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--bg-surface)] text-[11px] font-medium cursor-pointer transition-colors"
                          >
                            Change / Rename File
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TOKEN LIMITS, QUOTAS & TIMING TRANSPARENCY CARD - No icon next to title */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 p-3.5 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <div className="font-semibold text-[var(--ink-primary)]">
                        Google Free Tier Quota & Speed
                      </div>
                      <span className="text-[10px] font-mono text-[var(--ink-muted)] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] px-2 py-0.5 rounded-full font-medium">
                        100% Free
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="p-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                        <div className="font-mono font-bold text-xs text-[var(--ink-primary)]">15 RPM</div>
                        <div className="text-[10px] text-[var(--ink-muted)]">Max 15 requests / min</div>
                      </div>
                      <div className="p-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                        <div className="font-mono font-bold text-xs text-[var(--ink-primary)]">1,000,000 TPM</div>
                        <div className="text-[10px] text-[var(--ink-muted)]">Tokens/min (Gemini Flash)</div>
                      </div>
                      <div className="p-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                        <div className="font-mono font-bold text-xs text-[var(--ink-primary)]">3 – 6s</div>
                        <div className="text-[10px] text-[var(--ink-muted)]">Average parse time</div>
                      </div>
                    </div>

                    <div className="flex items-start gap-1.5 text-[10px] text-[var(--ink-muted)] leading-relaxed">
                      <Clock className="h-3 w-3 shrink-0 mt-0.5 text-[var(--ink-muted)]" />
                      <span>
                        Rate limits reset every 60 seconds automatically. If a rate limit (429) occurs, please wait ~30 seconds before re-extracting.
                      </span>
                    </div>
                  </div>

                  {/* Zero Storage Privacy Notice */}
                  <div className="flex items-center gap-2 text-[11px] text-[var(--ink-muted)] px-1">
                    <ShieldCheck className="h-3.5 w-3.5 text-[var(--ink-secondary)] shrink-0" />
                    <span>
                      <strong>Zero-Storage Guarantee:</strong> Your PDF is parsed purely in server memory and is never saved to any storage bucket or disk.
                    </span>
                  </div>
                </>
              )}
            </>
          )}
        </div>

        {/* Modal Footer Actions - Hidden during extraction */}
        {!isExtractingManuscript && (
          <div className="flex items-center justify-between px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/30 shrink-0">
            {isReviewMode ? (
              <>
                <button
                  type="button"
                  onClick={handleCancelExtraction}
                  disabled={isImporting}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleImportToStudio}
                  disabled={isImporting || !title.trim() || chapters.length === 0}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-black hover:bg-stone-800 text-white dark:bg-white dark:text-black dark:hover:bg-neutral-200 text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isImporting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Building Manuscript...</span>
                    </>
                  ) : (
                    <>
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>Build Manuscript ({chapters.length} Chapters)</span>
                    </>
                  )}
                </button>
              </>
            ) : isKeyConfigured ? (
              <>
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleExtractPdf}
                  disabled={!file || isCheckingKey}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-black hover:bg-stone-800 text-white dark:bg-white dark:text-black dark:hover:bg-neutral-200 text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{cachedDuplicate ? 'Re-extract Story' : 'Extract story'}</span>
                </button>
              </>
            ) : (
              <>
                <div />
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--ink-primary)] text-xs font-semibold transition-colors cursor-pointer"
                >
                  Close
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
