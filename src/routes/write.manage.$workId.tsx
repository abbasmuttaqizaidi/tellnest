import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import { useState, useMemo, useEffect, useRef } from 'react'
import { useUser } from '@clerk/react'
import { AnimatePresence, motion } from 'motion/react'
import { useApp } from '../context/AppContext'
import { clearClientStoryCache } from '../lib/storyClientCache'
import EmptyState from '../components/EmptyState'
import { FilterDisclosure } from '../design-system/FilterDisclosure'
import { AnimatedSearch } from '../design-system/AnimatedSearch'
import { Button } from '../design-system/Button'
import { DropdownSelect, type SelectOption } from '../design-system/DropdownSelect'
import { Combobox, type ComboboxOption } from '../design-system/Combobox'
import {
  ArrowLeft,
  PenLine,
  Plus,
  ChevronDown,
  Eye,
  MoreVertical,
  CheckCircle2,
  Clock,
  ArrowUpDown,
  ExternalLink,
  Layers,
  Edit3,
  FolderPlus,
  Trash2,
  Info,
  Globe,
  Lock,
  Archive,
  FileText,
  Camera,
  Search,
  Image as ImageIcon,
  X,
  Sparkles,
  AlertTriangle,
  Trophy,
  ArrowRight,
  RotateCcw,
  Maximize2,
  Minimize2,
} from 'lucide-react'
import { CompactContestBanner } from '../components/CompactContestBanner'
import { PromoteStoryModal } from '../components/PromoteStoryModal'
import { ProtectedRoute } from '../components/ProtectedRoute'
import { generateMeta } from '../lib/seo'
import { getWorkSlug } from '../data/mockData'
import { CloudinaryImageUpload } from '../components/CloudinaryImageUpload'
import { uploadToCloudinary } from '../lib/cloudinary'
import {
  useManuscriptSnapshotStore,
  buildManuscriptSnapshot,
  areManuscriptSnapshotsEqual,
} from '../lib/writer/manuscriptSnapshotStore'
import { WorkHealthProgressBar } from '../components/studio/WorkHealthProgressBar'
import { ManuscriptMoreOptionsCard } from '../components/studio/ManuscriptMoreOptionsCard'
import { MobileScreenSuggestionBanner } from '../components/studio/MobileScreenSuggestionBanner'
import defaultBookCover from '../assets/default-book-cover.webp'
import { FormattedSynopsis } from '../components/FormattedSynopsis'
import { extractLoreEntities } from '../lib/lore/loreParser'
import { StoryLoreModal } from '../components/studio/StoryLoreModal'
import { useScrollLock } from '../lib/scrollLock'
import {
  getWriterWorkDetailsServerFn,
  saveWriterChapterServerFn,
  createWriterChapterServerFn,
  createWriterActServerFn,
  updateWriterActServerFn,
  deleteWriterActServerFn,
  deleteWriterChapterServerFn,
  deleteWriterWorkServerFn,
  updateWriterWorkPublicationServerFn,
  updateWriterWorkCoverServerFn,
  updateWriterWorkMetadataServerFn,
} from '../server/writer'
import { getPublicWorkServerFn } from '../server/works'
import { formatViewCount, formatHeartCount } from '../lib/utils'
import { MIN_SYNOPSIS_WORDS, countSynopsisWords, evaluateStoryHealth } from '../lib/storyHealth'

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
  { id: 'Ongoing', label: 'Ongoing (Serialized)' },
  { id: 'Completed', label: 'Completed Work' },
]

const VISIBILITY_OPTIONS: SelectOption[] = [
  { id: 'Draft', label: 'Private Draft' },
  { id: 'Public', label: 'Public Discovery' },
  { id: 'Unlisted', label: 'Unlisted' },
]

const CHAPTER_STATUS_OPTIONS: SelectOption[] = [
  { id: 'published', label: 'Ch. Published' },
  { id: 'draft', label: 'Ch. Draft' },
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

export const Route = createFileRoute('/write/manage/$workId')({
  staleTime: 0,
  shouldReload: true,
  loader: async ({ params }) => {
    try {
      const dbWork = await getWriterWorkDetailsServerFn({ data: { workId: params.workId } })
      if (dbWork) return { work: dbWork }
    } catch (e) {
      console.warn('[Route /write/manage/$workId] Loader DB writer lookup error:', e)
    }

    try {
      const publicDbWork = await getPublicWorkServerFn({ data: params.workId })
      if (publicDbWork) return { work: publicDbWork }
    } catch (e) {}

    return { work: null }
  },
  head: () =>
    generateMeta({
      title: 'Manage Manuscript',
      noindex: true,
    }),
  component: () => (
    <ProtectedRoute
      title="Manuscript Management & Folio Index"
      description="Sign in to organize chapters, update publishing status, and configure manuscript metadata."
      featureBadge="Work Management"
    >
      <WorkManagementPage />
    </ProtectedRoute>
  ),
})

function normalizeChapter(ch: any) {
  if (!ch) return ch
  return {
    ...ch,
    id: ch.id,
    number: Number(ch.number ?? ch.chapter_number ?? 1),
    title: ch.title || 'Untitled Chapter',
    subtitle: ch.subtitle || '',
    status: (ch.status === 'published' ? 'published' : 'draft') as 'published' | 'draft',
    wordCount: Number(ch.wordCount ?? ch.word_count ?? 0),
    readTimeMinutes: Number(ch.readTimeMinutes ?? ch.reading_time_minutes ?? 1),
    content: ch.content || '',
    publishedAt: ch.publishedAt || (ch.published_at ? new Date(ch.published_at).toLocaleDateString() : undefined),
    actId: ch.actId || ch.act_id || undefined,
    actNumber: ch.actNumber || (ch.act_number ? Number(ch.act_number) : undefined),
    updatedAt: ch.updatedAt || ch.updated_at || undefined,
  }
}

function normalizeAct(act: any) {
  if (!act) return act
  return {
    ...act,
    id: act.id,
    workId: act.workId || act.work_id,
    number: Number(act.number ?? act.act_number ?? 1),
    title: act.title || `Act ${act.act_number || 1}`,
    slug: act.slug || '',
    description: act.description || '',
    status: act.status || 'published',
    viewCount: Number(act.viewCount ?? act.view_count ?? 0),
  }
}

function WorkManagementPage() {
  const { workId } = Route.useParams()
  const loaderData = Route.useLoaderData()
  const {
    categories,
    genres,
    getWorkById,
    allWorks,
    addNewChapter,
    showToast,
    reloadWriterWorksFromDb,
    reloadWorksFromDb,
    updateWork,
    updateChapterContent,
  } = useApp()
  const { user } = useUser()
  const navigate = useNavigate()
  const router = useRouter()

  const [isOpeningEditor, setIsOpeningEditor] = useState(false)
  const [syncedWork, setSyncedWork] = useState<any | null>(null)
  const [isSyncing, setIsSyncing] = useState(false)
  const [isPromoteModalOpen, setIsPromoteModalOpen] = useState(false)
  const storedWorkSnapshot = useManuscriptSnapshotStore((s) =>
    workId ? s.snapshotsByWorkId[workId] : undefined
  )

  const contextWork = getWorkById(workId)
  const work = (loaderData?.work || contextWork) || syncedWork

  // Re-fetch manuscript details if loader returned null during client navigation race
  useEffect(() => {
    if (!loaderData?.work && !syncedWork && workId) {
      setIsSyncing(true)
      getWriterWorkDetailsServerFn({ data: { workId } })
        .then((res) => {
          if (res) setSyncedWork(res)
        })
        .catch(() => {})
        .finally(() => setIsSyncing(false))
    }
  }, [loaderData?.work, syncedWork, workId])

  const isOwner =
    !user?.id ||
    !(work as any)?.author?.clerk_user_id ||
    (work as any).author.clerk_user_id === user.id

  if (!work && isSyncing) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center space-y-3">
        <Clock className="h-6 w-6 animate-spin text-[var(--ink-primary)]" />
        <p className="text-xs text-[var(--ink-muted)]">
          Loading manuscript...
        </p>
      </div>
    )
  }

  if (!work) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center space-y-4">
        <h2 className="text-lg font-serif font-bold text-[var(--ink-primary)]">
          Manuscript Not Found
        </h2>
        <p className="text-xs text-[var(--ink-muted)] max-w-sm">
          The requested manuscript could not be found or is still synchronizing.
        </p>
        <Link
          to="/write"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-black hover:bg-stone-800 text-white dark:bg-white dark:text-black text-xs font-semibold no-underline cursor-pointer"
        >
          Return to Studio
        </Link>
      </div>
    )
  }

  if (!isOwner) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center space-y-4">
        <h2 className="text-lg font-serif font-bold text-[var(--ink-primary)]">
          Access Denied
        </h2>
        <p className="text-xs text-[var(--ink-muted)] max-w-sm">
          You do not have author permissions to manage this manuscript.
        </p>
        <Link
          to="/write"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-black hover:bg-stone-800 text-white dark:bg-white dark:text-black text-xs font-semibold no-underline cursor-pointer"
        >
          Return to Studio
        </Link>
      </div>
    )
  }
  return (
    <WorkManagementContent
      key={work.id}
      workId={workId}
      work={work}
      loaderData={loaderData}
      categories={categories}
      genres={genres}
      allWorks={allWorks}
      addNewChapter={addNewChapter}
      showToast={showToast}
      reloadWriterWorksFromDb={reloadWriterWorksFromDb}
      reloadWorksFromDb={reloadWorksFromDb}
      updateWork={updateWork}
      updateChapterContent={updateChapterContent}
      user={user}
      navigate={navigate}
      router={router}
      isOpeningEditor={isOpeningEditor}
      setIsOpeningEditor={setIsOpeningEditor}
      isPromoteModalOpen={isPromoteModalOpen}
      setIsPromoteModalOpen={setIsPromoteModalOpen}
      storedWorkSnapshot={storedWorkSnapshot}
    />
  )
}

function WorkManagementContent({
  workId,
  work,
  loaderData,
  categories,
  genres,
  allWorks,
  addNewChapter,
  showToast,
  reloadWriterWorksFromDb,
  reloadWorksFromDb,
  updateWork,
  updateChapterContent,
  user,
  navigate,
  router,
  isOpeningEditor,
  setIsOpeningEditor,
  isPromoteModalOpen,
  setIsPromoteModalOpen,
  storedWorkSnapshot,
}: {
  workId: string
  work: any
  loaderData: any
  categories: any[]
  genres: any[]
  allWorks: any[]
  addNewChapter: any
  showToast: any
  reloadWriterWorksFromDb: any
  reloadWorksFromDb: any
  updateWork: any
  updateChapterContent: any
  user: any
  navigate: any
  router: any
  isOpeningEditor: boolean
  setIsOpeningEditor: (v: boolean) => void
  isPromoteModalOpen: boolean
  setIsPromoteModalOpen: (v: boolean) => void
  storedWorkSnapshot: any
}) {
  const isContestLocked = Boolean((work as any)?.isContestLocked)
  const contestTitle = ((work as any)?.contestTitle as string) || 'Writing Contest'

  // Edit Story / Manuscript Metadata Modal State
  type StoryHealthSectionKey = 'cover' | 'synopsis' | 'category' | 'genre' | 'tags'
  const [editStoryModalOpen, setEditStoryModalOpen] = useState(false)
  const [editDrawerHeightPct, setEditDrawerHeightPct] = useState<number>(80)
  const [isResizingDrawer, setIsResizingDrawer] = useState(false)
  const drawerResizeRef = useRef<{
    pointerId: number | null
    startY: number
    startHeightPct: number
  }>({ pointerId: null, startY: 0, startHeightPct: 80 })
  const [pendingEditScrollSection, setPendingEditScrollSection] = useState<StoryHealthSectionKey | null>(null)
  const [highlightedEditSection, setHighlightedEditSection] = useState<StoryHealthSectionKey | null>(null)
  const editSectionRefs = useRef<Record<StoryHealthSectionKey, HTMLDivElement | null>>({
    cover: null,
    synopsis: null,
    category: null,
    genre: null,
    tags: null,
  })
  const [loreBibleModalOpen, setLoreBibleModalOpen] = useState(false)
  const [activeLoreChapter, setActiveLoreChapter] = useState<any | null>(null)
  const [editTitle, setEditTitle] = useState(work?.title || '')
  const [editSubtitle, setEditSubtitle] = useState(work?.subtitle || '')
  const [editDescription, setEditDescription] = useState(work?.synopsis || work?.description || '')
  const [editCategory, setEditCategory] = useState(work?.category || '')
  const [editGenre, setEditGenre] = useState(work?.genre || '')
  const [editCover, setEditCover] = useState<string>(work?.cover || defaultBookCover)
  const [pendingEditCoverFile, setPendingEditCoverFile] = useState<File | null>(null)
  const [editTags, setEditTags] = useState<string[]>(Array.isArray(work?.tags) ? work.tags : [])
  const [editTagInput, setEditTagInput] = useState('')
  const [editLanguage, setEditLanguage] = useState(work?.language || 'English')
  const [editStatus, setEditStatus] = useState<'Ongoing' | 'Completed'>(
    work?.status === 'Completed' ? 'Completed' : 'Ongoing'
  )
  const [editVisibility, setEditVisibility] = useState<'Public' | 'Unlisted' | 'Draft'>(
    work?.visibility || 'Draft'
  )
  const [editIsMature, setEditIsMature] = useState<boolean>(!!work?.isMature)
  const [isSavingMetadata, setIsSavingMetadata] = useState(false)
  const [liveMeta, setLiveMeta] = useState(() => ({
    synopsis: work?.synopsis || work?.description || '',
    category: work?.category || '',
    genre: work?.genre || '',
    tags: Array.isArray(work?.tags) ? work.tags : [],
    hasCustomCover: (work as any)?.hasCustomCover as boolean | undefined,
  }))

  const closeEditStoryModal = () => {
    if (editCover.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(editCover)
      } catch {}
    }
    setPendingEditCoverFile(null)
    setEditStoryModalOpen(false)
  }

  const getEffectiveSavedSnapshot = () => {
    const inStore = useManuscriptSnapshotStore.getState().getWorkSnapshot(work.id)
    if (inStore) return inStore
    const seeded = buildManuscriptSnapshot(
      {
        ...work,
        synopsis: liveMeta.synopsis || work?.synopsis || work?.description || '',
        category: liveMeta.category || work?.category || '',
        genre: liveMeta.genre || work?.genre || '',
        tags: Array.isArray(liveMeta.tags) ? liveMeta.tags : work?.tags || [],
        cover: coverUrl || work?.cover || defaultBookCover,
      },
      defaultBookCover
    )
    useManuscriptSnapshotStore.getState().setWorkSnapshot(work.id, seeded)
    return seeded
  }

  const applySnapshotToEditForm = (snapshot: ReturnType<typeof buildManuscriptSnapshot>) => {
    if (editCover.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(editCover)
      } catch {}
    }
    setPendingEditCoverFile(null)
    setEditTitle(snapshot.title)
    setEditSubtitle(snapshot.subtitle)
    setEditDescription(snapshot.description)
    setEditCategory(snapshot.category)
    setEditGenre(snapshot.genre)
    setEditCover(snapshot.cover || defaultBookCover)
    setEditTags([...snapshot.tags])
    setEditTagInput('')
    setEditLanguage(snapshot.language || 'English')
    setEditStatus(snapshot.status)
    setEditVisibility(snapshot.visibility)
    setEditIsMature(snapshot.isMature)
  }

  const openEditStoryModal = (scrollToSection?: StoryHealthSectionKey) => {
    if (isContestLocked) {
      showToast(
        `Cannot modify details: "${work?.title}" is entered into ${contestTitle}. Contest manuscripts are permanently locked from modifications.`,
        'error'
      )
      return
    }
    // Always populate directly from Redux/Zustand snapshot store (zero DB re-fetch)
    const snapshot = getEffectiveSavedSnapshot()
    applySnapshotToEditForm(snapshot)
    setEditDrawerHeightPct(80)
    setPendingEditScrollSection(typeof scrollToSection === 'string' ? scrollToSection : null)
    setEditStoryModalOpen(true)
  }

  const handleDrawerResizeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {}
    drawerResizeRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startHeightPct: editDrawerHeightPct,
    }
    setIsResizingDrawer(true)
  }

  const handleDrawerResizeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = drawerResizeRef.current
    if (state.pointerId !== e.pointerId || typeof window === 'undefined') return
    const vh = Math.max(window.innerHeight || 800, 320)
    const deltaPct = ((state.startY - e.clientY) / vh) * 100
    const nextPct = Math.min(98, Math.max(45, Math.round(state.startHeightPct + deltaPct)))
    setEditDrawerHeightPct(nextPct)
  }

  const handleDrawerResizeEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = drawerResizeRef.current
    if (state.pointerId !== e.pointerId) return
    drawerResizeRef.current.pointerId = null
    setIsResizingDrawer(false)
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    } catch {}
  }

  const handleResetEditDetails = () => {
    const snapshot = getEffectiveSavedSnapshot()
    applySnapshotToEditForm(snapshot)
    showToast('Reset to last saved manuscript details.')
  }

  useEffect(() => {
    if (!editStoryModalOpen || !pendingEditScrollSection) return
    const sectionKey = pendingEditScrollSection
    let highlightTimer: number | undefined
    const scrollTimer = window.setTimeout(() => {
      const target = editSectionRefs.current[sectionKey]
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' })
        setHighlightedEditSection(sectionKey)
        const focusable = target.querySelector<HTMLElement>('textarea, input')
        if (focusable) {
          focusable.focus({ preventScroll: true })
        }
        highlightTimer = window.setTimeout(() => {
          setHighlightedEditSection((prev) => (prev === sectionKey ? null : prev))
        }, 1600)
      }
      setPendingEditScrollSection(null)
    }, 60)

    return () => {
      window.clearTimeout(scrollTimer)
      if (highlightTimer) window.clearTimeout(highlightTimer)
    }
  }, [editStoryModalOpen, pendingEditScrollSection])

  const categoryOptions: ComboboxOption[] = useMemo(() => {
    return [...categories]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((cat) => ({
        id: cat.name,
        label: cat.name,
        description: cat.description,
      }))
  }, [categories])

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

  const handleEditCategoryChange = (val: string) => {
    setEditCategory(val)
    if (val.toLowerCase().includes('religion')) {
      const match = genres.find(
        (g) => g.name.toLowerCase().includes('faith') || g.slug === 'faith-spirituality'
      )
      if (match) {
        setEditGenre(match.name)
      } else {
        setEditGenre('Faith & Spirituality')
      }
    }
  }

  const handleEditGenreChange = (val: string) => {
    setEditGenre(val)
    if (val.toLowerCase().includes('faith')) {
      const match = categories.find(
        (c) => c.name.toLowerCase().includes('religion') || c.slug === 'religion-spirituality'
      )
      if (match) {
        setEditCategory(match.name)
      } else {
        setEditCategory('Religion & Spirituality')
      }
    }
  }

  const handleAddEditTag = (tagToAdd: string) => {
    const clean = tagToAdd.trim().replace(/^[#,\s]+|[,\s]+$/g, '')
    if (clean && !editTags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setEditTags([...editTags, clean])
    }
    setEditTagInput('')
  }

  const handleRemoveEditTag = (tagToRemove: string) => {
    setEditTags(editTags.filter((t) => t !== tagToRemove))
  }

  const handleKeyDownEditTag = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      handleAddEditTag(editTagInput)
    }
  }

  const handleSaveStoryDetails = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (isContestLocked) {
      showToast(
        `Cannot modify details: "${work.title}" has been entered into ${contestTitle}. Contest manuscripts are permanently locked against modifications.`,
        'error'
      )
      return
    }
    if (!editTitle.trim()) {
      showToast('Manuscript title cannot be empty')
      return
    }
    if (!editCategory.trim()) {
      showToast('Please select a category')
      return
    }
    if (!editGenre.trim()) {
      showToast('Please select a primary genre')
      return
    }
    if (!work?.id) return

    try {
      setIsSavingMetadata(true)
      const isDefaultCover = !editCover || editCover === defaultBookCover || editCover.includes('default-book-cover')
      let targetCover = isDefaultCover ? '' : editCover.trim()

      if (!isDefaultCover && pendingEditCoverFile && editCover.startsWith('blob:')) {
        const uploaded = await uploadToCloudinary(pendingEditCoverFile, 'covers')
        targetCover = uploaded.secure_url
        try {
          URL.revokeObjectURL(editCover)
        } catch {}
      }

      await updateWriterWorkMetadataServerFn({
        data: {
          workId: work.id,
          clerkUserId: user?.id,
          title: editTitle.trim(),
          subtitle: editSubtitle.trim() || undefined,
          description: editDescription.trim() || undefined,
          categoryName: editCategory,
          genreName: editGenre,
          cover: targetCover,
          tags: editTags,
          language: editLanguage,
          status: editStatus,
          visibility: editVisibility,
          isMature: editIsMature,
        },
      })

      const resolvedCover = targetCover || defaultBookCover

      // Update local work object references
      work.title = editTitle.trim()
      work.subtitle = editSubtitle.trim()
      work.synopsis = editDescription.trim()
      work.description = editDescription.trim()
      work.fullDescription = editDescription.trim()
      work.category = editCategory
      work.genre = editGenre
      work.tags = [...editTags]
      work.language = editLanguage
      work.status = editStatus
      work.visibility = editVisibility
      work.isMature = editIsMature
      work.cover = resolvedCover
      setCoverUrl(resolvedCover)
      setWorkStatus(editStatus)
      setVisibility(editVisibility)
      setLiveMeta({
        synopsis: editDescription.trim(),
        category: editCategory.trim(),
        genre: editGenre.trim(),
        tags: [...editTags],
        hasCustomCover: !isDefaultCover,
      })

      // Sync global snapshot store with newly saved DB state
      useManuscriptSnapshotStore.getState().setWorkSnapshot(
        work.id,
        buildManuscriptSnapshot(
          {
            id: work.id,
            title: editTitle.trim(),
            subtitle: editSubtitle.trim(),
            synopsis: editDescription.trim(),
            category: editCategory.trim(),
            genre: editGenre.trim(),
            cover: resolvedCover,
            tags: editTags,
            language: editLanguage,
            status: editStatus,
            visibility: editVisibility,
            isMature: editIsMature,
          },
          defaultBookCover
        )
      )

      // Sync AppContext state
      updateWork(work.id, {
        title: editTitle.trim(),
        subtitle: editSubtitle.trim(),
        synopsis: editDescription.trim(),
        fullDescription: editDescription.trim(),
        category: editCategory,
        genre: editGenre,
        tags: editTags,
        language: editLanguage,
        status: editStatus,
        visibility: editVisibility,
        isMature: editIsMature,
        cover: resolvedCover,
      })

      await reloadWriterWorksFromDb?.()

      setPendingEditCoverFile(null)
      showToast('Manuscript details updated successfully!')
      setEditStoryModalOpen(false)
      router.invalidate()
    } catch (err: any) {
      console.error('[handleSaveStoryDetails] Error:', err)
      showToast(err?.message || 'Failed to update manuscript details')
    } finally {
      setIsSavingMetadata(false)
    }
  }

  const preloadEditor = () => {
    if (work?.id) {
      router.preloadRoute({
        to: '/write/editor/$workId/$chapterId',
        params: { workId: work.id, chapterId: 'new' },
      }).catch(() => {})
    }
  }
  const [chapters, setChapters] = useState<any[]>(() => (work?.chapters || []).map(normalizeChapter))
  const [acts, setActs] = useState<any[]>(() => (work?.acts || []).map(normalizeAct))
  const [liveMetrics, setLiveMetrics] = useState(() => ({
    impressionCount: Number((work as any)?.impressionCount ?? (work as any)?.impression_count ?? 0),
    likeCount: Number((work as any)?.likeCount ?? (work as any)?.like_count ?? 0),
    totalReads: (work as any)?.totalReads ?? (work as any)?.view_count ?? 0,
    totalSaves: Number((work as any)?.totalSaves ?? (work as any)?.save_count ?? 0),
  }))
  const [chapterFilter, setChapterFilter] = useState<string>('all')
  const [chapterSort, setChapterSort] = useState<string>('number')
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [viewMode, setViewMode] = useState<'grouped' | 'flat'>('grouped')

  // Publication & Visibility State
  const [publicationStatus, setPublicationStatus] = useState<'Published' | 'Draft' | 'Archived'>(
    work?.publicationStatus || (work?.visibility === 'Public' ? 'Published' : 'Draft')
  )
  const [visibility, setVisibility] = useState<'Public' | 'Unlisted' | 'Draft'>(
    work?.visibility || 'Draft'
  )
  const [workStatus, setWorkStatus] = useState<'Ongoing' | 'Completed'>(
    work?.status === 'Completed' ? 'Completed' : 'Ongoing'
  )

  const isStoryPublished = publicationStatus === 'Published'
  const chapterStatusOptions: SelectOption[] = CHAPTER_STATUS_OPTIONS.map((opt) =>
    opt.id === 'published' && !isStoryPublished
      ? { ...opt, disabled: true, description: 'Publish entire story first' }
      : opt
  )

  // Publication Modal State
  const [pubModalOpen, setPubModalOpen] = useState(false)
  const [modalPubStatus, setModalPubStatus] = useState<'Published' | 'Draft' | 'Archived'>(publicationStatus)
  const [modalVisibility, setModalVisibility] = useState<'Public' | 'Unlisted' | 'Draft'>(visibility)
  const [modalStatus, setModalStatus] = useState<'Ongoing' | 'Completed'>(workStatus)
  const [isUpdatingPub, setIsUpdatingPub] = useState(false)

  // Chapter Creation Modal State
  const [newChapterModalOpen, setNewChapterModalOpen] = useState(false)
  const [newChapterTitle, setNewChapterTitle] = useState('')
  const [targetActId, setTargetActId] = useState<string>('')

  // Act Modal State
  const [actModalOpen, setActModalOpen] = useState(false)
  const [editingAct, setEditingAct] = useState<any | null>(null)
  const [actTitle, setActTitle] = useState('')
  const [actDescription, setActDescription] = useState('')
  const [assignMode, setAssignMode] = useState<'all' | 'unassigned' | 'none'>('all')

  // Cover Image State & Modal
  const [coverUrl, setCoverUrl] = useState<string>(work?.cover || '')
  const [coverModalOpen, setCoverModalOpen] = useState(false)
  const [isSavingCover, setIsSavingCover] = useState(false)

  // Add Button Dropdown State (+ Chapter / + Act)
  const [addDropdownOpen, setAddDropdownOpen] = useState(false)
  const addDropdownRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (addDropdownRef.current && !addDropdownRef.current.contains(e.target as Node)) {
        setAddDropdownOpen(false)
      }
    }
    if (addDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [addDropdownOpen])

  // Manuscript More Options Dropdown State (3-dots: Edit Details, Visibility, Lore Bible, Delete)
  const [moreMenuOpen, setMoreMenuOpen] = useState(false)
  const moreMenuRef = useRef<HTMLDivElement | null>(null)
  const [healthPopoverOpen, setHealthPopoverOpen] = useState(false)
  const healthPopoverRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false)
      }
      if (healthPopoverRef.current && !healthPopoverRef.current.contains(e.target as Node)) {
        setHealthPopoverOpen(false)
      }
    }
    if (moreMenuOpen || healthPopoverOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [moreMenuOpen, healthPopoverOpen])

  // Act 3-dots Menu & Delete Confirmation State
  const [openActMenuId, setOpenActMenuId] = useState<string | null>(null)
  const [deleteActTarget, setDeleteActTarget] = useState<{ id: string; title: string; chapterCount: number } | null>(null)
  const [isDeletingAct, setIsDeletingAct] = useState(false)

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      if (!target?.closest('.act-menu-container')) {
        setOpenActMenuId(null)
      }
    }
    if (openActMenuId) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [openActMenuId])

  // Always refresh latest manuscript state directly from DB on mount/return
  useEffect(() => {
    setIsOpeningEditor(false)
    let isMounted = true
    getWriterWorkDetailsServerFn({ data: { workId } })
      .then((freshWork) => {
        if (isMounted && freshWork) {
          if (Array.isArray(freshWork.chapters)) setChapters(freshWork.chapters.map(normalizeChapter))
          if (Array.isArray(freshWork.acts)) setActs(freshWork.acts.map(normalizeAct))
          if (freshWork.publicationStatus) setPublicationStatus(freshWork.publicationStatus)
          if (freshWork.visibility) setVisibility(freshWork.visibility)
          if (freshWork.status) setWorkStatus(freshWork.status)
          if (freshWork.cover) setCoverUrl(freshWork.cover)
          setLiveMetrics({
            impressionCount: Number((freshWork as any).impressionCount ?? 0),
            likeCount: Number((freshWork as any).likeCount ?? 0),
            totalReads: freshWork.totalReads ?? 0,
            totalSaves: Number(freshWork.totalSaves ?? 0),
          })
          setLiveMeta({
            synopsis: freshWork.synopsis || '',
            category: freshWork.category || '',
            genre: freshWork.genre || '',
            tags: Array.isArray(freshWork.tags) ? freshWork.tags : [],
            hasCustomCover: (freshWork as any).hasCustomCover,
          })
          // Sync Redux/Zustand store with latest DB record
          useManuscriptSnapshotStore.getState().setWorkSnapshot(
            freshWork.id || workId,
            buildManuscriptSnapshot(freshWork, defaultBookCover)
          )
          if (work) {
            if (freshWork.title) work.title = freshWork.title
            if (freshWork.subtitle !== undefined) work.subtitle = freshWork.subtitle
            if (freshWork.synopsis !== undefined) {
              work.synopsis = freshWork.synopsis
              work.description = freshWork.synopsis
            }
            work.category = freshWork.category || ''
            work.genre = freshWork.genre || ''
            work.tags = Array.isArray(freshWork.tags) ? freshWork.tags : []
            if (freshWork.language) work.language = freshWork.language
            if (freshWork.isMature !== undefined) work.isMature = freshWork.isMature
            ;(work as any).impressionCount = Number((freshWork as any).impressionCount ?? 0)
            ;(work as any).likeCount = Number((freshWork as any).likeCount ?? 0)
            work.totalReads = freshWork.totalReads ?? work.totalReads
            work.totalSaves = Number(freshWork.totalSaves ?? work.totalSaves ?? 0)
          }
        }
      })
      .catch((err) => {
        console.warn('[WorkManagementPage] Fresh work lookup error:', err)
      })
    return () => {
      isMounted = false
    }
  }, [workId])

  const handleSaveNewCover = async (newUrl: string) => {
    try {
      setIsSavingCover(true)
      setCoverUrl(newUrl)
      if (work) work.cover = newUrl
      setLiveMeta((prev) => ({
        ...prev,
        hasCustomCover: Boolean(newUrl?.trim()) && !newUrl.includes('default-book-cover'),
      }))
      await updateWriterWorkCoverServerFn({
        data: {
          workId: work.id,
          coverImageUrl: newUrl,
        },
      })
      useManuscriptSnapshotStore.getState().patchWorkSnapshot(work.id, {
        cover: newUrl || defaultBookCover,
      })
      await reloadWriterWorksFromDb?.()
      showToast('Manuscript cover image updated!')
      setCoverModalOpen(false)
    } catch (err: any) {
      console.error('[handleSaveNewCover] Error:', err)
      showToast(err?.message || 'Failed to update cover image')
    } finally {
      setIsSavingCover(false)
    }
  }

  // Sync chapters and acts strictly from loaderData?.work from PostgreSQL
  useEffect(() => {
    if (loaderData?.work?.chapters) {
      setChapters(loaderData.work.chapters.map(normalizeChapter))
    }
    if (loaderData?.work?.acts) {
      setActs(loaderData.work.acts.map(normalizeAct))
    }
  }, [loaderData?.work])

  const openPubModal = (presetPubStatus?: 'Published' | 'Draft' | 'Archived') => {
    if (isContestLocked) {
      showToast(`Visibility is locked for contest participants: "${work.title}" must remain published.`, 'info')
      return
    }
    const nextPub = presetPubStatus ?? publicationStatus
    setModalPubStatus(nextPub)
    setModalVisibility(
      nextPub === 'Published' && visibility === 'Draft'
        ? 'Public'
        : nextPub !== 'Published'
          ? 'Draft'
          : visibility
    )
    setModalStatus(workStatus)
    setPubModalOpen(true)
  }

  const ensureFirstChapterPublishedIfNeeded = async (): Promise<{
    ready: boolean
    publishChapterId?: string
  }> => {
    if (publishedChaptersCount > 0) return { ready: true }
    if (chapters.length === 0) {
      showToast('Please add at least 1 chapter before publishing your story.')
      return { ready: false }
    }
    const sorted = [...chapters].sort((a, b) => (a.number || 0) - (b.number || 0))
    const firstCh = sorted[0]
    if (!firstCh?.id) return { ready: false }

    // Story + Chapter 1 publish atomically via updateWriterWorkPublicationServerFn({ publishChapterId })
    // because individual chapters cannot be published before the entire story is published.
    return { ready: true, publishChapterId: firstCh.id }
  }

  const handleSavePublication = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (modalPubStatus === 'Published' && chapters.length === 0) {
      showToast('Please add at least 1 chapter before publishing your story.')
      return
    }
    try {
      setIsUpdatingPub(true)
      const didAutoPublishChapter = modalPubStatus === 'Published' && publishedChaptersCount === 0
      let publishChapterId: string | undefined
      if (modalPubStatus === 'Published') {
        const prep = await ensureFirstChapterPublishedIfNeeded()
        if (!prep.ready) return
        publishChapterId = prep.publishChapterId
      }
      const res = await updateWriterWorkPublicationServerFn({
        data: {
          workId: work.id,
          publicationStatus: modalPubStatus.toLowerCase() as any,
          visibility: modalVisibility.toLowerCase() as any,
          status: modalStatus.toLowerCase() as any,
          ...(publishChapterId ? { publishChapterId } : {}),
        },
      })

      if (res.success) {
        const newPubStatus = (res.publicationStatus === 'published' ? 'Published' : res.publicationStatus === 'archived' ? 'Archived' : 'Draft')
        const newVis = (res.visibility === 'public' ? 'Public' : res.visibility === 'draft' ? 'Draft' : 'Unlisted')
        const newStat = res.status === 'completed' ? 'Completed' : 'Ongoing'

        setPublicationStatus(newPubStatus)
        setVisibility(newVis)
        setWorkStatus(newStat)

        if (newPubStatus !== 'Published') {
          setChapters((prev) => prev.map((c) => ({ ...c, status: 'draft' })))
          chapters.forEach((c) => {
            if (c.status === 'published') {
              updateChapterContent(
                work.id,
                c.id,
                c.title || 'Chapter',
                c.content || '',
                'draft',
                c.bannerImage
              )
            }
          })
        } else if (publishChapterId) {
          const targetCh = chapters.find((c) => c.id === publishChapterId)
          setChapters((prev) =>
            prev.map((c) => (c.id === publishChapterId ? { ...c, status: 'published' } : c))
          )
          if (targetCh) {
            updateChapterContent(
              work.id,
              targetCh.id,
              targetCh.title || 'Chapter 1',
              targetCh.content || '',
              'published',
              targetCh.bannerImage
            )
          }
        }

        if (work) {
          work.publicationStatus = newPubStatus
          work.visibility = newVis
          work.status = newStat
          useManuscriptSnapshotStore.getState().patchWorkSnapshot(work.id, {
            status: newStat,
            visibility: newVis,
          })
        }

        clearClientStoryCache(work.id)
        if (work.slug) clearClientStoryCache(work.slug)
        await Promise.all([
          reloadWriterWorksFromDb?.(),
          reloadWorksFromDb?.({ force: true }),
        ])
        await router.invalidate()

        showToast(
          didAutoPublishChapter
            ? `Published Chapter 1 and your story (${newVis})! Readers can now discover it.`
            : newPubStatus !== 'Published'
            ? `Story unpublished (${newPubStatus}) — all chapters reverted to Draft.`
            : `Manuscript is now ${newPubStatus} (${newVis})!`
        )
        setPubModalOpen(false)
      }
    } catch (err: any) {
      console.error('[handleSavePublication] Error:', err)
      showToast(err?.message || 'Failed to update publication settings')
    } finally {
      setIsUpdatingPub(false)
    }
  }

  const openCreateChapterModal = (preselectedActId?: string) => {
    const actToUse = preselectedActId || (acts.length > 0 ? (acts[acts.length - 1]?.id || acts[0]?.id || '') : '')
    setTargetActId(actToUse)
    setNewChapterTitle('')
    setNewChapterModalOpen(true)
  }

  const openCreateActModal = () => {
    setEditingAct(null)
    const existingNums = acts.map((a) => Number(a.number || a.act_number || 0))
    const nextActNum = existingNums.length > 0 ? Math.max(...existingNums) + 1 : 1
    const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][nextActNum - 1] || String(nextActNum)
    setActTitle(`Act ${roman}: `)
    setActDescription('')
    setAssignMode(acts.length === 0 ? 'all' : 'unassigned')
    setActModalOpen(true)
  }

  const openEditActModal = (act: any) => {
    setEditingAct(act)
    setActTitle(act.title)
    setActDescription(act.description || '')
    setActModalOpen(true)
  }

  const handleConfirmDeleteAct = async () => {
    if (!deleteActTarget) return
    if (isContestLocked) {
      showToast(
        `Cannot delete acts: "${work.title}" has been entered into ${contestTitle}. Contest manuscripts are permanently locked against modifications.`,
        'error'
      )
      setDeleteActTarget(null)
      return
    }
    setIsDeletingAct(true)
    const { id: actId, title: actTitle } = deleteActTarget

    try {
      await deleteWriterActServerFn({
        data: {
          workId: work.id,
          actId,
        },
      })
      setActs((prev) => prev.filter((a) => a.id !== actId))
      setChapters((prev) =>
        prev.map((c) =>
          c.actId === actId
            ? { ...c, actId: undefined, actNumber: undefined, actTitle: undefined }
            : c
        )
      )
      if (work) {
        if (Array.isArray(work.acts)) {
          work.acts = work.acts.filter((a: any) => a.id !== actId)
        }
        if (Array.isArray(work.chapters)) {
          work.chapters.forEach((c: any) => {
            if (c.actId === actId || c.act_id === actId) {
              c.actId = undefined
              c.act_id = null
              c.actNumber = undefined
              c.actTitle = undefined
            }
          })
        }
      }
      await reloadWriterWorksFromDb?.().catch(() => {})

      showToast(`Act "${actTitle}" removed`)
      setDeleteActTarget(null)
    } catch (err: any) {
      console.error('[handleConfirmDeleteAct] Error:', err)
      showToast(err?.message || 'Failed to remove act')
    } finally {
      setIsDeletingAct(false)
    }
  }

  const handleSaveAct = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isContestLocked) {
      showToast(
        `Cannot modify acts: "${work.title}" has been entered into ${contestTitle}. Contest manuscripts are permanently locked against modifications.`,
        'error'
      )
      return
    }
    if (!actTitle.trim()) return

    const enteredTitle = actTitle.trim()
    const enteredDesc = actDescription.trim()

    try {
      if (editingAct) {
        await updateWriterActServerFn({
          data: {
            workId: work.id,
            actId: editingAct.id,
            title: enteredTitle,
            description: enteredDesc,
          },
        })
        setActs((prev) =>
          prev.map((a) =>
            a.id === editingAct.id
              ? { ...a, title: enteredTitle, description: enteredDesc }
              : a
          )
        )
        showToast(`Act updated: "${enteredTitle}"`)
      } else {
        const existingNums = acts.map((a) => Number(a.number || a.act_number || 0))
        const nextNum = existingNums.length > 0 ? Math.max(...existingNums) + 1 : 1
        let assignedIds: string[] = []
        if (chapters.length > 0) {
          if (assignMode === 'all') {
            assignedIds = chapters.map((c) => c.id)
          } else if (assignMode === 'unassigned') {
            const unassigned = chapters.filter((c) => !c.actId)
            assignedIds = unassigned.map((c) => c.id)
          }
        }

        const res = await createWriterActServerFn({
          data: {
            workId: work.id,
            title: enteredTitle,
            description: enteredDesc,
            actNumber: nextNum,
            assignedChapterIds: assignedIds,
          },
        })
        if (res?.act) {
          setActs((prev) => [...prev, res.act])
          if (assignedIds.length > 0) {
            setChapters((prev) =>
              prev.map((c) =>
                assignedIds.includes(c.id)
                  ? { ...c, actId: res.act.id, actNumber: res.act.number, actTitle: res.act.title }
                  : c
              )
            )
          }
          await reloadWriterWorksFromDb?.().catch(() => {})
          setViewMode('grouped')
          showToast(`Act created: "${enteredTitle}"`)
        }
      }
      setActModalOpen(false)
      setEditingAct(null)
      setActTitle('')
      setActDescription('')
    } catch (err: any) {
      console.error('[handleSaveAct] Error:', err)
      showToast(err?.message || 'Failed to save act')
    }
  }

  const handleAssignChapterAct = async (chapterId: string, newActId: string | null) => {
    const target = chapters.find((c) => c.id === chapterId)
    if (!target) return
    const targetAct = acts.find((a) => a.id === newActId)

    const prevChapters = [...chapters]

    // Optimistic update
    setChapters((prev) =>
      prev.map((c) =>
        c.id === chapterId
          ? {
              ...c,
              actId: newActId || undefined,
              actNumber: targetAct?.number,
              actTitle: targetAct?.title,
            }
          : c
      )
    )

    try {
      await saveWriterChapterServerFn({
        data: {
          workId: work.id,
          chapterId,
          title: target.title,
          actId: newActId,
        },
      })
      showToast(newActId ? `Chapter moved to ${targetAct?.title || 'Act'}` : 'Chapter unassigned from Act')
    } catch (e: any) {
      console.warn('[handleAssignChapterAct] DB error:', e)
      setChapters(prevChapters)
      showToast(e?.message || 'Failed to move chapter')
    }
  }

  const displayedChapters = useMemo(() => {
    let result = chapters
    if (chapterFilter !== 'all') {
      result = result.filter((c) => c.status === chapterFilter)
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      result = result.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          (c.subtitle && c.subtitle.toLowerCase().includes(q))
      )
    }

    return [...result].sort((a, b) => {
      if (chapterSort === 'wordCount') return (b.wordCount || 0) - (a.wordCount || 0)
      if (chapterSort === 'title') return (a.title || '').localeCompare(b.title || '')
      return (a.number || 0) - (b.number || 0)
    })
  }, [chapters, chapterFilter, chapterSort, searchQuery])

  const handleStartNewChapter = (chosenActId?: string) => {
    if (isContestLocked) {
      showToast(
        `Cannot add chapters: "${work.title}" has been entered into ${contestTitle}. Contest manuscripts are permanently locked against modifications.`,
        'error'
      )
      return
    }
    setIsOpeningEditor(true)
    setAddDropdownOpen(false)
    setOpenActMenuId(null)
    setNewChapterModalOpen(false)
    navigate({
      to: '/write/editor/$workId/$chapterId',
      params: { workId: work.id, chapterId: 'new' },
      search: chosenActId ? { actId: chosenActId } : undefined,
      resetScroll: false,
    })
  }

  const handleCreateChapter = (e: React.FormEvent) => {
    e.preventDefault()
    setNewChapterModalOpen(false)
    handleStartNewChapter(targetActId || undefined)
  }

  const handleDeleteChapter = async (chapterId: string, chapterTitle: string) => {
    if (isContestLocked) {
      showToast(
        `Cannot delete chapters: "${work.title}" has been entered into ${contestTitle}. Contest manuscripts are permanently locked against modifications.`,
        'error'
      )
      return
    }
    if (
      !window.confirm(
        `Are you sure you want to delete "${chapterTitle}"? This cannot be undone.`
      )
    ) {
      return
    }

    const prevChapters = [...chapters]
    setChapters((prev) => prev.filter((c) => c.id !== chapterId))

    try {
      const res = await deleteWriterChapterServerFn({
        data: {
          workId: work.id,
          chapterId,
        },
      })
      if (work && Array.isArray(work.chapters)) {
        work.chapters = work.chapters.filter((c: any) => c.id !== chapterId)
      }
      await reloadWriterWorksFromDb?.().catch(() => {})

      if (res?.workRevertedToDraft) {
        setPublicationStatus('Draft')
        setVisibility('Draft')
        if (work) {
          work.publicationStatus = 'Draft'
          work.visibility = 'Draft'
        }
        showToast(`Chapter "${chapterTitle}" deleted. Manuscript reverted to Draft as no published chapters remain.`)
      } else {
        showToast(`Chapter "${chapterTitle}" deleted`)
      }
    } catch (err: any) {
      console.error('[handleDeleteChapter] Error:', err)
      setChapters(prevChapters)
      showToast(err?.message || 'Failed to delete chapter')
    }
  }

  // Delete Entire Manuscript State & Handler
  const [deleteWorkModalOpen, setDeleteWorkModalOpen] = useState(false)
  const [isDeletingWork, setIsDeletingWork] = useState(false)

  const handleDeleteManuscript = async () => {
    if (!user?.id || !work?.id) return
    if (isContestLocked) {
      showToast(
        `Cannot delete: "${work.title}" has been entered into ${contestTitle}. Contest manuscripts are permanently locked from deletion.`,
        'error'
      )
      return
    }
    try {
      setIsDeletingWork(true)
      await deleteWriterWorkServerFn({
        data: {
          workId: work.id,
          clerkUserId: user.id,
        },
      })
      await reloadWriterWorksFromDb()
      showToast(`Manuscript "${work.title}" permanently deleted.`)
      navigate({ to: '/write' })
    } catch (err: any) {
      console.error('[handleDeleteManuscript] Error:', err)
      showToast(err?.message || 'Failed to delete manuscript')
    } finally {
      setIsDeletingWork(false)
      setDeleteWorkModalOpen(false)
    }
  }

  const handleToggleStatus = async (chapterId: string, explicitStatus?: 'published' | 'draft') => {
    if (isContestLocked) {
      showToast(
        `Cannot change chapter status: "${work.title}" has been entered into ${contestTitle}. Contest manuscripts are permanently locked against modifications.`,
        'error'
      )
      return
    }
    const targetChapter = chapters.find((c) => c.id === chapterId)
    if (!targetChapter) return

    const nextStatus = explicitStatus ?? (targetChapter.status === 'published' ? 'draft' : 'published')
    if (nextStatus === targetChapter.status) return

    if (nextStatus === 'published' && !isStoryPublished) {
      showToast(
        'Cannot publish an individual chapter while the entire story is not published. Please publish the full story first.',
        'error'
      )
      return
    }

    // Optimistic update
    setChapters((prev) =>
      prev.map((c) => (c.id === chapterId ? { ...c, status: nextStatus } : c))
    )

    // Persist to DB
    try {
      const res = await saveWriterChapterServerFn({
        data: {
          workId: work.id,
          chapterId,
          title: targetChapter.title,
          status: nextStatus,
        },
      })
      if (res?.workRevertedToDraft) {
        setPublicationStatus('Draft')
        setVisibility('Draft')
        if (work) {
          work.publicationStatus = 'Draft'
          work.visibility = 'Draft'
        }
        await reloadWriterWorksFromDb?.()
        showToast(
          `Chapter "${targetChapter.title}" moved to Draft — full story also reverted to Draft (no published chapters left).`
        )
      } else {
        showToast(
          nextStatus === 'published'
            ? `Chapter "${targetChapter.title}" published!`
            : `Chapter "${targetChapter.title}" moved to Draft.`
        )
      }
    } catch (err: any) {
      console.error('[handleToggleStatus] Error updating status in DB:', err)
      // Rollback
      setChapters((prev) =>
        prev.map((c) => (c.id === chapterId ? { ...c, status: targetChapter.status } : c))
      )
      showToast('Failed to update status in database')
    }
  }

  const handleReorder = () => {
    showToast('Chapters ordered chronologically')
  }

  const handleUpdateChapterContent = async (chapterId: string, newContent: string) => {
    const targetChapter = chapters.find((c) => c.id === chapterId)
    if (!targetChapter || !work) return

    setChapters((prev) =>
      prev.map((c) => (c.id === chapterId ? { ...c, content: newContent } : c))
    )
    if (activeLoreChapter && activeLoreChapter.id === chapterId) {
      setActiveLoreChapter({ ...activeLoreChapter, content: newContent })
    }
    updateChapterContent(work.id, chapterId, targetChapter.title, newContent, targetChapter.status)

    try {
      await saveWriterChapterServerFn({
        data: {
          workId: work.id,
          chapterId,
          title: targetChapter.title,
          content: newContent,
          status: targetChapter.status,
          force: true,
        },
      })
      showToast('Chapter links updated successfully!')
    } catch (err: any) {
      console.error('[handleUpdateChapterContent] Error saving updated links:', err)
      showToast('Failed to save updated links')
    }
  }

  // Calculate total manuscript word count across all chapters
  const totalWordCount = useMemo(() => {
    return chapters.reduce((acc, c) => acc + (c.wordCount ?? (c as any).word_count ?? 0), 0)
  }, [chapters])

  const publishedChaptersCount = useMemo(() => {
    return chapters.filter((c) => c.status === 'published').length
  }, [chapters])

  const draftChaptersCount = useMemo(() => {
    return chapters.filter((c) => c.status === 'draft').length
  }, [chapters])

  const isEligibleForContestMonth = useMemo(() => {
    if ((publicationStatus || '').toLowerCase() !== 'published') return false
    const pubDateStr = work?.published_at || work?.publishedAt
    if (!pubDateStr) return false
    const pubDate = new Date(pubDateStr)
    const now = new Date()
    return pubDate.getUTCFullYear() === now.getUTCFullYear() && pubDate.getUTCMonth() === now.getUTCMonth()
  }, [publicationStatus, work?.published_at, work?.publishedAt])

  // Strict background scroll lock whenever any modal (especially Change Cover modal) is open
  const isAnyModalOpen = Boolean(
    coverModalOpen ||
    editStoryModalOpen ||
    pubModalOpen ||
    newChapterModalOpen ||
    actModalOpen ||
    deleteWorkModalOpen ||
    deleteActTarget ||
    loreBibleModalOpen
  )

  useScrollLock(isAnyModalOpen)

  // Close edit story bottom slider on Escape key
  useEffect(() => {
    if (!editStoryModalOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isSavingMetadata) return
        closeEditStoryModal()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [editStoryModalOpen, isSavingMetadata, editCover])

  // Close cover modal on Escape key
  useEffect(() => {
    if (!coverModalOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isSavingCover) return
        setCoverModalOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [coverModalOpen, isSavingCover])

  return (
    <div className="min-h-screen py-8 sm:py-10 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto">
      
      {/* Top Breadcrumb Navigation */}
      <div className="flex items-center justify-between mb-4 sm:mb-6">
        <Link
          to="/write"
          className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition-colors no-underline group"
        >
          <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
          <span>Back to Writer Dashboard</span>
        </Link>
      </div>

      {/* Desktop Recommendation Banner when viewing/managing own manuscript on mobile */}
      <MobileScreenSuggestionBanner
        storageKey="hatchpen_dismiss_desktop_suggestion_manage"
        className="mb-5"
      />

      {/* Manuscript Overview Hero Card */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-7 mb-8 shadow-xs">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          
          {/* Left: Book Cover + Details */}
          <div className="flex items-start sm:items-center gap-4 sm:gap-5 w-full md:w-auto">
            {/* Interactive Cover Thumbnail */}
            <div className="relative group shrink-0">
              <img
                src={coverUrl || work.cover || defaultBookCover}
                alt={work.title}
                onError={(e) => {
                  const target = e.currentTarget
                  if (!target.src.includes('default-book-cover')) {
                    target.src = defaultBookCover
                  }
                }}
                className="h-24 w-16 sm:h-28 sm:w-20 rounded-lg object-cover border border-[var(--border-strong)] shadow-xs transition-transform group-hover:scale-[1.02]"
              />
              <button
                type="button"
                onClick={() => {
                  if (isContestLocked) {
                    showToast(
                      `Cannot change cover: "${work?.title}" is entered into ${contestTitle}. Contest manuscripts are permanently locked from modifications.`,
                      'error'
                    )
                    return
                  }
                  setCoverModalOpen(true)
                }}
                className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/60 text-white rounded-lg opacity-0 group-hover:opacity-100 transition-opacity text-[10px] font-mono cursor-pointer backdrop-blur-2xs"
                title={isContestLocked ? 'Cover locked (Contest Participant)' : 'Change Manuscript Cover'}
              >
                {isContestLocked ? <Lock className="h-4 w-4 text-amber-300" /> : <Camera className="h-4 w-4" />}
                <span>{isContestLocked ? 'Locked' : 'Change'}</span>
              </button>
            </div>

            {/* Title, Taxonomy, Interactive Badges & Inline Stats */}
            <div className="space-y-1.5 min-w-0 flex-1">
              {/* Badges & Category Row */}
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                {/* Clickable Publication Status Pill */}
                <button
                  type="button"
                  onClick={() => openPubModal()}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider uppercase transition-all cursor-pointer ${
                    publicationStatus === 'Published'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25'
                      : publicationStatus === 'Archived'
                      ? 'bg-stone-500/15 text-stone-700 dark:text-stone-300 border border-stone-500/30 hover:bg-stone-500/25'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 hover:bg-amber-500/25'
                  }`}
                  title="Click to change Publication & Visibility settings"
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${
                    publicationStatus === 'Published' ? 'bg-emerald-500' : publicationStatus === 'Archived' ? 'bg-stone-400' : 'bg-amber-500 animate-pulse'
                  }`} />
                  <span>Story: {publicationStatus}</span>
                  <span className="text-[9px] opacity-60">({visibility})</span>
                </button>

                {/* Work Lifecycle Badge */}
                <span className="rounded-full bg-[var(--bg-subtle)] border border-[var(--border-subtle)] px-2.5 py-0.5 font-mono text-[10px] text-[var(--ink-secondary)] uppercase tracking-wider">
                  {workStatus}
                </span>

                {liveMeta.category && (
                  <span className="rounded-full bg-[var(--bg-subtle)] border border-[var(--border-subtle)] px-2.5 py-0.5 font-mono text-[10px] text-[var(--ink-primary)] font-medium">
                    {liveMeta.category}
                  </span>
                )}

                {liveMeta.genre && (
                  <span className="rounded-full bg-[var(--bg-subtle)] border border-[var(--border-subtle)] px-2.5 py-0.5 font-mono text-[10px] text-[var(--ink-secondary)]">
                    {liveMeta.genre}
                  </span>
                )}

                {work.isMature && (
                  <span className="rounded-full bg-red-500/10 border border-red-500/30 px-2 py-0.5 font-mono text-[10px] text-red-600 dark:text-red-400 font-semibold">
                    18+ Mature
                  </span>
                )}

                {isContestLocked && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-300 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider">
                    <Trophy className="h-3 w-3" />
                    <span>Competing in Contest</span>
                  </span>
                )}
              </div>

              {/* Manuscript Title with Quick Edit Button */}
              <div className="flex items-center gap-2">
                <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[var(--ink-primary)] tracking-tight truncate">
                  {work.title}
                </h1>
                <button
                  type="button"
                  onClick={() => openEditStoryModal()}
                  className="p-1 rounded-md text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer shrink-0"
                  title={isContestLocked ? 'Story details locked (Contest Participant)' : 'Edit Manuscript Details'}
                >
                  {isContestLocked ? <Lock className="h-4 w-4 text-amber-500" /> : <Edit3 className="h-4 w-4" />}
                </button>
              </div>

              {/* Subtitle / Tagline */}
              {work.subtitle && (
                <p className="font-serif italic text-xs text-[var(--ink-muted)] line-clamp-1">
                  {work.subtitle}
                </p>
              )}

              {/* Synopsis / Description Preview */}
              {(liveMeta.synopsis || work.synopsis || work.description) && (
                <div className="line-clamp-2 max-w-2xl pt-0.5">
                  <FormattedSynopsis
                    text={liveMeta.synopsis || work.synopsis || work.description}
                    className="space-y-1"
                    paragraphClassName="font-sans text-xs text-[var(--ink-secondary)] leading-relaxed"
                  />
                </div>
              )}

              {/* Thematic Tags Strip */}
              {Array.isArray(liveMeta.tags) && liveMeta.tags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                  {liveMeta.tags.slice(0, 6).map((tag: string) => (
                    <span
                      key={tag}
                      className="inline-flex items-center rounded-sm bg-[var(--bg-canvas)] border border-[var(--border-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--ink-muted)]"
                    >
                      #{tag}
                    </span>
                  ))}
                  {liveMeta.tags.length > 6 && (
                    <span className="font-mono text-[10px] text-[var(--ink-faint)]">
                      +{liveMeta.tags.length - 6} more
                    </span>
                  )}
                </div>
              )}

              {/* Clean Inline Metrics Strip */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-[var(--ink-muted)] pt-0.5">
                <span className="font-semibold text-[var(--ink-primary)]">
                  {chapters.length} {chapters.length === 1 ? 'Chapter' : 'Chapters'}
                </span>
                <span>•</span>
                <span>{totalWordCount.toLocaleString()} words</span>
                <span>•</span>
                <span title={`${(liveMetrics.impressionCount || 0).toLocaleString()} Unique Folio Impressions`}>
                  {formatViewCount(liveMetrics.impressionCount || 0, true)} impressions
                </span>
                <span>•</span>
                <span title={`${formatHeartCount(liveMetrics.likeCount || 0, false)} Total Likes`}>
                  {formatHeartCount(liveMetrics.likeCount || 0, true)} likes
                </span>
                <span>•</span>
                <span title={`${formatViewCount(liveMetrics.totalReads, false)} Lifetime Views (Reads)`}>
                  {formatViewCount(liveMetrics.totalReads, true)} views
                </span>
                {liveMetrics.totalSaves > 0 && (
                  <>
                    <span>•</span>
                    <span>{liveMetrics.totalSaves.toLocaleString()} saves</span>
                  </>
                )}
                {acts.length > 0 && (
                  <>
                    <span>•</span>
                    <span className="text-amber-600 dark:text-amber-400 font-medium">
                      {acts.length} {acts.length === 1 ? 'Act' : 'Acts'}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Right: Streamlined Action Cluster (Publish, Lores, Add + 3-dots Row, Full-Width Promote Below) */}
          <div className="flex flex-col gap-2 w-full md:w-auto shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-[var(--border-subtle)]">
            <div className="flex flex-wrap items-center gap-2">
              {/* 1. Publish Story Button */}
              {publicationStatus === 'Draft' ? (
                <button
                  type="button"
                  onClick={() => openPubModal('Published')}
                  disabled={isUpdatingPub || chapters.length === 0}
                  className="inline-flex items-center justify-center rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 text-xs font-semibold shadow-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  title={
                    chapters.length === 0
                      ? 'Add at least 1 chapter before publishing your story'
                      : 'Choose Publication & Visibility settings to publish your story'
                  }
                >
                  <span>{isUpdatingPub ? 'Publishing...' : 'Publish Story'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openPubModal()}
                  className={`inline-flex items-center justify-center rounded-lg px-3.5 py-2 text-xs font-semibold shadow-xs transition-colors cursor-pointer ${
                    publicationStatus === 'Published'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25'
                      : 'bg-stone-500/15 text-stone-700 dark:text-stone-300 border border-stone-500/30 hover:bg-stone-500/25'
                  }`}
                  title="Manage Publication & Visibility settings"
                >
                  <span>{publicationStatus}</span>
                </button>
              )}

              {/* 2. Lores Button */}
              <button
                type="button"
                onClick={() => setLoreBibleModalOpen(true)}
                className="inline-flex items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] px-3.5 py-2 text-xs font-semibold text-[var(--ink-primary)] shadow-2xs transition-colors cursor-pointer"
                title="Manage manuscript characters, world lore, and interactive footnotes"
              >
                <span>Lores</span>
              </button>

              {/* 3. Add Button with Popup Dropdown (+ Chapter / + Act) */}
              <div className="relative" ref={addDropdownRef}>
              <button
                type="button"
                onMouseEnter={preloadEditor}
                onClick={() => {
                  if (isContestLocked) {
                    showToast(
                      `Cannot add chapters or acts: "${work.title}" has been entered into ${contestTitle}. Contest manuscripts are permanently locked against modifications.`,
                      'error'
                    )
                    return
                  }
                  preloadEditor()
                  setAddDropdownOpen((prev) => !prev)
                }}
                className={`inline-flex items-center justify-center rounded-lg border px-3.5 py-2 text-xs font-semibold shadow-2xs transition-colors cursor-pointer ${
                  isContestLocked
                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                    : 'border-[var(--border-strong)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-[var(--ink-primary)]'
                }`}
                title={isContestLocked ? 'Add locked (Contest Participant)' : 'Add Chapter or Act'}
                aria-expanded={addDropdownOpen}
              >
                <span>{isContestLocked ? 'Locked' : 'Add'}</span>
              </button>

              {addDropdownOpen && !isContestLocked && (
                <div className="absolute right-0 top-full mt-1.5 w-44 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1.5 shadow-xl z-30 animate-in fade-in zoom-in-95 duration-100">
                  <button
                    type="button"
                    onMouseEnter={preloadEditor}
                    onClick={() => handleStartNewChapter()}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors text-left cursor-pointer"
                  >
                    <Plus className="h-4 w-4 text-black dark:text-white shrink-0" strokeWidth={2.5} />
                    <span className="font-semibold">Chapter</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAddDropdownOpen(false)
                      openCreateActModal()
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors text-left cursor-pointer"
                  >
                    <Plus className="h-4 w-4 text-black dark:text-white shrink-0" strokeWidth={2.5} />
                    <span className="font-semibold">Act</span>
                  </button>
                </div>
              )}
            </div>

            {/* 5. More Options Dropdown (Vertical 3 Dots) */}
            <div className="relative" ref={moreMenuRef}>
              <button
                type="button"
                onClick={() => setMoreMenuOpen((prev) => !prev)}
                className="p-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer shadow-2xs"
                title="More manuscript options"
                aria-label="More manuscript options"
                aria-expanded={moreMenuOpen}
              >
                <MoreVertical className="h-4 w-4 text-black dark:text-white" />
              </button>

              {moreMenuOpen && (
                <div className="absolute right-0 top-full mt-1.5 w-52 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1.5 shadow-xl z-30 animate-in fade-in zoom-in-95 duration-100">
                  {/* Edit Manuscript Details */}
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false)
                      openEditStoryModal()
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors text-left cursor-pointer"
                  >
                    {isContestLocked ? <Lock className="h-4 w-4 text-amber-500 shrink-0" /> : <Edit3 className="h-4 w-4 text-black dark:text-white shrink-0" />}
                    <span>{isContestLocked ? 'Details (Locked)' : 'Edit Details'}</span>
                  </button>

                  <div className="my-1 border-t border-[var(--border-subtle)]" />

                  {/* Delete Manuscript */}
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false)
                      if (isContestLocked) {
                        showToast(
                          `Cannot delete: "${work.title}" is entered into ${contestTitle}. Contest manuscripts are permanently locked from deletion.`,
                          'error'
                        )
                        return
                      }
                      setDeleteWorkModalOpen(true)
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors text-left cursor-pointer ${
                      isContestLocked
                        ? 'text-amber-700 dark:text-amber-400 hover:bg-amber-500/10'
                        : 'text-red-600 dark:text-red-400 hover:bg-red-500/10'
                    }`}
                  >
                    {isContestLocked ? <Lock className="h-4 w-4 shrink-0" /> : <Trash2 className="h-4 w-4 shrink-0" />}
                    <span>{isContestLocked ? 'Contest Locked' : 'Delete Manuscript'}</span>
                  </button>
                </div>
              )}
              </div>
            </div>

            {/* 4. Bottom Row: Promote Button + Compact Circular Story Health Pill */}
            <div className="flex items-center gap-2 w-full">
              <button
                type="button"
                onClick={() => setIsPromoteModalOpen(true)}
                className="flex-1 inline-flex items-center justify-center rounded-lg border border-black bg-black hover:bg-stone-800 text-white dark:border-stone-700 dark:bg-stone-900 dark:hover:bg-stone-800 px-3.5 py-2 text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                title="Promote this story on Home"
              >
                <span>Promote</span>
              </button>

              {(() => {
                const storyHealth = evaluateStoryHealth(
                  {
                    cover: coverUrl || work.cover,
                    hasCustomCover: liveMeta.hasCustomCover,
                    synopsis: liveMeta.synopsis,
                    category: liveMeta.category,
                    genre: liveMeta.genre,
                    tags: liveMeta.tags,
                  },
                  { defaultCoverAsset: defaultBookCover }
                )
                const radius = 9
                const circumference = 2 * Math.PI * radius
                const strokeDashoffset = circumference * (1 - storyHealth.percentage / 100)
                const toneClasses = storyHealth.isComplete
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15'
                  : storyHealth.completedCount >= 3
                    ? 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/15'
                    : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/15'

                return (
                  <div className="relative shrink-0" ref={healthPopoverRef}>
                    <button
                      type="button"
                      onClick={() => setHealthPopoverOpen((prev) => !prev)}
                      aria-expanded={healthPopoverOpen}
                      aria-label={`Story Health ${storyHealth.completedCount} of ${storyHealth.totalCount}`}
                      title={
                        storyHealth.isComplete
                          ? 'Story Health: 100% Complete'
                          : `Story Health: ${storyHealth.completedCount}/${storyHealth.totalCount} • Missing: ${storyHealth.missingLabels.join(', ')}`
                      }
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-mono font-semibold transition-colors cursor-pointer shadow-2xs ${toneClasses}`}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        className="h-4 w-4 shrink-0"
                        aria-hidden="true"
                      >
                        <circle
                          cx="12"
                          cy="12"
                          r={radius}
                          fill="none"
                          stroke="currentColor"
                          strokeOpacity="0.2"
                          strokeWidth="3"
                        />
                        <circle
                          cx="12"
                          cy="12"
                          r={radius}
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="3"
                          strokeLinecap="round"
                          strokeDasharray={circumference}
                          strokeDashoffset={strokeDashoffset}
                          transform="rotate(-90 12 12)"
                        />
                      </svg>
                      <span>{storyHealth.percentage}%</span>
                    </button>

                    {healthPopoverOpen && (
                      <div className="absolute right-0 top-full mt-1.5 w-64 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 shadow-xl z-30 space-y-2.5">
                        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                          <span className="font-mono text-[10px] uppercase tracking-wider font-bold text-[var(--ink-primary)]">
                            Story Health
                          </span>
                          <span className="font-mono text-[10px] font-semibold text-[var(--ink-muted)]">
                            {storyHealth.completedCount}/{storyHealth.totalCount} ({storyHealth.percentage}%)
                          </span>
                        </div>

                        <div className="space-y-1">
                          {storyHealth.checks.map((check) => {
                            const handleSectionClick = () => {
                              setHealthPopoverOpen(false)
                              openEditStoryModal(check.key)
                            }

                            return (
                              <button
                                key={check.key}
                                type="button"
                                onClick={handleSectionClick}
                                className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--ink-primary)] font-mono text-[11px] font-medium transition-colors cursor-pointer text-left"
                              >
                                <span className="inline-flex items-center gap-1.5">
                                  {check.completed ? (
                                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                  ) : (
                                    <Plus className="h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-amber-400" />
                                  )}
                                  <span>{check.completed ? check.label : check.missingLabel}</span>
                                </span>
                                <span className="text-[9px] uppercase text-[var(--ink-muted)]">
                                  {check.completed ? 'Added' : 'Missing'}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )
              })()}
            </div>
          </div>

        </div>
      </div>

      {/* Story Still Draft Reminder Banner (when chapter(s) are published, so author knows full book isn't live yet) */}
      {publicationStatus === 'Draft' && publishedChaptersCount > 0 && !isContestLocked && (
        <div className="my-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs">
          <div className="space-y-0.5">
            <p className="font-serif text-sm font-bold text-[var(--ink-primary)]">
              {publishedChaptersCount} {publishedChaptersCount === 1 ? 'chapter is' : 'chapters are'} published, but your whole story is still Draft
            </p>
            <p className="text-[11px] text-[var(--ink-muted)]">
              Individual chapter pills only control each chapter. Click <strong>Publish Story Now</strong> so readers can open and boost your book.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openPubModal('Published')}
            disabled={isUpdatingPub}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 text-xs font-semibold shadow-xs transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            <Globe className="h-3.5 w-3.5" />
            <span>{isUpdatingPub ? 'Publishing...' : 'Publish Story Now'}</span>
          </button>
        </div>
      )}

      {/* Official Contest Participant Spotlight / Eligibility Banner */}
      {isContestLocked ? (
        <CompactContestBanner
          storyTitle={work.title}
          workSlugOrId={getWorkSlug(work)}
          manageWorkId={work.id}
          likeCount={Number((work as any).likeCount ?? (work as any).like_count ?? 0)}
          className="my-4"
        />
      ) : isEligibleForContestMonth ? (
        <div className="my-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl border border-amber-500/30 bg-amber-500/5 text-xs">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
              <Trophy className="w-4 h-4" />
            </div>
            <div>
              <p className="font-semibold text-sm text-[var(--ink-primary)]">
                This manuscript is eligible for the Monthly Indie Contest!
              </p>
              <p className="text-[11px] text-[var(--ink-muted)]">
                Published this month • Compete for the ₹2,000 cash prize (100% Free Entry)
              </p>
            </div>
          </div>
          <Link
            to="/writing-contests"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--ink-primary)] text-[var(--accent-contrast)] text-xs font-semibold no-underline hover:opacity-90 transition-opacity shrink-0 shadow-xs"
          >
            <span>Enter Contest</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      ) : null}

      {/* Chapters Folio Workspace */}
      <div className="space-y-4">
        
        {/* Workspace Toolbar: Full-Width Tabs with Right-Aligned Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border-subtle)]">
          
          {/* Left: Full Tabs */}
          <div className="flex items-center gap-2 sm:gap-6 overflow-x-auto -mb-px">
            <button
              type="button"
              onClick={() => setChapterFilter('all')}
              className={`flex items-center gap-2 pb-3 pt-1 text-xs sm:text-sm font-medium border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                chapterFilter === 'all'
                  ? 'border-[var(--ink-primary)] text-[var(--ink-primary)] font-semibold'
                  : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:border-[var(--border-subtle)]'
              }`}
            >
              <span>All</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-semibold ${
                chapterFilter === 'all'
                  ? 'bg-[var(--ink-primary)] text-[var(--accent-contrast)]'
                  : 'bg-[var(--bg-subtle)] text-[var(--ink-muted)]'
              }`}>
                {chapters.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setChapterFilter('published')}
              className={`flex items-center gap-2 pb-3 pt-1 text-xs sm:text-sm font-medium border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                chapterFilter === 'published'
                  ? 'border-emerald-600 text-emerald-700 dark:text-emerald-300 font-semibold'
                  : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:border-[var(--border-subtle)]'
              }`}
            >
              <span>Published</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-semibold ${
                chapterFilter === 'published'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[var(--bg-subtle)] text-[var(--ink-muted)]'
              }`}>
                {publishedChaptersCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setChapterFilter('draft')}
              className={`flex items-center gap-2 pb-3 pt-1 text-xs sm:text-sm font-medium border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                chapterFilter === 'draft'
                  ? 'border-amber-600 text-amber-700 dark:text-amber-300 font-semibold'
                  : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:border-[var(--border-subtle)]'
              }`}
            >
              <span>Draft</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-semibold ${
                chapterFilter === 'draft'
                  ? 'bg-amber-600 text-white'
                  : 'bg-[var(--bg-subtle)] text-[var(--ink-muted)]'
              }`}>
                {draftChaptersCount}
              </span>
            </button>
          </div>

          {/* Right: Search Input Only */}
          <div className="flex items-center pb-2.5 sm:pb-2 sm:w-64 w-full">
            <div className="relative w-full">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--ink-muted)] pointer-events-none" />
              <input
                type="text"
                placeholder="Search chapters..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full text-xs font-sans bg-[var(--bg-canvas)] text-[var(--ink-primary)] placeholder-[var(--ink-muted)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus:border-[var(--ink-primary)] focus:ring-1 focus:ring-[var(--ink-primary)] rounded-full pl-8.5 pr-8 py-1.5 shadow-2xs focus:outline-none transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                  title="Clear search"
                  aria-label="Clear search"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

        </div>

        {/* Chapters Content Display */}
        {acts.length > 0 && viewMode === 'grouped' ? (
          /* Grouped by Acts View */
          <div className="space-y-5">
            {acts.map((act) => {
              const actChapters = displayedChapters.filter(
                (ch) => ch.actId === act.id
              )
              const actWordCount = actChapters.reduce((acc, c) => acc + (c.wordCount ?? (c as any).word_count ?? 0), 0)

              return (
                <div
                  key={act.id}
                  className={`rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xs ${
                    openActMenuId === act.id ? 'relative z-30 overflow-visible' : 'overflow-hidden'
                  }`}
                >
                  {/* Clean Act Header */}
                  <div className="px-4 sm:px-5 py-3.5 bg-[var(--bg-canvas)]/60 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="h-6 w-6 rounded-full bg-black text-white flex items-center justify-center font-mono text-xs font-bold shrink-0 shadow-xs">
                        {act.number}
                      </span>
                      <div className="min-w-0">
                        <h3 className="font-serif text-base font-semibold text-[var(--ink-primary)] truncate">
                          {act.title || `Act ${act.number}`}
                        </h3>
                        {act.description && (
                          <p className="text-xs text-[var(--ink-muted)] font-serif italic truncate max-w-md">
                            {act.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center shrink-0">
                      <div className="relative act-menu-container">
                        <button
                          type="button"
                          onMouseEnter={preloadEditor}
                          onClick={() => {
                            preloadEditor()
                            setOpenActMenuId((prev) => (prev === act.id ? null : act.id))
                          }}
                          className="p-1.5 rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                          title="Act options"
                          aria-label="Act options"
                          aria-expanded={openActMenuId === act.id}
                        >
                          <MoreVertical className="h-4 w-4 text-black dark:text-white" />
                        </button>

                        {openActMenuId === act.id && (
                          <div className="absolute right-0 top-full mt-1 w-48 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1.5 shadow-2xl z-50 animate-in fade-in zoom-in-95 duration-100">
                            <button
                              type="button"
                              onClick={() => {
                                setOpenActMenuId(null)
                                openEditActModal(act)
                              }}
                              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors text-left cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5 text-black dark:text-white shrink-0" />
                              <span>Edit Act</span>
                            </button>

                            <button
                              type="button"
                              onMouseEnter={preloadEditor}
                              onClick={() => handleStartNewChapter(act.id)}
                              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors text-left cursor-pointer"
                            >
                              <Plus className="h-3.5 w-3.5 text-black dark:text-white shrink-0" strokeWidth={2.2} />
                              <span>Add Chapter</span>
                            </button>

                            <div className="my-1 border-t border-[var(--border-subtle)]" />

                            <button
                              type="button"
                              onClick={() => {
                                setOpenActMenuId(null)
                                setDeleteActTarget({
                                  id: act.id,
                                  title: act.title || `Act ${act.number}`,
                                  chapterCount: actChapters.length,
                                })
                              }}
                              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-red-600 hover:bg-red-500/10 transition-colors text-left cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5 text-black dark:text-white shrink-0" />
                              <span>Delete Act</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Act Chapter Rows */}
                  {actChapters.length === 0 ? (
                    <div className="p-8 text-center text-xs font-serif text-[var(--ink-muted)] space-y-2">
                      <p>No chapters filed under {act.title} yet.</p>
                      <button
                        type="button"
                        onMouseEnter={preloadEditor}
                        onClick={() => handleStartNewChapter(act.id)}
                        className="inline-flex items-center gap-1 text-xs font-mono font-medium text-[var(--ink-primary)] hover:underline cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Pen first chapter for this Act</span>
                      </button>
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--border-subtle)]">
                      {actChapters.map((ch) => (
                        <div
                          key={ch.id}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 sm:px-5 hover:bg-[var(--bg-canvas)]/40 transition-colors group"
                        >
                          {/* Chapter Identification (Clickable title navigates straight to editor) */}
                          <div className="flex items-center gap-3.5 min-w-0">
                            <span className="font-mono text-xs font-bold text-[var(--ink-muted)] w-6 text-center shrink-0">
                              {String(ch.number).padStart(2, '0')}
                            </span>
                            <div className="min-w-0">
                              <Link
                                to="/write/editor/$workId/$chapterId"
                                params={{ workId: work.id, chapterId: ch.id }}
                                className="font-serif text-sm sm:text-base font-semibold text-[var(--ink-primary)] hover:underline truncate block no-underline"
                              >
                                {ch.title}
                              </Link>
                              {ch.subtitle && (
                                <p className="text-xs text-[var(--ink-muted)] font-serif italic truncate">
                                  {ch.subtitle}
                                </p>
                              )}
                              <div className="flex items-center gap-2 font-mono text-[10px] text-[var(--ink-faint)] mt-0.5">
                                <span>{Number(ch.wordCount ?? (ch as any).word_count ?? 0).toLocaleString()} words</span>
                                <span>•</span>
                                <span>{ch.readTimeMinutes ?? (ch as any).reading_time_minutes ?? 1} min</span>
                                {(ch.bannerImage || (ch as any).banner_image_path) && (
                                  <>
                                    <span>•</span>
                                    <span className="text-indigo-600 dark:text-indigo-400 font-semibold inline-flex items-center gap-0.5">
                                      <ImageIcon className="h-3 w-3" />
                                      <span>Banner</span>
                                    </span>
                                  </>
                                )}
                                {ch.publishedAt && <span>• {ch.publishedAt}</span>}
                              </div>
                            </div>
                          </div>

                          {/* Chapter Action Controls */}
                          <div className="flex flex-wrap items-center gap-2 sm:justify-end shrink-0 pl-9 sm:pl-0">
                            {/* Move Act Dropdown (Only if multiple acts exist) */}
                            {acts.length > 1 && (
                              <select
                                value={ch.actId || ''}
                                onChange={(e) => handleAssignChapterAct(ch.id, e.target.value || null)}
                                className="text-[11px] font-mono bg-[var(--bg-canvas)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] border border-[var(--border-subtle)] rounded px-1.5 py-1 cursor-pointer focus:outline-none"
                                title="Move Chapter to another Act"
                              >
                                {acts.map((a) => (
                                  <option key={a.id} value={a.id}>
                                    Act {a.number}
                                  </option>
                                ))}
                                <option value="">(Unassign)</option>
                              </select>
                            )}

                            {/* Standard Chapter Status Dropdown */}
                            <DropdownSelect
                              size="xs"
                              portal
                              options={chapterStatusOptions}
                              value={ch.status === 'published' ? 'published' : 'draft'}
                              disabled={isContestLocked}
                              className="w-auto min-w-[128px] space-y-0"
                              onChange={(val) => handleToggleStatus(ch.id, val as 'published' | 'draft')}
                            />

                            {/* Links Button */}
                            <button
                              type="button"
                              onClick={() => setActiveLoreChapter(ch)}
                              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)] shadow-2xs transition-colors cursor-pointer inline-flex items-center gap-1"
                              title="Manage Lore Notes & Hyperlinks for this Chapter"
                            >
                              <span>Links</span>
                              {(() => {
                                const count = extractLoreEntities(ch.content || '').length
                                return count > 0 ? (
                                  <span className="text-[10px] font-mono text-[var(--ink-muted)]">({count})</span>
                                ) : null
                              })()}
                            </button>

                            {/* Edit Button */}
                            <Link
                              to="/write/editor/$workId/$chapterId"
                              params={{ workId: work.id, chapterId: ch.id }}
                              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)] no-underline shadow-2xs transition-colors"
                            >
                              Edit
                            </Link>

                            {/* Preview Reader */}
                            <Link
                              to="/read/$workId/$chapterId"
                              params={{ workId: work.id, chapterId: ch.id }}
                              className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] rounded hover:bg-[var(--bg-subtle)] transition-colors"
                              title="Preview Reading View"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </Link>

                            {/* Delete Button */}
                            <button
                              type="button"
                              onClick={() => handleDeleteChapter(ch.id, ch.title)}
                              className="p-1.5 text-[var(--ink-muted)] hover:text-red-600 rounded hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                              title="Delete Chapter"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}

            {/* Unassigned Chapters (If any chapters are floating without an Act) */}
            {(() => {
              const unassigned = displayedChapters.filter(
                (ch) => !ch.actId || !acts.some((a) => a.id === ch.actId)
              )
              if (unassigned.length === 0) return null

              return (
                <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden shadow-xs">
                  <div className="px-5 py-3 bg-[var(--bg-canvas)]/40 border-b border-[var(--border-subtle)] flex items-center justify-between">
                    <div>
                      <h4 className="font-serif text-sm font-semibold text-[var(--ink-primary)]">
                        Unassigned Chapters ({unassigned.length})
                      </h4>
                      <p className="text-xs text-[var(--ink-muted)]">
                        Chapters waiting to be grouped into an Act.
                      </p>
                    </div>
                  </div>

                  <div className="divide-y divide-[var(--border-subtle)]">
                    {unassigned.map((ch) => (
                      <div
                        key={ch.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 sm:px-5 hover:bg-[var(--bg-canvas)]/40 transition-colors"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <span className="font-mono text-xs font-bold text-[var(--ink-muted)] w-6 text-center shrink-0">
                            {String(ch.number).padStart(2, '0')}
                          </span>
                          <div className="min-w-0">
                            <Link
                              to="/write/editor/$workId/$chapterId"
                              params={{ workId: work.id, chapterId: ch.id }}
                              className="font-serif text-sm sm:text-base font-semibold text-[var(--ink-primary)] hover:underline truncate block no-underline"
                            >
                              {ch.title}
                            </Link>
                            {ch.subtitle && (
                              <p className="text-xs text-[var(--ink-muted)] font-serif italic truncate">
                                {ch.subtitle}
                              </p>
                            )}
                            <div className="flex items-center gap-2 font-mono text-[10px] text-[var(--ink-faint)] mt-0.5">
                              <span>{Number(ch.wordCount ?? (ch as any).word_count ?? 0).toLocaleString()} words</span>
                              <span>•</span>
                              <span>{ch.readTimeMinutes ?? (ch as any).reading_time_minutes ?? 1} min</span>
                              {(ch.bannerImage || (ch as any).banner_image_path) && (
                                <>
                                  <span>•</span>
                                  <span className="text-indigo-600 dark:text-indigo-400 font-semibold inline-flex items-center gap-0.5">
                                    <ImageIcon className="h-3 w-3" />
                                    <span>Banner</span>
                                  </span>
                                </>
                              )}
                              {ch.publishedAt && <span>• {ch.publishedAt}</span>}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 sm:justify-end shrink-0 pl-9 sm:pl-0">
                          <select
                            value=""
                            onChange={(e) => handleAssignChapterAct(ch.id, e.target.value)}
                            className="text-[11px] font-mono bg-[var(--bg-canvas)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] border border-[var(--border-subtle)] rounded px-1.5 py-1 cursor-pointer focus:outline-none"
                          >
                            <option value="" disabled>Assign to Act...</option>
                            {acts.map((a) => (
                              <option key={a.id} value={a.id}>
                                Act {a.number}: {a.title}
                              </option>
                            ))}
                          </select>

                          <DropdownSelect
                            size="xs"
                            portal
                            options={chapterStatusOptions}
                            value={ch.status === 'published' ? 'published' : 'draft'}
                            disabled={isContestLocked}
                            className="w-auto min-w-[128px] space-y-0"
                            onChange={(val) => handleToggleStatus(ch.id, val as 'published' | 'draft')}
                          />

                          {/* Links Button */}
                          <button
                            type="button"
                            onClick={() => setActiveLoreChapter(ch)}
                            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)] shadow-2xs transition-colors cursor-pointer inline-flex items-center gap-1"
                            title="Manage Lore Notes & Hyperlinks for this Chapter"
                          >
                            <span>Links</span>
                            {(() => {
                              const count = extractLoreEntities(ch.content || '').length
                              return count > 0 ? (
                                <span className="text-[10px] font-mono text-[var(--ink-muted)]">({count})</span>
                              ) : null
                            })()}
                          </button>

                          <Link
                            to="/write/editor/$workId/$chapterId"
                            params={{ workId: work.id, chapterId: ch.id }}
                            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)] no-underline shadow-2xs"
                          >
                            Edit
                          </Link>

                          <button
                            type="button"
                            onClick={() => handleDeleteChapter(ch.id, ch.title)}
                            className="p-1.5 text-[var(--ink-muted)] hover:text-red-600 rounded hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                            title="Delete Chapter"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )
            })()}

            {/* Quick Add Next Act Divider */}
            <button
              type="button"
              onClick={openCreateActModal}
              className="w-full py-3.5 border border-dashed border-[var(--border-subtle)] hover:border-[var(--border-strong)] rounded-xl text-center text-xs font-mono font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-surface)] transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Layers className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
              <span>
                + Add Act {(() => {
                  const existingNums = acts.map((a) => Number(a.number || a.act_number || 0))
                  const nextActNum = existingNums.length > 0 ? Math.max(...existingNums) + 1 : 1
                  return ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][nextActNum - 1] || String(nextActNum)
                })()} Divider
              </span>
            </button>
          </div>
        ) : (
          /* Flat All Chapters View */
          <div className="space-y-4">
            {displayedChapters.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center space-y-3">
                <FileText className="h-8 w-8 text-[var(--ink-muted)] mx-auto opacity-50" />
                <h3 className="font-serif text-base font-semibold text-[var(--ink-primary)]">
                  {searchQuery ? 'No chapters match your search query' : 'No chapters in this manuscript yet'}
                </h3>
                <p className="text-xs text-[var(--ink-muted)] max-w-sm mx-auto">
                  {searchQuery
                    ? 'Try clearing the search or changing your filter criteria.'
                    : 'Every epic begins with a single sentence. Pen your first chapter now.'}
                </p>
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('')
                      setChapterFilter('all')
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--ink-primary)] underline cursor-pointer"
                  >
                    Clear Search
                  </button>
                ) : (
                  <button
                    type="button"
                    onMouseEnter={preloadEditor}
                    onClick={() => handleStartNewChapter()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ink-primary)] text-[var(--accent-contrast)] px-4 py-2 text-xs font-semibold shadow-xs cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>+ Chapter</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden shadow-xs divide-y divide-[var(--border-subtle)]">
                {displayedChapters.map((ch) => (
                  <div
                    key={ch.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 sm:px-5 hover:bg-[var(--bg-canvas)]/40 transition-colors group"
                  >
                    {/* Chapter Info */}
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span className="font-mono text-xs font-bold text-[var(--ink-muted)] w-6 text-center shrink-0">
                        {String(ch.number).padStart(2, '0')}
                      </span>
                      <div className="min-w-0">
                        <Link
                          to="/write/editor/$workId/$chapterId"
                          params={{ workId: work.id, chapterId: ch.id }}
                          className="font-serif text-sm sm:text-base font-semibold text-[var(--ink-primary)] hover:underline truncate block no-underline"
                        >
                          {ch.title}
                        </Link>
                        {ch.subtitle && (
                          <p className="text-xs text-[var(--ink-muted)] font-serif italic truncate">
                            {ch.subtitle}
                          </p>
                        )}
                        <div className="flex items-center gap-2 font-mono text-[10px] text-[var(--ink-faint)] mt-0.5">
                          <span>{Number(ch.wordCount ?? (ch as any).word_count ?? 0).toLocaleString()} words</span>
                          <span>•</span>
                          <span>{ch.readTimeMinutes ?? (ch as any).reading_time_minutes ?? 1} min</span>
                          {ch.publishedAt && <span>• {ch.publishedAt}</span>}
                          {ch.actTitle && (
                            <span className="text-amber-600 dark:text-amber-400 font-medium">
                              • {ch.actTitle}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Chapter Actions */}
                    <div className="flex flex-wrap items-center gap-2 sm:justify-end shrink-0 pl-9 sm:pl-0">
                      {/* Standard Chapter Status Dropdown */}
                      <DropdownSelect
                        size="xs"
                        portal
                        options={chapterStatusOptions}
                        value={ch.status === 'published' ? 'published' : 'draft'}
                        disabled={isContestLocked}
                        className="w-auto min-w-[128px] space-y-0"
                        onChange={(val) => handleToggleStatus(ch.id, val as 'published' | 'draft')}
                      />

                      {/* Links Button */}
                      <button
                        type="button"
                        onClick={() => setActiveLoreChapter(ch)}
                        className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)] shadow-2xs transition-colors cursor-pointer inline-flex items-center gap-1"
                        title="Manage Lore Notes & Hyperlinks for this Chapter"
                      >
                        <span>Links</span>
                        {(() => {
                          const count = extractLoreEntities(ch.content || '').length
                          return count > 0 ? (
                            <span className="text-[10px] font-mono text-[var(--ink-muted)]">({count})</span>
                          ) : null
                        })()}
                      </button>

                      {/* Edit Button */}
                      <Link
                        to="/write/editor/$workId/$chapterId"
                        params={{ workId: work.id, chapterId: ch.id }}
                        className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)] no-underline shadow-2xs transition-colors"
                      >
                        Edit
                      </Link>

                      {/* Preview Reading View */}
                      <Link
                        to="/read/$workId/$chapterId"
                        params={{ workId: work.id, chapterId: ch.id }}
                        className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] rounded hover:bg-[var(--bg-subtle)] transition-colors"
                        title="Preview Reading View"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>

                      {/* Delete Chapter */}
                      {!isContestLocked && (
                        <button
                          type="button"
                          onClick={() => handleDeleteChapter(ch.id, ch.title)}
                          className="p-1.5 text-[var(--ink-muted)] hover:text-red-600 rounded hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                          title="Delete Chapter"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

      </div>


      {/* New / Edit Act Modal */}
      {actModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-md bg-[var(--bg-subtle)] text-[var(--ink-primary)]">
                <Layers className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              </span>
              <div>
                <h3 className="font-serif text-lg font-semibold text-[var(--ink-primary)]">
                  {editingAct ? 'Edit Act' : acts.length === 0 ? 'Create First Act' : 'Add New Act'}
                </h3>
                <p className="text-xs text-[var(--ink-muted)]">
                  Acts divide your serialized story into overarching narrative movements or arcs.
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveAct} className="space-y-4">
              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-[var(--ink-muted)] mb-1">
                  Act Title
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  value={actTitle}
                  onChange={(e) => setActTitle(e.target.value)}
                  placeholder="e.g. Act I: The Departure"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                />
              </div>

              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-[var(--ink-muted)] mb-1">
                  Description / Movement Focus (Optional)
                </label>
                <textarea
                  rows={2}
                  value={actDescription}
                  onChange={(e) => setActDescription(e.target.value)}
                  placeholder="e.g. The journey across the border and the descent into uncharted territories..."
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)] focus:outline-none focus:border-[var(--border-strong)] resize-none"
                />
              </div>

              {/* Chapter Assignment Assistant when creating a new Act */}
              {!editingAct && chapters.length > 0 && (
                <div className="rounded-lg bg-[var(--bg-canvas)] p-3 border border-[var(--border-subtle)] space-y-2">
                  <label className="block text-xs font-mono uppercase tracking-wider text-[var(--ink-muted)]">
                    Chapter Assignment
                  </label>
                  <div className="space-y-2 text-xs text-[var(--ink-secondary)]">
                    {acts.length === 0 ? (
                      <>
                        <label className="flex items-start gap-2.5 cursor-pointer">
                          <input
                            type="radio"
                            name="assignMode"
                            checked={assignMode === 'all'}
                            onChange={() => setAssignMode('all')}
                            className="mt-0.5 text-[var(--ink-primary)]"
                          />
                          <div>
                            <span className="font-medium text-[var(--ink-primary)]">Group all existing chapters (Chapters 1 to {chapters.length}) into this Act</span>
                            <p className="text-[11px] text-[var(--ink-muted)]">Your current chapters will become Act I.</p>
                          </div>
                        </label>

                        <label className="flex items-start gap-2.5 cursor-pointer">
                          <input
                            type="radio"
                            name="assignMode"
                            checked={assignMode === 'none'}
                            onChange={() => setAssignMode('none')}
                            className="mt-0.5 text-[var(--ink-primary)]"
                          />
                          <div>
                            <span className="font-medium text-[var(--ink-primary)]">Start Act empty</span>
                            <p className="text-[11px] text-[var(--ink-muted)]">Leave existing chapters unassigned; you can move them into this Act later.</p>
                          </div>
                        </label>
                      </>
                    ) : (
                      <>
                        <label className="flex items-start gap-2.5 cursor-pointer">
                          <input
                            type="radio"
                            name="assignMode"
                            checked={assignMode === 'none'}
                            onChange={() => setAssignMode('none')}
                            className="mt-0.5 text-[var(--ink-primary)]"
                          />
                          <div>
                            <span className="font-medium text-[var(--ink-primary)]">Start Act empty (Recommended)</span>
                            <p className="text-[11px] text-[var(--ink-muted)]">Pen new chapters directly inside this Act or move chapters later.</p>
                          </div>
                        </label>

                        {chapters.some((c) => !c.actId) && (
                          <label className="flex items-start gap-2.5 cursor-pointer">
                            <input
                              type="radio"
                              name="assignMode"
                              checked={assignMode === 'unassigned'}
                              onChange={() => setAssignMode('unassigned')}
                              className="mt-0.5 text-[var(--ink-primary)]"
                            />
                            <div>
                              <span className="font-medium text-[var(--ink-primary)]">Move unassigned chapters ({chapters.filter((c) => !c.actId).length}) to this Act</span>
                              <p className="text-[11px] text-[var(--ink-muted)]">Automatically bundle floating chapters into this new Act.</p>
                            </div>
                          </label>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => {
                    setActModalOpen(false)
                    setEditingAct(null)
                  }}
                  className="px-3 py-1.5 text-xs text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded bg-[var(--ink-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-contrast)] hover:opacity-90 shadow-xs"
                >
                  {editingAct ? 'Save Changes' : 'Create Act'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Publication & Visibility Modal */}
      {pubModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => {
            if (!isUpdatingPub) setPubModalOpen(false)
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md h-[460px] max-h-[85vh] flex flex-col rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5 shrink-0 bg-[var(--bg-surface)]">
              <div>
                <h3 className="font-serif text-base sm:text-lg font-semibold text-[var(--ink-primary)]">
                  Publication &amp; Visibility
                </h3>
                <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                  Choose whether readers can view your story.
                </p>
              </div>
              <button
                type="button"
                disabled={isUpdatingPub}
                onClick={() => setPubModalOpen(false)}
                className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] rounded-lg hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer disabled:opacity-50"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Scrollable Form Content */}
            <form onSubmit={handleSavePublication} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto modal-scrollable-content px-5 py-4 space-y-3.5">
                {/* 1. Publication Status Dropdown */}
                <div>
                  <label className="block text-xs font-medium text-[var(--ink-primary)] mb-1">
                    Story Status
                  </label>
                  <DropdownSelect
                    portal={true}
                    size="sm"
                    value={modalPubStatus}
                    onChange={(val) => {
                      const nextPub = val as 'Published' | 'Draft' | 'Archived'
                      if (nextPub === 'Published' && chapters.length === 0) return
                      setModalPubStatus(nextPub)
                      if (nextPub === 'Published' && modalVisibility === 'Draft') {
                        setModalVisibility('Public')
                      } else if (nextPub !== 'Published') {
                        setModalVisibility('Draft')
                      }
                    }}
                    options={[
                      {
                        id: 'Published',
                        label: 'Published — Live to readers',
                        description: chapters.length === 0 ? 'Add at least 1 chapter first' : 'Visible based on Audience setting',
                        icon: <Globe className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />,
                        disabled: chapters.length === 0,
                      },
                      {
                        id: 'Draft',
                        label: 'Draft — Only visible to you',
                        description: 'Keep working privately in Writer Studio',
                        icon: <FileText className="h-3.5 w-3.5" />,
                      },
                      {
                        id: 'Archived',
                        label: 'Archived — Hidden shelf',
                        description: 'Remove from public reading & catalog',
                        icon: <Archive className="h-3.5 w-3.5" />,
                      },
                    ]}
                  />
                </div>

                {/* 2. Who Can Find It (Audience Visibility — visible always, disabled when Draft or Archived) */}
                <div>
                  <DropdownSelect
                    portal={true}
                    size="sm"
                    label="Audience Visibility"
                    disabled={modalPubStatus !== 'Published'}
                    placeholder="Private — Hidden while Draft/Archived"
                    helperText={
                      modalPubStatus !== 'Published'
                        ? `Disabled while story is ${modalPubStatus}. Publish to change visibility.`
                        : modalVisibility === 'Unlisted'
                          ? 'Hidden from search; readable only via direct link.'
                          : 'Discoverable in search, categories, and profile.'
                    }
                    value={
                      modalPubStatus === 'Published'
                        ? modalVisibility === 'Unlisted'
                          ? 'Unlisted'
                          : 'Public'
                        : ''
                    }
                    onChange={(val) => setModalVisibility(val as 'Public' | 'Unlisted')}
                    options={[
                      {
                        id: 'Public',
                        label: 'Public — Appears in search & catalog',
                        description: 'Listed on Discover, genres & your profile',
                        icon: <Eye className="h-3.5 w-3.5" />,
                      },
                      {
                        id: 'Unlisted',
                        label: 'Unlisted — Direct link only',
                        description: 'Hidden from search, readable via link',
                        icon: <Lock className="h-3.5 w-3.5" />,
                      },
                    ]}
                  />
                </div>

                {/* 3. Completion Status Dropdown */}
                <div>
                  <label className="block text-xs font-medium text-[var(--ink-primary)] mb-1">
                    Story Progress
                  </label>
                  <DropdownSelect
                    portal={true}
                    size="sm"
                    value={modalStatus}
                    onChange={(val) => setModalStatus(val as 'Ongoing' | 'Completed')}
                    options={STATUS_OPTIONS}
                  />
                </div>

                {/* Fixed-presence Contextual Notice Banner (prevents vertical layout shift) */}
                {chapters.length === 0 ? (
                  <div className="min-h-[42px] rounded-xl border border-amber-500/35 bg-amber-500/10 p-2.5 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-2">
                    <Info className="h-3.5 w-3.5 shrink-0" />
                    <span>Add at least 1 chapter before publishing this story to readers.</span>
                  </div>
                ) : isStoryPublished && modalPubStatus !== 'Published' ? (
                  <div className="min-h-[42px] rounded-xl border border-amber-500/35 bg-amber-500/10 p-2.5 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-2">
                    <Info className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      Changing to {modalPubStatus} will revert all chapters back to Draft and hide them from readers.
                    </span>
                  </div>
                ) : modalPubStatus === 'Published' && publishedChaptersCount === 0 ? (
                  <div className="min-h-[42px] rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-2.5 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span>Chapter 1 will automatically publish along with your story.</span>
                  </div>
                ) : (
                  <div className="min-h-[42px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-[11px] text-[var(--ink-muted)] flex items-center gap-2">
                    <Info className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {modalPubStatus === 'Published'
                        ? `Your ${publishedChaptersCount} published chapter(s) follow the visibility selected above.`
                        : `Your work stays private in Writer Studio while set to ${modalPubStatus}.`}
                    </span>
                  </div>
                )}
              </div>

              {/* Sticky Modal Footer Actions */}
              <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isUpdatingPub}
                  onClick={() => setPubModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  isLoading={isUpdatingPub}
                  disabled={isUpdatingPub || (modalPubStatus === 'Published' && chapters.length === 0)}
                >
                  {isUpdatingPub
                    ? modalPubStatus === 'Published' && publicationStatus !== 'Published'
                      ? 'Publishing...'
                      : 'Saving...'
                    : modalPubStatus === 'Published' && publicationStatus !== 'Published'
                      ? 'Publish Story'
                      : 'Save Settings'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Chapter Modal */}
      {newChapterModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-2xl space-y-4">
            <h3 className="font-serif text-lg font-semibold text-[var(--ink-primary)]">
              Create New Chapter
            </h3>
            <p className="text-xs text-[var(--ink-muted)]">
              Enter a working chapter title. You can change this at any time in the editor.
            </p>

            <form onSubmit={handleCreateChapter} className="space-y-4">
              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-[var(--ink-muted)] mb-1">
                  Chapter Title
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  value={newChapterTitle}
                  onChange={(e) => setNewChapterTitle(e.target.value)}
                  placeholder="e.g. The Station at Dawn"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                />
              </div>

              {/* Show Act selector ONLY if manuscript has Acts */}
              {acts.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-mono uppercase tracking-wider text-[var(--ink-muted)]">
                      Assign to Act
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setNewChapterModalOpen(false)
                        openCreateActModal()
                      }}
                      className="text-[11px] font-mono text-[var(--ink-primary)] underline hover:opacity-80"
                    >
                      + New Act
                    </button>
                  </div>
                  <select
                    value={targetActId}
                    onChange={(e) => setTargetActId(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                  >
                    <option value="">No Act (Unassigned)</option>
                    {acts.map((act) => (
                      <option key={act.id} value={act.id}>
                        Act {act.number}: {act.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setNewChapterModalOpen(false)}
                  className="px-3 py-1.5 text-xs text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded bg-[var(--ink-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-contrast)] hover:opacity-90 shadow-xs cursor-pointer"
                >
                  Create & Launch Editor
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Change Cover Modal */}
      {coverModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overscroll-contain animate-in fade-in duration-150"
          onClick={() => {
            if (!isSavingCover) setCoverModalOpen(false)
          }}
        >
          <div
            className="relative w-full max-w-md max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3.5rem)] flex flex-col rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden overscroll-contain animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 sm:px-6 py-4 shrink-0 bg-[var(--bg-surface)]">
              <div>
                <h3 className="font-serif text-lg font-semibold text-[var(--ink-primary)]">
                  Change Manuscript Cover
                </h3>
                <p className="font-mono text-xs text-[var(--ink-muted)] mt-0.5">
                  PNG/JPG files are auto-converted to WebP before uploading
                </p>
              </div>
              <button
                type="button"
                disabled={isSavingCover}
                onClick={() => setCoverModalOpen(false)}
                className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] rounded-lg hover:bg-[var(--bg-subtle)] transition cursor-pointer disabled:opacity-50"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Scrollable Content Body */}
            <div className="flex-1 overflow-y-auto modal-scrollable-content px-5 sm:px-6 py-4 sm:py-5 space-y-4">
              <CloudinaryImageUpload
                label="Select or Upload New Cover"
                folder="covers"
                currentImageUrl={coverUrl}
                recommendedDimensions="512 × 763 px"
                aspectRatioHint="Portrait"
                onImageUploaded={handleSaveNewCover}
                allowPlatformPicker={true}
              />
            </div>

            {/* Modal Sticky Footer */}
            <div className="flex justify-end items-center px-5 sm:px-6 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 shrink-0">
              <button
                type="button"
                disabled={isSavingCover}
                onClick={() => setCoverModalOpen(false)}
                className="rounded-lg px-4 py-1.5 text-xs font-mono font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition cursor-pointer disabled:opacity-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Story / Manuscript Details Bottom Slide-Up Drawer (80% screen height, matching /write/new UI) */}
      <AnimatePresence>
        {editStoryModalOpen && (
          <div className="fixed inset-0 z-50 flex flex-col justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => {
                if (!isSavingMetadata) closeEditStoryModal()
              }}
              className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            />

            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 32, stiffness: 320 }}
              onClick={(e) => e.stopPropagation()}
              style={{ height: `${editDrawerHeightPct}dvh`, maxHeight: '98dvh' }}
              className={`relative z-10 w-full flex flex-col rounded-t-2xl border-t border-[var(--border-strong)] bg-[var(--bg-canvas)] shadow-2xl overflow-hidden ${
                isResizingDrawer ? 'transition-none' : 'transition-[height] duration-150 ease-out'
              }`}
            >
              {/* Resizable Top Drag Handle + Compact Header */}
              <div className="shrink-0 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] px-4 sm:px-6 lg:px-8 pb-3">
                <div
                  role="separator"
                  aria-orientation="horizontal"
                  aria-label="Drag up or down to resize drawer height"
                  title="Drag up or down to resize height (double-click to toggle)"
                  onPointerDown={handleDrawerResizeStart}
                  onPointerMove={handleDrawerResizeMove}
                  onPointerUp={handleDrawerResizeEnd}
                  onPointerCancel={handleDrawerResizeEnd}
                  onDoubleClick={() => setEditDrawerHeightPct((h) => (h >= 94 ? 80 : 96))}
                  className="pt-2.5 pb-2 -mx-4 px-4 flex flex-col items-center justify-center gap-1 cursor-ns-resize touch-none select-none group"
                >
                  <span
                    className={`w-12 h-1.5 rounded-full transition-colors ${
                      isResizingDrawer
                        ? 'bg-[var(--ink-primary)]'
                        : 'bg-[var(--border-strong)] group-hover:bg-[var(--ink-muted)]'
                    }`}
                  />
                </div>
                <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Edit3 className="h-4 w-4 text-[var(--ink-secondary)] shrink-0" />
                      <h3 className="font-serif text-lg sm:text-xl font-semibold text-[var(--ink-primary)] truncate">
                        {editTitle.trim() ? editTitle : 'Edit Manuscript Details'}
                      </h3>
                    </div>
                    <p className="text-[11px] sm:text-xs text-[var(--ink-muted)] truncate">
                      Edit Manuscript Details — update cover, category, genre, synopsis, tags &amp; publishing options
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditDrawerHeightPct((h) => (h >= 94 ? 80 : 96))}
                      className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] rounded-lg hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                      title={editDrawerHeightPct >= 94 ? 'Restore 80% height' : 'Expand drawer height'}
                      aria-label={editDrawerHeightPct >= 94 ? 'Restore 80% height' : 'Expand drawer height'}
                    >
                      {editDrawerHeightPct >= 94 ? (
                        <Minimize2 className="h-4 w-4" />
                      ) : (
                        <Maximize2 className="h-4 w-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isSavingMetadata}
                      onClick={closeEditStoryModal}
                      className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] rounded-lg hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer disabled:opacity-50"
                      title="Close"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Scrollable Form Content matching New Story UI */}
              <form onSubmit={handleSaveStoryDetails} className="flex flex-col flex-1 min-h-0">
                <div className="flex-1 overflow-y-auto modal-scrollable-content px-3 sm:px-6 lg:px-8 py-4">
                  <div className="max-w-7xl mx-auto space-y-3 sm:space-y-4">
                    <MobileScreenSuggestionBanner storageKey="hatchpen_dismiss_desktop_suggestion_manage" />

                    <WorkHealthProgressBar
                      cover={editCover}
                      description={editDescription}
                      category={editCategory}
                      genre={editGenre}
                      tags={editTags}
                      defaultCoverAsset={defaultBookCover}
                    />

                    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 sm:p-5 shadow-2xs">
                      <div className="flex flex-col lg:flex-row gap-5 lg:gap-6 items-start">
                        {/* Right Column: Core Details + Tags + More Options */}
                        <div className="order-1 lg:order-2 flex-1 w-full min-w-0 space-y-3">
                          <div>
                            <label className="block text-[11px] sm:text-xs font-medium text-[var(--ink-primary)] mb-1">
                              Story Title <span className="text-red-500">*</span>
                            </label>
                            <input
                              type="text"
                              required
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              placeholder="Untitled Story"
                              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 sm:py-2 font-serif text-sm sm:text-base text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] placeholder-[var(--ink-faint)] transition-colors"
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div
                              ref={(el) => {
                                editSectionRefs.current.category = el
                              }}
                              className={`rounded-lg transition-all ${
                                highlightedEditSection === 'category' ? 'ring-2 ring-amber-500/50 bg-amber-500/5 p-1.5 -m-1.5' : ''
                              }`}
                            >
                              <label className="block text-[11px] sm:text-xs font-medium text-[var(--ink-primary)] mb-1">
                                Category <span className="text-red-500">*</span>
                              </label>
                              <Combobox
                                options={categoryOptions}
                                value={editCategory}
                                onChange={handleEditCategoryChange}
                                placeholder="Select category (required)..."
                                size="sm"
                              />
                            </div>

                            <div
                              ref={(el) => {
                                editSectionRefs.current.genre = el
                              }}
                              className={`rounded-lg transition-all ${
                                highlightedEditSection === 'genre' ? 'ring-2 ring-amber-500/50 bg-amber-500/5 p-1.5 -m-1.5' : ''
                              }`}
                            >
                              <label className="block text-[11px] sm:text-xs font-medium text-[var(--ink-primary)] mb-1">
                                Primary Genre <span className="text-red-500">*</span>
                              </label>
                              <Combobox
                                options={genreOptions}
                                value={editGenre}
                                onChange={handleEditGenreChange}
                                placeholder="Select genre (required)..."
                                size="sm"
                              />
                            </div>
                          </div>

                          <div
                            ref={(el) => {
                              editSectionRefs.current.synopsis = el
                            }}
                            className={`rounded-lg transition-all ${
                              highlightedEditSection === 'synopsis' ? 'ring-2 ring-amber-500/50 bg-amber-500/5 p-1.5 -m-1.5' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <label className="block text-[11px] sm:text-xs font-medium text-[var(--ink-primary)]">
                                Synopsis <span className="text-red-500">*</span>
                              </label>
                              {(() => {
                                const words = countSynopsisWords(editDescription)
                                const meetsMin = words >= MIN_SYNOPSIS_WORDS
                                return (
                                  <span
                                    className={`text-[11px] ${
                                      words === 0
                                        ? 'text-[var(--ink-muted)]'
                                        : meetsMin
                                        ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                        : 'text-amber-600 dark:text-amber-400 font-medium'
                                    }`}
                                  >
                                    {words}/{MIN_SYNOPSIS_WORDS} words min
                                  </span>
                                )
                              })()}
                            </div>
                            <textarea
                              rows={3}
                              value={editDescription}
                              onChange={(e) => setEditDescription(e.target.value)}
                              placeholder="Write a compelling synopsis for readers (at least 50 words recommended for 100% Story Health)..."
                              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-xs text-[var(--ink-primary)] leading-relaxed focus:outline-none focus:border-[var(--ink-primary)] placeholder-[var(--ink-faint)] transition-colors resize-y"
                            />
                          </div>

                          <div
                            ref={(el) => {
                              editSectionRefs.current.tags = el
                            }}
                            className={`space-y-1.5 rounded-lg transition-all ${
                              highlightedEditSection === 'tags' ? 'ring-2 ring-amber-500/50 bg-amber-500/5 p-1.5 -m-1.5' : ''
                            }`}
                          >
                            <label className="block text-[11px] sm:text-xs font-medium text-[var(--ink-primary)]">
                              Tags <span className="font-normal text-[var(--ink-muted)]">(Optional)</span>
                            </label>

                            {editTags.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1">
                                {editTags.map((tag) => (
                                  <span
                                    key={tag}
                                    className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--ink-primary)]"
                                  >
                                    <span>{tag}</span>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveEditTag(tag)}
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
                                value={editTagInput}
                                onChange={(e) => setEditTagInput(e.target.value)}
                                onKeyDown={handleKeyDownEditTag}
                                placeholder="Add a tag and press Enter..."
                                className="flex-1 min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] placeholder-[var(--ink-faint)]"
                              />
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => handleAddEditTag(editTagInput)}
                                disabled={!editTagInput.trim()}
                              >
                                Add
                              </Button>
                            </div>

                            <div className="flex flex-wrap items-center gap-1">
                              {POPULAR_SUGGESTIONS.map((sug) => {
                                const isAdded = editTags.some((t) => t.toLowerCase() === sug.toLowerCase())
                                return (
                                  <button
                                    key={sug}
                                    type="button"
                                    onClick={() => handleAddEditTag(sug)}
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

                          <ManuscriptMoreOptionsCard
                            subtitle={editSubtitle}
                            onSubtitleChange={setEditSubtitle}
                            language={editLanguage}
                            onLanguageChange={setEditLanguage}
                            status={editStatus}
                            onStatusChange={setEditStatus}
                            visibility={editVisibility}
                            onVisibilityChange={setEditVisibility}
                            isMature={editIsMature}
                            onIsMatureChange={setEditIsMature}
                            languageOptions={LANGUAGE_OPTIONS}
                            statusOptions={STATUS_OPTIONS}
                            visibilityOptions={VISIBILITY_OPTIONS}
                          />
                        </div>

                        {/* Left Column: Cover Uploader */}
                        <aside
                          ref={(el) => {
                            editSectionRefs.current.cover = el as any
                          }}
                          className={`order-2 lg:order-1 w-56 sm:w-64 lg:w-72 mx-auto lg:mx-0 shrink-0 space-y-2 rounded-lg transition-all ${
                            highlightedEditSection === 'cover' ? 'ring-2 ring-amber-500/50 bg-amber-500/5 p-1.5 -m-1.5' : ''
                          }`}
                        >
                          <CloudinaryImageUpload
                            label="Cover"
                            currentImageUrl={editCover}
                            coverMaxWidthClass="max-w-[230px] sm:max-w-[280px]"
                            deferUpload={true}
                            allowRemove={!(!editCover || editCover === defaultBookCover || editCover.includes('default-book-cover'))}
                            onFileSelected={(file, previewUrl) => {
                              setPendingEditCoverFile(file)
                              setEditCover(previewUrl)
                            }}
                            onImageUploaded={(url) => {
                              setPendingEditCoverFile(null)
                              setEditCover(url)
                            }}
                            onImageRemoved={() => {
                              setPendingEditCoverFile(null)
                              setEditCover(defaultBookCover)
                              showToast('Custom cover removed — default cover restored.', 'info')
                            }}
                            folder="covers"
                            recommendedDimensions="512 × 763 px"
                            aspectRatioHint="Portrait"
                            maxSizeMb={10}
                            allowPlatformPicker={true}
                          />
                        </aside>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Sticky Bottom Drawer Footer */}
                <div className="border-t border-[var(--border-subtle)] px-4 sm:px-6 lg:px-8 py-3 bg-[var(--bg-surface)] shrink-0">
                  <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleResetEditDetails}
                      leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                      disabled={
                        isSavingMetadata ||
                        !(() => {
                          const base =
                            storedWorkSnapshot ||
                            buildManuscriptSnapshot(
                              {
                                ...work,
                                synopsis: liveMeta.synopsis || work?.synopsis || work?.description || '',
                                category: liveMeta.category || work?.category || '',
                                genre: liveMeta.genre || work?.genre || '',
                                tags: Array.isArray(liveMeta.tags) ? liveMeta.tags : work?.tags || [],
                                cover: coverUrl || work?.cover || defaultBookCover,
                              },
                              defaultBookCover
                            )
                          return !areManuscriptSnapshotsEqual(
                            {
                              title: editTitle,
                              subtitle: editSubtitle,
                              description: editDescription,
                              category: editCategory,
                              genre: editGenre,
                              cover: editCover,
                              tags: editTags,
                              language: editLanguage,
                              status: editStatus,
                              visibility: editVisibility,
                              isMature: editIsMature,
                              pendingFile: pendingEditCoverFile,
                            },
                            base
                          )
                        })()
                      }
                    >
                      Reset
                    </Button>

                    <div className="flex items-center gap-2.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={closeEditStoryModal}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        isLoading={isSavingMetadata}
                        disabled={!editTitle.trim() || !editCategory.trim() || !editGenre.trim() || isSavingMetadata}
                      >
                        Save Manuscript Changes
                      </Button>
                    </div>
                  </div>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Act Confirmation Modal */}
      {deleteActTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-xl bg-red-500/10 text-red-600 shrink-0">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-serif text-lg font-semibold text-[var(--ink-primary)]">
                  Delete Act?
                </h3>
                <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                  Are you sure you want to delete <span className="font-semibold text-[var(--ink-primary)] font-serif">"{deleteActTarget.title}"</span>?
                </p>
              </div>
            </div>

            {/* Informational Banner */}
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 dark:bg-amber-950/20 p-3.5 flex items-start gap-3 text-xs">
              <Info className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-amber-900 dark:text-amber-200">
                  Chapters will NOT be deleted
                </p>
                <p className="text-[11px] leading-relaxed text-[var(--ink-secondary)]">
                  Yeh Act delete karne se kewal Act delete hoga, chapters delete nahi honge. Is Act ke andar ke tamaam {deleteActTarget.chapterCount} chapter(s) manuscript mein <strong>Unassigned Chapters</strong> ke taur par mehfooz rahenge.
                </p>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                disabled={isDeletingAct}
                onClick={() => setDeleteActTarget(null)}
                className="px-4 py-2 rounded-lg text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingAct}
                onClick={handleConfirmDeleteAct}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                {isDeletingAct ? 'Deleting...' : 'Delete Act'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Immediate Opening Editor Transition Feedback Overlay */}
      {isOpeningEditor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-canvas)]/75 backdrop-blur-xs animate-in fade-in duration-100">
          <div className="flex items-center gap-3 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-4 shadow-2xl font-mono text-xs text-[var(--ink-primary)]">
            <span className="h-4 w-4 rounded-full border-2 border-[var(--ink-primary)] border-t-transparent animate-spin shrink-0" />
            <span className="font-semibold">Opening Chapter Editor...</span>
          </div>
        </div>
      )}

      {/* Manuscript Lore Bible Modal */}
      {loreBibleModalOpen && work && (
        <StoryLoreModal
          isOpen={loreBibleModalOpen}
          onClose={() => setLoreBibleModalOpen(false)}
          workId={work.id}
          initialTab="bible"
        />
      )}

      {/* Chapter Lore Notes & Hyperlinks Manager Modal */}
      {activeLoreChapter && (
        <StoryLoreModal
          isOpen={Boolean(activeLoreChapter)}
          onClose={() => setActiveLoreChapter(null)}
          content={activeLoreChapter.content || ''}
          workId={work?.id}
          chapterId={activeLoreChapter.id}
          onUpdateContent={async (newContent) => {
            await handleUpdateChapterContent(activeLoreChapter.id, newContent)
          }}
        />
      )}

      {/* Delete Entire Manuscript Confirmation Modal */}
      {deleteWorkModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-xl bg-red-500/10 text-red-600 shrink-0">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-serif text-lg font-semibold text-[var(--ink-primary)]">
                  Delete Manuscript?
                </h3>
                <p className="text-xs text-[var(--ink-muted)] mt-1">
                  Are you sure you want to permanently delete <span className="font-semibold text-[var(--ink-primary)] font-serif">"{work.title}"</span>?
                </p>
              </div>
            </div>

            {/* Warning Banner */}
            {isContestLocked ? (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 flex items-start gap-3 text-xs">
                <Lock className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold text-amber-900 dark:text-amber-200">
                    Contest Participant Locked
                  </p>
                  <p className="text-[11px] leading-relaxed text-amber-900/80 dark:text-amber-200/80">
                    This story has been entered into {contestTitle}. Contest manuscripts are permanently locked from deletion to maintain leaderboard and reader voting integrity.
                  </p>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 dark:bg-red-950/20 p-3.5 flex items-start gap-3 text-xs">
                <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold text-red-700 dark:text-red-300">
                    This action cannot be undone
                  </p>
                  <p className="text-[11px] leading-relaxed text-[var(--ink-secondary)]">
                    This will permanently delete this manuscript, all {chapters.length} chapter(s), {acts.length} act(s), lore hyperlinks, comments, bookmarks, and reader analytics.
                  </p>
                </div>
              </div>
            )}

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                disabled={isDeletingWork}
                onClick={() => setDeleteWorkModalOpen(false)}
                className="px-4 py-2 rounded-lg text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
              >
                {isContestLocked ? 'Close' : 'Cancel'}
              </button>
              {!isContestLocked && (
                <button
                  type="button"
                  disabled={isDeletingWork}
                  onClick={handleDeleteManuscript}
                  className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 shadow-xs transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isDeletingWork && <span className="h-3.5 w-3.5 rounded-full border-2 border-white border-t-transparent animate-spin shrink-0" />}
                  <span>{isDeletingWork ? 'Deleting...' : 'Permanently Delete'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <PromoteStoryModal
        isOpen={isPromoteModalOpen}
        onClose={() => setIsPromoteModalOpen(false)}
        work={
          work
            ? {
                ...work,
                publicationStatus,
                publication_status: publicationStatus.toLowerCase(),
                visibility,
                chapters,
              }
            : null
        }
        onStoryPublished={async () => {
          setPublicationStatus('Published')
          setVisibility('Public')
          setChapters((prev) => prev.map((c) => ({ ...c, status: 'published' })))
          chapters.forEach((c) => {
            if (c.status !== 'published') {
              updateChapterContent(
                work.id,
                c.id,
                c.title || 'Chapter',
                c.content || '',
                'published',
                c.bannerImage
              )
            }
          })
          if (work) {
            work.publicationStatus = 'Published'
            work.visibility = 'Public'
          }
          clearClientStoryCache(work.id)
          if (work.slug) clearClientStoryCache(work.slug)
          showToast('Story and all chapters published! Choose a boost package.')
          await Promise.all([
            reloadWriterWorksFromDb?.(),
            reloadWorksFromDb?.({ force: true }),
          ])
          await router.invalidate()
        }}
      />

    </div>
  )
}
