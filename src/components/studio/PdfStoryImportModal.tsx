import React, { useState, useRef, useEffect, useCallback } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useUser } from '@clerk/react'
import { useApp } from '../../context/AppContext'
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
  Eye,
  EyeOff,
  BookOpen,
  ChevronDown,
  ChevronUp,
  FileText,
  ShieldCheck,
  Zap,
  Clock,
  RotateCcw,
} from 'lucide-react'
import {
  parseStoryPdfServerFn,
  importParsedStoryServerFn,
  type ParseStoryPdfResult,
  type ExtractedChapter,
} from '../../server/storyPdfImport'

export interface PdfStoryImportModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess?: (workId: string, slug: string) => void
}

const STORAGE_KEY = 'hatchpen_gemini_api_key'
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
  const { showToast, categories, genres, reloadWriterWorksFromDb } = useApp()

  // API Key State (BYOK)
  const [apiKey, setApiKey] = useState('')
  const [savedKey, setSavedKey] = useState<string | null>(null)
  const [showKeyInput, setShowKeyInput] = useState(false)
  const [showKeyPlainText, setShowKeyPlainText] = useState(false)

  // File & Extraction State
  const [file, setFile] = useState<File | null>(null)
  const [isDragOver, setIsDragOver] = useState(false)
  const [isExtracting, setIsExtracting] = useState(false)
  const [extractionStepText, setExtractionStepText] = useState('')
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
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

  // Timer during active extraction
  useEffect(() => {
    let timer: NodeJS.Timeout | null = null
    if (isExtracting) {
      setElapsedSeconds(0)
      timer = setInterval(() => {
        setElapsedSeconds((prev) => prev + 1)
      }, 1000)
    }
    return () => {
      if (timer) clearInterval(timer)
    }
  }, [isExtracting])

  // Load saved key from localStorage on mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem(STORAGE_KEY)
        if (stored?.trim()) {
          setSavedKey(stored.trim())
          setApiKey(stored.trim())
          setShowKeyInput(false)
        } else {
          setShowKeyInput(true)
        }
      } catch {}
    }
  }, [isOpen])

  // Reset state on close
  const handleClose = useCallback(() => {
    if (isExtracting || isImporting) return
    setFile(null)
    setExtractedStory(null)
    setError(null)
    setCachedDuplicate(null)
    setIsExtracting(false)
    setIsImporting(false)
    onClose()
  }, [isExtracting, isImporting, onClose])

  // Save API Key to localStorage
  const handleSaveKey = () => {
    const trimmed = apiKey.trim()
    if (!trimmed) {
      setError('Please enter a valid Gemini API key.')
      return
    }
    try {
      localStorage.setItem(STORAGE_KEY, trimmed)
      setSavedKey(trimmed)
      setShowKeyInput(false)
      setError(null)
      showToast('Gemini API key saved in browser', 'success')
    } catch {
      setError('Failed to save API key in browser storage.')
    }
  }

  // Remove API Key
  const handleRemoveKey = () => {
    try {
      localStorage.removeItem(STORAGE_KEY)
      setSavedKey(null)
      setApiKey('')
      setShowKeyInput(true)
      showToast('API key removed from browser', 'info')
    } catch {}
  }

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
      // Find matching genre in active genres taxonomy
      const matchedGenre = genres.find(
        (g) => g.name.toLowerCase() === (parseResult.suggestedGenre || '').toLowerCase()
      )
      const initialGenre = matchedGenre?.name || (genres.length > 0 ? genres[0].name : 'Literary Fiction')

      // Find matching category in active categories taxonomy
      const matchedCategory = categories.find(
        (c) => c.name.toLowerCase() === (parseResult.suggestedCategory || '').toLowerCase()
      )
      const initialCategory = matchedCategory?.name || (categories.length > 0 ? categories[0].name : 'Novels')

      setExtractedStory(parseResult)
      setTitle(parseResult.title || 'Untitled Story')
      setSynopsis(parseResult.synopsis || '')
      setCategory(initialCategory)
      setGenre(initialGenre)
      setChapters(parseResult.chapters || [])
      setExpandedChapterIndex(0)
    },
    [categories, genres]
  )

  // Use cached result to save API tokens
  const handleLoadFromCache = () => {
    if (!cachedDuplicate) return
    applyStoryResult(cachedDuplicate.parseResult)
    showToast('Loaded extracted story from local session cache (0 tokens used)', 'info')
  }

  // Execute in-memory PDF extraction with Gemini BYOK
  const handleExtractPdf = async () => {
    if (!file) {
      setError('Please select a PDF file first.')
      return
    }
    const activeKey = (savedKey || apiKey).trim()
    if (!activeKey) {
      setShowKeyInput(true)
      setError('Please provide your Gemini API key to proceed.')
      return
    }

    setIsExtracting(true)
    setError(null)
    setExtractionStepText('Reading PDF in-memory...')

    try {
      // 1. Convert File to Base64 (purely in browser RAM)
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => {
          const result = reader.result as string
          resolve(result)
        }
        reader.onerror = (err) => reject(err)
        reader.readAsDataURL(file)
      })

      setExtractionStepText('Analyzing manuscript layout & dividing chapters...')

      // 2. Call serverless parser function with ephemeral buffer
      const parseResult = await parseStoryPdfServerFn({
        data: {
          pdfBase64: base64Data,
          apiKey: activeKey,
        },
      })

      // 3. Cache extracted result in sessionStorage to optimize API costs on duplicates
      saveCachedPdfStory(file.name, file.size, parseResult)
      setCachedDuplicate(null)

      // 4. Populate review state with taxonomy validation
      applyStoryResult(parseResult)
    } catch (err: any) {
      console.error('[PdfStoryImportModal] Extraction error:', err)
      setError(err?.message || 'Failed to extract story from PDF. Please check your API key and file.')
    } finally {
      setIsExtracting(false)
      setExtractionStepText('')
    }
  }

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

      showToast(`Story "${title}" successfully imported with ${result.chaptersCount} chapters!`, 'success')

      // Reload works list
      try {
        await reloadWriterWorksFromDb()
      } catch {}

      handleClose()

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

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-150"
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] shadow-2xl overflow-hidden my-auto flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-subtle)] shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-serif font-bold text-[var(--ink-primary)]">
                {extractedStory ? 'Review & Import Story' : 'Import Story from PDF'}
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">
                {extractedStory
                  ? 'Verify extracted manuscript details and chapters before binding.'
                  : 'Convert digital or scanned PDFs into full Hatchpen chapters in-memory.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isExtracting || isImporting}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-400 text-xs">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <div className="flex-1">{error}</div>
            </div>
          )}

          {/* STEP 1: PDF Selection & API Key Configuration (When story not yet extracted) */}
          {!extractedStory && (
            <>
              {/* BYOK: API Key Section */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Key className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                    <span className="text-xs font-semibold text-[var(--ink-primary)]">
                      Google Gemini API Key (BYOK)
                    </span>
                  </div>

                  {savedKey && !showKeyInput && (
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                        <CheckCircle2 className="h-3 w-3" />
                        Connected
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowKeyInput(true)}
                        className="text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] underline cursor-pointer"
                      >
                        Change
                      </button>
                    </div>
                  )}
                </div>

                {(!savedKey || showKeyInput) ? (
                  <div className="space-y-3 pt-1">
                    <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                      Google provides <strong>1,500 requests/day 100% free</strong> with any personal Google account. Your key is stored securely in your browser and used purely to process your PDF in-memory.
                    </p>

                    <div className="flex items-center gap-2">
                      <a
                        href="https://aistudio.google.com/app/apikey"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs font-medium text-[var(--ink-primary)] transition-colors no-underline"
                      >
                        <span>Get Free Key at Google AI Studio</span>
                        <ExternalLink className="h-3 w-3 text-[var(--ink-muted)]" />
                      </a>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <div className="relative flex-1">
                        <input
                          type={showKeyPlainText ? 'text' : 'password'}
                          value={apiKey}
                          onChange={(e) => setApiKey(e.target.value)}
                          placeholder="AIzaSy..."
                          className="w-full text-xs font-mono px-3 py-2 pr-8 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--ink-primary)]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowKeyPlainText(!showKeyPlainText)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                        >
                          {showKeyPlainText ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={handleSaveKey}
                        className="px-3.5 py-2 rounded-lg bg-[var(--ink-primary)] text-[var(--accent-contrast)] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                      >
                        Save Key
                      </button>
                      {savedKey && (
                        <button
                          type="button"
                          onClick={() => setShowKeyInput(false)}
                          className="px-2 py-2 text-xs text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between text-xs text-[var(--ink-muted)] pt-0.5">
                    <span className="font-mono text-[11px]">
                      ••••••••••••••••{savedKey.slice(-6)}
                    </span>
                    <button
                      type="button"
                      onClick={handleRemoveKey}
                      className="text-rose-600 hover:text-rose-700 text-[11px] cursor-pointer"
                    >
                      Disconnect Key
                    </button>
                  </div>
                )}
              </div>

              {/* Drag and Drop Zone */}
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`flex flex-col items-center justify-center p-7 rounded-2xl border-2 border-dashed transition-all cursor-pointer ${
                  isDragOver
                    ? 'border-[var(--ink-primary)] bg-[var(--bg-subtle)]'
                    : file
                    ? 'border-emerald-500/50 bg-emerald-500/5'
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
                    <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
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
                    <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--bg-subtle)] text-[var(--ink-muted)]">
                      <FileUp className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-[var(--ink-primary)]">
                        Drop your story PDF here, or <span className="underline">browse</span>
                      </p>
                      <p className="text-[11px] text-[var(--ink-muted)] pt-0.5">
                        Supports digital manuscripts, exported PDFs, and clean scans (up to 25MB).
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* COMPACT DUPLICATE CACHE ADVISORY BANNER */}
              {cachedDuplicate && (
                <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-900 dark:text-amber-200 text-xs animate-in fade-in duration-150">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <div className="flex-1 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-xs">
                        Duplicate Manuscript Detected: "{file?.name}"
                      </span>
                      <span className="text-[10px] font-mono text-amber-700 dark:text-amber-400 bg-amber-500/15 px-1.5 py-0.5 rounded">
                        Extracted {Math.round((Date.now() - cachedDuplicate.extractedAt) / 1000 / 60)}m ago
                      </span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-amber-800/90 dark:text-amber-300/90">
                      This file was already parsed in your session. To optimize your Google API tokens and avoid duplicate costs, you can load the cached manuscript instantly. If you modified the file, please rename it (e.g. <em>manuscript-v2.pdf</em>).
                    </p>
                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={handleLoadFromCache}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-medium text-[11px] shadow-xs cursor-pointer transition-colors"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Use Cached Story (0 Tokens)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-2.5 py-1.5 rounded-lg border border-amber-600/30 text-amber-800 dark:text-amber-200 hover:bg-amber-500/10 text-[11px] font-medium cursor-pointer transition-colors"
                      >
                        Change / Rename File
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* TOKEN LIMITS, QUOTAS & TIMING TRANSPARENCY CARD */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 p-3.5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--ink-primary)]">
                    <Zap className="h-4 w-4 text-amber-500 shrink-0" />
                    <span>Google Free Tier Quota & Speed</span>
                  </div>
                  <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full font-medium">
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
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  <strong>Zero-Storage Guarantee:</strong> Your PDF is parsed purely in server memory and is never saved to any storage bucket or disk.
                </span>
              </div>
            </>
          )}

          {/* EXTRACTION PROGRESS STATE */}
          {isExtracting && (
            <div className="flex flex-col items-center justify-center py-10 space-y-3 text-center">
              <div className="relative flex items-center justify-center">
                <Loader2 className="h-10 w-10 text-[var(--ink-primary)] animate-spin" />
                <span className="absolute text-[10px] font-mono font-bold text-[var(--ink-primary)]">
                  {elapsedSeconds}s
                </span>
              </div>
              <div>
                <p className="text-xs font-semibold text-[var(--ink-primary)]">
                  {extractionStepText || 'Processing manuscript in-memory...'}
                </p>
                <p className="text-[11px] text-[var(--ink-muted)] pt-0.5">
                  Elapsed: {elapsedSeconds}s • Gemini Flash average response is 3–6s
                </p>
              </div>
              <p className="text-[11px] text-[var(--ink-muted)] max-w-sm">
                Parsing chapters, dialogues, and formatting using your personal Gemini key (1M TPM quota).
              </p>
            </div>
          )}

          {/* STEP 2: STORY REVIEW & IMPORT (After extraction succeeds) */}
          {extractedStory && !isExtracting && (
            <div className="space-y-4">
              {/* Title & Synopsis inputs */}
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
          )}
        </div>

        {/* Modal Footer Actions */}
        <div className="flex items-center justify-between px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/30 shrink-0">
          {extractedStory ? (
            <>
              <button
                type="button"
                onClick={() => setExtractedStory(null)}
                disabled={isImporting}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
              >
                Back to File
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
                    <span>Importing to Studio...</span>
                  </>
                ) : (
                  <>
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>Import {chapters.length} Chapters to Studio</span>
                  </>
                )}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleClose}
                disabled={isExtracting}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExtractPdf}
                disabled={isExtracting || !file || (!savedKey && !apiKey.trim())}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-black hover:bg-stone-800 text-white dark:bg-white dark:text-black dark:hover:bg-neutral-200 text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                {isExtracting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Extracting...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{cachedDuplicate ? 'Re-extract Story' : 'Extract Story'}</span>
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
