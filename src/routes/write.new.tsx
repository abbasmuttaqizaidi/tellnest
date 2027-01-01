import { createFileRoute, useNavigate, Link, useBlocker } from '@tanstack/react-router'
import React, { useState, useMemo, useEffect, useRef } from 'react'
import { useApp } from '../context/AppContext'
import { useUser } from '@clerk/react'
import { ProtectedRoute } from '../components/ProtectedRoute'
import { RouteHeader } from '../components/RouteHeader'
import { generateMeta } from '../lib/seo'
import { CloudinaryImageUpload } from '../components/CloudinaryImageUpload'
import { uploadToCloudinary } from '../lib/cloudinary'
import defaultBookCover from '../assets/default-book-cover.webp'
import { createWriterWorkServerFn } from '../server/writer'
import { getUserGeminiApiKeyStatusServerFn } from '../server/storyPdfImport'
import {
  Button,
  Combobox,
  Modal,
  type SelectOption,
  type ComboboxOption,
} from '../design-system'
import { ArrowLeft, X, FileUp, RotateCcw } from 'lucide-react'
import { MIN_SYNOPSIS_WORDS, countSynopsisWords } from '../lib/storyHealth'
import { buildManuscriptSnapshot, useManuscriptSnapshotStore } from '../lib/writer/manuscriptSnapshotStore'
import { WorkHealthProgressBar } from '../components/studio/WorkHealthProgressBar'
import { ManuscriptMoreOptionsCard } from '../components/studio/ManuscriptMoreOptionsCard'
import { MobileScreenSuggestionBanner } from '../components/studio/MobileScreenSuggestionBanner'

export const Route = createFileRoute('/write/new')({
  head: () =>
    generateMeta({
      title: 'New Story — Writer Studio',
      description: 'Create a new story, pick a category and genre, and start writing Chapter 1 on Hatchpen.',
      noindex: true,
    }),
  component: () => (
    <ProtectedRoute
      title="Create New Story"
      description="Sign in to create your story, pick a genre, and begin writing chapters."
      featureBadge="Author Creation"
    >
      <CreateWorkPage />
    </ProtectedRoute>
  ),
})

const LANGUAGE_OPTIONS: SelectOption[] = [
  { id: 'English', label: 'English' },
  { id: 'French', label: 'French' },
  { id: 'German', label: 'German' },
  { id: 'Japanese', label: 'Japanese' },
  { id: 'Spanish', label: 'Spanish' },
  { id: 'Italian', label: 'Italian' },
  { id: 'Portuguese', label: 'Portuguese' },
]

const STATUS_OPTIONS: SelectOption[] = [
  { id: 'Ongoing', label: 'Ongoing (Chapters over time)' },
  { id: 'Completed', label: 'Completed Story' },
]

const VISIBILITY_OPTIONS: SelectOption[] = [
  { id: 'Draft', label: 'Private Draft (Only you)' },
  { id: 'Public', label: 'Public Discovery' },
  { id: 'Unlisted', label: 'Unlisted (Link only)' },
]

const POPULAR_SUGGESTIONS = [
  'Isolation',
  'Memory',
  'Urban',
  'Slow-Burn',
  'Dystopian',
  'Philosophy',
  'Mythology',
  'Psychological',
  'Noir',
]

function CreateWorkPage() {
  const { categories, genres, reloadWriterWorksFromDb, showToast, openImportModal } = useApp()
  const { user } = useUser()
  const navigate = useNavigate()

  const [title, setTitle] = useState('')
  const [subtitle, setSubtitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('')
  const [genre, setGenre] = useState('')
  const [cover, setCover] = useState<string>(defaultBookCover)
  const [pendingCoverFile, setPendingCoverFile] = useState<File | null>(null)
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [tagInput, setTagInput] = useState('')
  const [language, setLanguage] = useState('English')
  const [status, setStatus] = useState<'Ongoing' | 'Completed'>('Ongoing')
  const [visibility, setVisibility] = useState<'Public' | 'Unlisted' | 'Draft'>('Draft')
  const [isMature, setIsMature] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isGeminiConfigured, setIsGeminiConfigured] = useState<boolean>(false)
  const isSubmittedSuccessRef = useRef(false)

  useEffect(() => {
    if (user?.id) {
      getUserGeminiApiKeyStatusServerFn({ data: { clerkUserId: user.id } })
        .then((res) => setIsGeminiConfigured(res.isConfigured))
        .catch(() => setIsGeminiConfigured(false))
    }
  }, [user?.id])

  // Map categories to Combobox options (sorted alphabetically)
  const categoryOptions: ComboboxOption[] = useMemo(() => {
    return [...categories]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((cat) => ({
        id: cat.name,
        label: cat.name,
        description: cat.description,
      }))
  }, [categories])

  // Map genres to Combobox options (sorted alphabetically)
  const genreOptions: ComboboxOption[] = useMemo(() => {
    return [...genres]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((g) => ({
        id: g.name,
        label: g.name,
        description: g.group ? `${g.group}` : undefined,
        badge: g.group || undefined,
      }))
  }, [genres])

  // Synchronize Religion & Spirituality with Faith & Spirituality bidirectionally
  const handleCategoryChange = (val: string) => {
    setCategory(val)
    if (val.toLowerCase().includes('religion')) {
      const match = genres.find(
        (g) => g.name.toLowerCase().includes('faith') || g.slug === 'faith-spirituality'
      )
      if (match) {
        setGenre(match.name)
      } else {
        setGenre('Faith & Spirituality')
      }
    }
  }

  const handleGenreChange = (val: string) => {
    setGenre(val)
    if (val.toLowerCase().includes('faith')) {
      const match = categories.find(
        (c) => c.name.toLowerCase().includes('religion') || c.slug === 'religion-spirituality'
      )
      if (match) {
        setCategory(match.name)
      } else {
        setCategory('Religion & Spirituality')
      }
    }
  }

  const handleAddTag = (tagToAdd: string) => {
    const clean = tagToAdd.trim().replace(/^[#,\s]+|[,\s]+$/g, '')
    if (clean && !selectedTags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setSelectedTags([...selectedTags, clean])
    }
    setTagInput('')
  }

  const handleRemoveTag = (tagToRemove: string) => {
    setSelectedTags(selectedTags.filter((t) => t !== tagToRemove))
  }

  const handleKeyDownTag = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      handleAddTag(tagInput)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) {
      showToast('Please enter a story title')
      return
    }
    if (!category.trim()) {
      showToast('Please select a category')
      return
    }
    if (!genre.trim()) {
      showToast('Please select a primary genre')
      return
    }
    if (!description.trim()) {
      showToast('Please enter a story synopsis')
      return
    }
    if (!user) {
      showToast('Please sign in to create a story')
      return
    }

    try {
      setIsSubmitting(true)
      const isDefault = !cover || cover === defaultBookCover || cover.includes('default-book-cover')

      let finalCoverUrl: string | undefined
      if (!isDefault) {
        if (pendingCoverFile) {
          // Upload deferred local file ONLY once user commits to creating manuscript
          const uploaded = await uploadToCloudinary(pendingCoverFile, 'covers')
          finalCoverUrl = uploaded.secure_url
          if (cover.startsWith('blob:')) {
            try {
              URL.revokeObjectURL(cover)
            } catch {}
          }
        } else if (cover.trim() && !cover.startsWith('blob:')) {
          // Curated library URL already resides on Cloudinary — reuse directly without re-upload
          finalCoverUrl = cover.trim()
        }
      }

      const res = await createWriterWorkServerFn({
        data: {
          clerkUserId: user.id,
          title: title.trim(),
          subtitle: subtitle.trim() || undefined,
          description: description.trim() || undefined,
          categoryName: category.trim() || undefined,
          genreName: genre.trim() || undefined,
          cover: finalCoverUrl,
          tags: selectedTags,
          language,
          status,
          visibility,
          isMature,
          includeInitialAct: false,
        },
      })

      isSubmittedSuccessRef.current = true
      setPendingCoverFile(null)

      // Seed global snapshot store with newly saved DB state so subsequent Reset preserves saved DB fields
      useManuscriptSnapshotStore.getState().setWorkSnapshot(
        res.workId,
        buildManuscriptSnapshot(
          {
            id: res.workId,
            title: title.trim(),
            subtitle: subtitle.trim(),
            synopsis: description.trim(),
            category: category.trim(),
            genre: genre.trim(),
            cover: finalCoverUrl || defaultBookCover,
            tags: selectedTags,
            language,
            status,
            visibility,
            isMature,
          },
          defaultBookCover
        )
      )

      showToast('Story created! You can now write Chapter 1.')
      await reloadWriterWorksFromDb()
      navigate({
        to: '/write/manage/$workId',
        params: { workId: res.workId },
      })
    } catch (err: any) {
      console.error('[CreateWorkPage] Manuscript creation error:', err)
      showToast(err?.message || 'Failed to create story')
    } finally {
      setIsSubmitting(false)
    }
  }

  const missingFields = [
    !title.trim() ? 'Title' : null,
    !category.trim() ? 'Category' : null,
    !genre.trim() ? 'Genre' : null,
    !description.trim() ? 'Synopsis' : null,
  ].filter(Boolean) as string[]
  const isReady = missingFields.length === 0
  const synopsisWords = countSynopsisWords(description)
  const isDefaultCover = !cover || cover === defaultBookCover || cover.includes('default-book-cover')

  const hasUnsavedChanges = Boolean(
    !isSubmittedSuccessRef.current &&
      (title.trim() ||
        subtitle.trim() ||
        description.trim() ||
        category.trim() ||
        genre.trim() ||
        selectedTags.length > 0 ||
        pendingCoverFile !== null ||
        !isDefaultCover ||
        language !== 'English' ||
        status !== 'Ongoing' ||
        visibility !== 'Draft' ||
        isMature)
  )

  const flushDraftState = () => {
    if (cover.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(cover)
      } catch {}
    }
    setPendingCoverFile(null)
    setCover(defaultBookCover)
    setTitle('')
    setSubtitle('')
    setDescription('')
    setCategory('')
    setGenre('')
    setSelectedTags([])
    setTagInput('')
    setLanguage('English')
    setStatus('Ongoing')
    setVisibility('Draft')
    setIsMature(false)
  }

  const navBlocker = useBlocker({
    shouldBlockFn: () => hasUnsavedChanges && !isSubmitting && !isSubmittedSuccessRef.current,
    enableBeforeUnload: hasUnsavedChanges && !isSubmitting && !isSubmittedSuccessRef.current,
    withResolver: true,
  })

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)] pb-12 sm:pb-16">
      <RouteHeader title={title.trim() ? title : 'New Story'} subtitle="Title, genre & start writing" />

      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-3 sm:pt-6">
        {/* Clean Minimal Header */}
        <div className="flex items-start justify-between gap-3 mb-3 sm:mb-4">
          <div className="min-w-0 flex-1">
            <Link
              to="/write"
              className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition-colors mb-1 no-underline"
            >
              <ArrowLeft className="h-3 w-3" />
              <span>Studio</span>
            </Link>
            <h1 className="font-serif text-xl sm:text-2xl font-semibold tracking-tight text-[var(--ink-primary)] break-words">
              {title.trim() ? title : 'New Story'}
            </h1>
            <p className="text-[11px] sm:text-xs text-[var(--ink-muted)] mt-0.5">
              Add your title, category, genre, and synopsis to start writing Chapter 1.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!isGeminiConfigured) {
                showToast('Google Gemini API key not saved in settings. You can configure it anytime.')
              }
              openImportModal()
            }}
            title="Import manuscript"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] px-2.5 py-1.5 text-[11px] sm:text-xs font-medium transition-colors cursor-pointer shrink-0 mt-4"
          >
            <FileUp className="h-3.5 w-3.5" />
            <span>Import manuscript</span>
          </button>
        </div>

        {/* Mobile Desktop-Recommendation Banner */}
        <MobileScreenSuggestionBanner className="mb-3 sm:mb-4" />

        {/* Clean Segmented Green Work Health Progress Bar */}
        <div className="mb-3 sm:mb-4">
          <WorkHealthProgressBar
            cover={cover}
            description={description}
            category={category}
            genre={genre}
            tags={selectedTags}
            defaultCoverAsset={defaultBookCover}
          />
        </div>

        {/* Single Clean Form Card */}
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 sm:p-5 shadow-2xs space-y-4"
        >
          <div className="flex flex-col lg:flex-row gap-5 lg:gap-6 items-start">
            {/* Core Details (First on mobile, right of cover on desktop) */}
            <div className="order-1 lg:order-2 flex-1 w-full min-w-0 space-y-3">
              <div>
                <label className="block text-[11px] sm:text-xs font-medium text-[var(--ink-primary)] mb-1">
                  Story Title <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Untitled Story"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 sm:py-2 font-serif text-sm sm:text-base text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] placeholder-[var(--ink-faint)] transition-colors"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] sm:text-xs font-medium text-[var(--ink-primary)] mb-1">
                    Category <span className="text-red-500">*</span>
                  </label>
                  <Combobox
                    options={categoryOptions}
                    value={category}
                    onChange={handleCategoryChange}
                    placeholder="Select category (required)..."
                    size="sm"
                  />
                </div>

                <div>
                  <label className="block text-[11px] sm:text-xs font-medium text-[var(--ink-primary)] mb-1">
                    Primary Genre <span className="text-red-500">*</span>
                  </label>
                  <Combobox
                    options={genreOptions}
                    value={genre}
                    onChange={handleGenreChange}
                    placeholder="Select genre (required)..."
                    size="sm"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-[11px] sm:text-xs font-medium text-[var(--ink-primary)]">
                    Synopsis <span className="text-red-500">*</span>
                  </label>
                  <span
                    className={`text-[11px] ${
                      synopsisWords === 0
                        ? 'text-[var(--ink-muted)]'
                        : synopsisWords >= MIN_SYNOPSIS_WORDS
                        ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                        : 'text-amber-600 dark:text-amber-400 font-medium'
                    }`}
                  >
                    {synopsisWords}/{MIN_SYNOPSIS_WORDS} words min
                  </span>
                </div>
                <textarea
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Write a compelling synopsis for readers (at least 50 words recommended for 100% Story Health)..."
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-xs text-[var(--ink-primary)] leading-relaxed focus:outline-none focus:border-[var(--ink-primary)] placeholder-[var(--ink-faint)] transition-colors resize-y"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] sm:text-xs font-medium text-[var(--ink-primary)]">
                  Tags <span className="font-normal text-[var(--ink-muted)]">(Optional)</span>
                </label>

                {selectedTags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1">
                    {selectedTags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--ink-primary)]"
                      >
                        <span>{tag}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveTag(tag)}
                          className="hover:text-red-500 cursor-pointer"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={handleKeyDownTag}
                    placeholder="Add a tag and press Enter..."
                    className="flex-1 min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] placeholder-[var(--ink-faint)]"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleAddTag(tagInput)}
                    disabled={!tagInput.trim()}
                  >
                    Add
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  {POPULAR_SUGGESTIONS.map((sug) => {
                    const isAdded = selectedTags.some((t) => t.toLowerCase() === sug.toLowerCase())
                    return (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => handleAddTag(sug)}
                        disabled={isAdded}
                        className={`rounded px-1.5 py-0.5 text-[10.5px] transition-colors cursor-pointer ${
                          isAdded
                            ? 'opacity-40 cursor-default'
                            : 'bg-[var(--bg-subtle)] hover:bg-[var(--border-subtle)] text-[var(--ink-secondary)]'
                        }`}
                      >
                        +{sug}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Distinct Tinted Card for Publishing & Extra Options */}
              <ManuscriptMoreOptionsCard
                subtitle={subtitle}
                onSubtitleChange={setSubtitle}
                language={language}
                onLanguageChange={setLanguage}
                status={status}
                onStatusChange={setStatus}
                visibility={visibility}
                onVisibilityChange={setVisibility}
                isMature={isMature}
                onIsMatureChange={setIsMature}
                languageOptions={LANGUAGE_OPTIONS}
                statusOptions={STATUS_OPTIONS}
                visibilityOptions={VISIBILITY_OPTIONS}
              />
            </div>

            {/* Cover Uploader (Generous portrait size; default cover cannot be removed) */}
            <aside className="order-2 lg:order-1 w-56 sm:w-64 lg:w-72 mx-auto lg:mx-0 shrink-0 lg:sticky lg:top-20 space-y-2">
              <CloudinaryImageUpload
                label="Cover"
                currentImageUrl={cover}
                coverMaxWidthClass="max-w-[230px] sm:max-w-[280px]"
                deferUpload={true}
                allowRemove={!isDefaultCover}
                onFileSelected={(file, previewUrl) => {
                  setPendingCoverFile(file)
                  setCover(previewUrl)
                }}
                onImageUploaded={(url) => {
                  // Library image URL selected — do not queue for re-upload
                  setPendingCoverFile(null)
                  setCover(url)
                }}
                onImageRemoved={() => {
                  if (isDefaultCover) return
                  setPendingCoverFile(null)
                  setCover(defaultBookCover)
                  showToast('Custom cover removed — default cover active.')
                }}
                folder="covers"
                recommendedDimensions="512 × 763 px"
                aspectRatioHint="Portrait"
                maxSizeMb={10}
                allowPlatformPicker={true}
              />
            </aside>
          </div>

          {/* Clean Action Footer */}
          <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <span className="text-xs text-[var(--ink-muted)]">
              {!isReady
                ? `Add ${missingFields.join(', ')} to continue.`
                : 'Starts safely as a Private Draft.'}
            </span>

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={!hasUnsavedChanges || isSubmitting}
                onClick={() => {
                  flushDraftState()
                  showToast('Form reset.')
                }}
                leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                className="w-full sm:w-auto h-9 text-xs"
              >
                Reset
              </Button>

              <Link to="/write" className="no-underline block w-full sm:w-auto shrink-0">
                <Button type="button" variant="outline" size="sm" className="w-full sm:w-auto h-9 text-xs">
                  Cancel
                </Button>
              </Link>

              <Button
                type="submit"
                variant="primary"
                size="sm"
                isLoading={isSubmitting}
                disabled={!title.trim() || !category.trim() || !genre.trim() || !description.trim() || isSubmitting}
                className="w-full sm:w-auto min-h-9 h-auto py-2 px-4 text-xs sm:text-sm whitespace-normal sm:whitespace-nowrap text-center shrink-0"
              >
                <span>Bind Manuscript &amp; Begin Chapter 1</span>
              </Button>
            </div>
          </div>
        </form>
      </div>

      {/* Unsaved Changes Confirmation Modal */}
      <Modal
        isOpen={navBlocker.status === 'blocked'}
        onClose={() => navBlocker.reset?.()}
        title="Discard unsaved manuscript?"
        description="If you go back now, all entered details and your selected cover image will be lost."
        size="sm"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => navBlocker.reset?.()}
            >
              Keep Editing
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={() => {
                flushDraftState()
                navBlocker.proceed?.()
              }}
            >
              Discard &amp; Go Back
            </Button>
          </div>
        }
      >
        <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
          Nothing has been saved or uploaded yet. Leaving this page will clear your current draft inputs.
        </p>
      </Modal>
    </div>
  )
}
