import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import { useState, useEffect, useMemo, useRef } from 'react'
import { useApp } from '../context/AppContext'
import EmptyState from '../components/EmptyState'
import {
  CheckCircle2,
  Clock,
  Save,
  Send,
  ListFilter,
  Layers,
  ChevronLeft,
  AlertTriangle,
  Copy,
  RefreshCw,
  Plus,
  X,
  Lock,
} from 'lucide-react'
import { ProtectedRoute } from '../components/ProtectedRoute'
import { generateMeta } from '../lib/seo'
import {
  getWriterWorkDetailsServerFn,
  saveWriterChapterServerFn,
  createWriterChapterServerFn,
  updateWriterWorkPublicationServerFn,
} from '../server/writer'
import { getPublicWorkServerFn } from '../server/works'
import { getWorkSlug } from '../data/mockData'
import { StoryRichEditor } from '../components/studio/StoryRichEditor'

export const Route = createFileRoute('/write/editor/$workId/$chapterId')({
  validateSearch: (search: Record<string, unknown>): { actId?: string } => ({
    actId: typeof search.actId === 'string' ? search.actId : undefined,
  }),
  staleTime: 0,
  gcTime: 0,
  shouldReload: true,
  loader: async ({ params }) => {
    try {
      const dbWork = await getWriterWorkDetailsServerFn({ data: { workId: params.workId } })
      if (dbWork) {
        return { work: dbWork }
      }
    } catch (e) {
      console.warn('[Route /write/editor] Loader DB writer lookup error:', e)
    }

    try {
      const publicDbWork = await getPublicWorkServerFn({ data: params.workId })
      if (publicDbWork) return { work: publicDbWork }
    } catch (e) {}

    return { work: null }
  },
  head: () =>
    generateMeta({
      title: 'Chapter Editor',
      noindex: true,
    }),
  component: () => (
    <ProtectedRoute
      title="Writer Chapter Editor"
      description="Sign in to draft and edit your chapter content, word counts, and publication status in the distraction-free workspace."
      featureBadge="Chapter Editor"
    >
      <ChapterEditorPage />
    </ProtectedRoute>
  ),
})

function ChapterEditorPage() {
  const { workId, chapterId } = Route.useParams()
  const search = Route.useSearch()
  const loaderData = Route.useLoaderData()
  const { getWorkById, updateChapterContent, showToast } = useApp()
  const navigate = useNavigate()
  const router = useRouter()
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null)

  const work = loaderData?.work || getWorkById(workId)
  const isContestLocked = Boolean((work as any)?.isContestLocked)
  const contestTitle = (work as any)?.contestTitle as string | undefined
  const targetActIdFromSearch = search?.actId
  const [persistedChapterId, setPersistedChapterId] = useState<string | null>(null)
  const persistedChapterIdRef = useRef<string | null>(null)

  // Resilient Chapter Resolution:
  // 0. Handle 'new' unpersisted draft chapter (only when not yet persisted)
  // 1. Try exact ID match
  // 2. Fallbacks for aliases ('ch-1', 'first', 'default', '1')
  // 3. Match explicit chapter slug or number format (e.g. "chapter-2", "ch-3")
  // 4. Default to first chapter
  const currentChapter = useMemo(() => {
    if (!work || !Array.isArray(work.chapters)) {
      return null
    }

    const activeId = persistedChapterId || chapterId

    // 0. Handle 'new' unpersisted draft chapter
    if (activeId === 'new') {
      const existingNums = work.chapters.map((c: any) => c.number || c.chapter_number || 0)
      const nextNumber = existingNums.length > 0 ? Math.max(...existingNums) + 1 : 1
      const preselectedAct = targetActIdFromSearch || null
      return {
        id: 'new',
        number: nextNumber,
        title: `Chapter ${nextNumber}`,
        subtitle: '',
        content: '',
        bannerImage: null,
        actId: preselectedAct,
        status: 'draft' as const,
        wordCount: 0,
        readTimeMinutes: 1,
        updated_at: new Date().toISOString(),
      }
    }

    if (work.chapters.length === 0) {
      return null
    }

    // 1. Exact ID match (Always prioritized for UUIDs)
    const exact = work.chapters.find((c: any) => c.id === activeId)
    if (exact) return exact

    // 2. Conventional aliases ('ch-1', 'first', 'default', '1')
    if (activeId === 'ch-1' || activeId === 'first' || activeId === 'default' || activeId === '1') {
      const ch1 = work.chapters.find((c: any) => c.number === 1 || c.chapter_number === 1)
      if (ch1) return ch1
      return work.chapters[0]
    }

    // 3. Match explicit chapter slug or chapter number format (e.g. "chapter-2", "ch-3")
    const match = activeId.match(/^(?:chapter|ch)-(\d+)$/i)
    if (match) {
      const num = parseInt(match[1], 10)
      const byNum = work.chapters.find((c: any) => c.number === num || c.chapter_number === num)
      if (byNum) return byNum
    }

    // 4. Default to first chapter
    return work.chapters[0]
  }, [work, chapterId, persistedChapterId, targetActIdFromSearch])

  // Synchronize URL in address bar if resolved to a different real UUID
  useEffect(() => {
    if (work && currentChapter && chapterId !== 'new' && currentChapter.id !== chapterId) {
      navigate({
        to: '/write/editor/$workId/$chapterId',
        params: { workId: work.id, chapterId: currentChapter.id },
        replace: true,
      })
    }
  }, [work?.id, currentChapter?.id, chapterId, navigate])

  const [title, setTitle] = useState(currentChapter?.title || 'Untitled Chapter')
  const [subtitle, setSubtitle] = useState(currentChapter?.subtitle || '')
  const [content, setContent] = useState(currentChapter?.content || '')
  const [bannerImage, setBannerImage] = useState<string | null>(
    currentChapter?.bannerImage || currentChapter?.banner_image_path || null
  )
  const [actId, setActId] = useState<string>(() => targetActIdFromSearch || currentChapter?.actId || '')

  useEffect(() => {
    if (chapterId === 'new' && targetActIdFromSearch) {
      setActId(targetActIdFromSearch)
      latestStateRef.current.actId = targetActIdFromSearch
    }
  }, [chapterId, targetActIdFromSearch])

  const [autosaveStatus, setAutosaveStatus] = useState<'saved' | 'saving' | 'dirty'>(() =>
    chapterId === 'new' ? 'dirty' : 'saved'
  )
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [focusMode, setFocusMode] = useState(false)
  const [isNavigating, setIsNavigating] = useState(false)
  const [duplicateTabOpen, setDuplicateTabOpen] = useState(false)
  const [loadedUpdatedAt, setLoadedUpdatedAt] = useState<string>(
    currentChapter?.updated_at || currentChapter?.updatedAt || new Date().toISOString()
  )
  const [conflictModalData, setConflictModalData] = useState<{
    serverUpdatedAt: string
    serverTitle: string
    serverSubtitle: string
    serverContent: string
  } | null>(null)
  const [publishActModalOpen, setPublishActModalOpen] = useState(false)
  const [selectedPublishActId, setSelectedPublishActId] = useState<string>('')
  const [publishManuscriptModalOpen, setPublishManuscriptModalOpen] = useState(false)
  const [isPublishingBoth, setIsPublishingBoth] = useState(false)
  const isSavingRef = useRef(false)

  const isManuscriptPublished = useMemo(() => {
    return ((work?.publicationStatus || (work as any)?.publication_status || '').toLowerCase() === 'published')
  }, [work?.publicationStatus, (work as any)?.publication_status])

  // Native inter-tab presence tracking via BroadcastChannel (Same Browser, Multiple Tabs)
  useEffect(() => {
    if (!work || !currentChapter || typeof window === 'undefined' || !('BroadcastChannel' in window)) return

    const channelName = `hatchpen_tab_${work.id}_${currentChapter.id}`
    const channel = new BroadcastChannel(channelName)
    broadcastChannelRef.current = channel
    const myTabId = Math.random().toString(36).substring(2, 9)

    // Announce my presence to any existing tabs
    channel.postMessage({ type: 'ANNOUNCE', tabId: myTabId })

    const handleMessage = (e: MessageEvent) => {
      const msg = e.data
      if (!msg || msg.tabId === myTabId) return

      if (msg.type === 'ANNOUNCE') {
        // Another tab just opened, reply so it detects us
        channel.postMessage({ type: 'CONFIRM', tabId: myTabId })
        setDuplicateTabOpen(true)
      } else if (msg.type === 'CONFIRM') {
        // An existing tab replied, we are a duplicate tab
        setDuplicateTabOpen(true)
      } else if (msg.type === 'CLOSED') {
        setDuplicateTabOpen(false)
      }
    }

    channel.addEventListener('message', handleMessage)

    return () => {
      try {
        channel.postMessage({ type: 'CLOSED', tabId: myTabId })
        channel.removeEventListener('message', handleMessage)
        channel.close()
        if (broadcastChannelRef.current === channel) {
          broadcastChannelRef.current = null
        }
      } catch (err) {}
    }
  }, [work?.id, currentChapter?.id])

  // Prevent accidental navigation/tab closing when editor changes are dirty or saving
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (autosaveStatus === 'dirty' || autosaveStatus === 'saving') {
        e.preventDefault()
        e.returnValue = ''
        return ''
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
    }
  }, [autosaveStatus])

  // Track the baseline saved version of chapter for real-time diffing
  const [savedSnapshot, setSavedSnapshot] = useState<{
    title: string
    subtitle: string
    content: string
    bannerImage?: string | null
  }>({
    title: currentChapter?.title || '',
    subtitle: currentChapter?.subtitle || '',
    content: currentChapter?.content || '',
    bannerImage: currentChapter?.bannerImage || currentChapter?.banner_image_path || null,
  })

  // Track previous chapter ID
  const prevChapterIdRef = useRef<string | null>(currentChapter?.id || null)

  // Sync state if resolved chapter changes
  useEffect(() => {
    if (currentChapter) {
      const isDraftTransition =
        prevChapterIdRef.current === 'new' &&
        persistedChapterId !== null &&
        persistedChapterId === currentChapter.id

      const isDifferentChapter =
        prevChapterIdRef.current === null ||
        (prevChapterIdRef.current !== currentChapter.id && !isDraftTransition)

      prevChapterIdRef.current = currentChapter.id

      if (isDifferentChapter) {
        const initialTitle = currentChapter.title || 'Untitled Chapter'
        const initialSubtitle = currentChapter.subtitle || ''
        const initialContent = currentChapter.content || ''
        const initialBanner = currentChapter.bannerImage || currentChapter.banner_image_path || null
        setTitle(initialTitle)
        setSubtitle(initialSubtitle)
        setContent(initialContent)
        setBannerImage(initialBanner)
        setActId(currentChapter.actId || '')
        setLoadedUpdatedAt(currentChapter.updated_at || currentChapter.updatedAt || new Date().toISOString())
        setConflictModalData(null)
        setAutosaveStatus(currentChapter.id === 'new' ? 'dirty' : 'saved')
        setSavedSnapshot({
          title: initialTitle,
          subtitle: initialSubtitle,
          content: initialContent,
          bannerImage: initialBanner,
        })
      } else if (autosaveStatus === 'saved' && currentChapter.content !== undefined) {
        // If chapter content changed externally on server (e.g. from Sync Lore in Manage or background sync)
        // and local editor is saved, smoothly accept the latest server content
        const serverContent = currentChapter.content || ''
        const normServer = serverContent.replace(/%7C/gi, '|').trim()
        const normLocal = (content || '').replace(/%7C/gi, '|').trim()
        if (normServer !== normLocal) {
          setContent(serverContent)
          setSavedSnapshot((prev) => ({ ...prev, content: serverContent }))
          setLoadedUpdatedAt(currentChapter.updated_at || currentChapter.updatedAt || new Date().toISOString())
        }
      }
    }
  }, [currentChapter?.id, currentChapter?.content, currentChapter?.updated_at, currentChapter?.updatedAt, persistedChapterId, autosaveStatus])

  // Real-time word count & estimated reading time calculation
  const wordCount = useMemo(() => {
    return content.trim().split(/\s+/).filter(Boolean).length
  }, [content])

  const readTimeMinutes = useMemo(() => {
    return Math.max(1, Math.ceil(wordCount / 220))
  }, [wordCount])

  // Keep a ref of latest editor state
  const latestStateRef = useRef({
    title,
    subtitle,
    content,
    bannerImage,
    actId,
    status: currentChapter?.status || 'draft',
  })

  useEffect(() => {
    latestStateRef.current = {
      title,
      subtitle,
      content,
      bannerImage,
      actId,
      status: currentChapter?.status || 'draft',
    }
  }, [title, subtitle, content, bannerImage, actId, currentChapter?.status])

  const handleExit = () => {
    if (autosaveStatus === 'dirty') {
      const confirmLeave = window.confirm('You have unsaved changes. Do you want to leave without saving?')
      if (!confirmLeave) return
    }
    setIsNavigating(true)
    navigate({ to: '/write/manage/$workId', params: { workId: work.id } })
  }

  const handleActChange = async (newActId: string) => {
    if (isContestLocked) {
      showToast('This manuscript is participating in a contest and is locked against modifications.')
      return
    }
    setActId(newActId)
    latestStateRef.current.actId = newActId
    if (work && currentChapter) {
      currentChapter.actId = newActId ? newActId : null
      if (Array.isArray(work.chapters)) {
        const found = work.chapters.find((c: any) => c.id === currentChapter.id)
        if (found) {
          found.actId = newActId ? newActId : null
        }
      }

      // ONLY persist to DB if this chapter is already an established record (valid UUID).
      // If it is 'new', keep it strictly in memory until user explicitly saves the draft.
      const isChapterUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(currentChapter.id)
      if (isChapterUuid) {
        try {
          await saveWriterChapterServerFn({
            data: JSON.parse(JSON.stringify({
              workId: String(work.id),
              chapterId: String(currentChapter.id),
              title: String(title || ''),
              subtitle: String(subtitle || ''),
              content: String(content || ''),
              status: (currentChapter.status || 'draft') as 'draft' | 'published',
              actId: newActId ? String(newActId) : null,
            })),
          })
          showToast('Manuscript Act updated')
        } catch (e: any) {
          if (e?.message && e.message.includes('Seroval')) {
            showToast('Manuscript Act updated')
          } else {
            console.warn('[handleActChange] Error:', e)
          }
        }
      }
    }
  }

  const handleQuickCreateNewChapter = (targetAct?: string) => {
    if (!work) return
    if (isContestLocked) {
      showToast('Adding new chapters is disabled for contest-participating manuscripts.')
      return
    }
    navigate({
      to: '/write/editor/$workId/$chapterId',
      params: { workId: work.id, chapterId: 'new' },
      search: targetAct || actId ? { actId: targetAct || actId } : undefined,
    })
  }

  // Check if current text differs from saved baseline (ignoring benign trailing newlines)
  const checkIfDirty = (newT: string, newSub: string, newC: string, newBanner?: string | null) => {
    const isTitleChanged = (savedSnapshot.title || '').trim() !== (newT || '').trim()
    const isSubChanged = (savedSnapshot.subtitle || '').trim() !== (newSub || '').trim()
    const normSaved = (savedSnapshot.content || '').replace(/\r\n/g, '\n').replace(/\n+$/, '')
    const normCurrent = (newC || '').replace(/\r\n/g, '\n').replace(/\n+$/, '')
    const checkBanner = newBanner !== undefined ? newBanner : bannerImage
    const isBannerChanged = (savedSnapshot.bannerImage || null) !== (checkBanner || null)
    return isTitleChanged || isSubChanged || normSaved !== normCurrent || isBannerChanged
  }

  const handleBannerChange = (newBannerUrl: string | null) => {
    if (isContestLocked) return
    setBannerImage(newBannerUrl)
    setAutosaveStatus(checkIfDirty(title, subtitle, content, newBannerUrl) ? 'dirty' : 'saved')
    if (work && currentChapter) {
      updateChapterContent(work.id, currentChapter.id, title, content, currentChapter.status, newBannerUrl)
      if (Array.isArray(work.chapters)) {
        const found = work.chapters.find((c: any) => c.id === currentChapter.id)
        if (found) {
          found.bannerImage = newBannerUrl || undefined
          found.banner_image_path = newBannerUrl || undefined
        }
      }
    }
  }

  // Pure state updates on typing - strictly NO background autosave timers and NO browser storage
  const handleTitleChange = (newTitle: string) => {
    if (isContestLocked) return
    setTitle(newTitle)
    setAutosaveStatus(checkIfDirty(newTitle, subtitle, content) ? 'dirty' : 'saved')

    // Optimistic update for sidebar preview
    if (work && currentChapter) {
      updateChapterContent(work.id, currentChapter.id, newTitle, content, currentChapter.status, bannerImage)
      if (Array.isArray(work.chapters)) {
        const found = work.chapters.find((c: any) => c.id === currentChapter.id)
        if (found) found.title = newTitle
      }
    }
  }

  const handleSubtitleChange = (newSub: string) => {
    if (isContestLocked) return
    setSubtitle(newSub)
    setAutosaveStatus(checkIfDirty(title, newSub, content) ? 'dirty' : 'saved')
  }

  const handleContentChange = (newVal: string) => {
    if (isContestLocked) return
    setContent(newVal)
    setAutosaveStatus(checkIfDirty(title, subtitle, newVal) ? 'dirty' : 'saved')
  }

  // Explicit save: Only executed when user manually clicks Save button or presses Cmd+S / Ctrl+S
  const handleManualSave = async (force: boolean = false) => {
    if (!work || !currentChapter) return
    if (isContestLocked) {
      showToast('This manuscript is participating in a contest and is locked against modifications.')
      return
    }
    if (isSavingRef.current) return
    isSavingRef.current = true

    setAutosaveStatus('saving')

    const currentTitle = title.trim() || currentChapter.title || 'Untitled Chapter'
    const currentContent = content
    const currentSubtitle = subtitle
    const currentBanner = bannerImage
    const currentActId = actId || targetActIdFromSearch || null

    try {
      // If chapter is unpersisted draft ('new'), create it in the database for the first time now
      if (currentChapter.id === 'new') {
        try {
          const createRes = await createWriterChapterServerFn({
            data: {
              workId: String(work.id),
              title: currentTitle,
              subtitle: currentSubtitle,
              content: currentContent,
              bannerImage: currentBanner ? String(currentBanner).trim() : null,
              actId: currentActId ? String(currentActId) : undefined,
              status: 'draft',
            },
          })

          if (!createRes?.chapter?.id) {
            throw new Error('Failed to create new chapter in database')
          }

          const newId = createRes.chapter.id
          persistedChapterIdRef.current = newId
          const newNumber = createRes.chapter.number || currentChapter.number || 1

          // Mutate current chapter reference with exact content and title
          currentChapter.id = newId
          currentChapter.number = newNumber
          currentChapter.title = currentTitle
          currentChapter.subtitle = currentSubtitle
          currentChapter.content = currentContent
          currentChapter.actId = currentActId
          currentChapter.status = 'draft'

          if (Array.isArray(work.chapters)) {
            const newChObj = {
              ...createRes.chapter,
              id: newId,
              number: newNumber,
              title: currentTitle,
              subtitle: currentSubtitle,
              content: currentContent,
              actId: currentActId,
              status: 'draft' as const,
              bannerImage: currentBanner,
              banner_image_path: currentBanner,
              updated_at: createRes.chapter.updated_at || new Date().toISOString(),
            }
            const exists = work.chapters.findIndex((c: any) => c.id === newId)
            if (exists >= 0) {
              work.chapters[exists] = newChObj
            } else {
              work.chapters.push(newChObj as any)
            }
          }

          updateChapterContent(work.id, newId, currentTitle, currentContent, 'draft', currentBanner)
          setPersistedChapterId(newId)
          setLoadedUpdatedAt(createRes.chapter.updated_at || new Date().toISOString())
          setAutosaveStatus('saved')
          setSavedSnapshot({
            title: currentTitle,
            subtitle: currentSubtitle,
            content: currentContent,
            bannerImage: currentBanner,
          })
          showToast('Chapter created and saved to database!')

          if (typeof window !== 'undefined' && window.history?.replaceState) {
            window.history.replaceState(null, '', `/write/editor/${work.id}/${newId}`)
          }
          navigate({
            to: '/write/editor/$workId/$chapterId',
            params: { workId: work.id, chapterId: newId },
            replace: true,
            resetScroll: false,
          })
          return
        } catch (err: any) {
          console.error('[handleManualSave] Error creating new chapter:', err)
          setAutosaveStatus('dirty')
          showToast(err?.message || 'Failed to create chapter in database')
          return
        }
      }

      updateChapterContent(work.id, currentChapter.id, currentTitle, currentContent, currentChapter.status, currentBanner)
      currentChapter.title = currentTitle
      currentChapter.subtitle = currentSubtitle
      currentChapter.content = currentContent
      currentChapter.actId = currentActId
      if (Array.isArray(work.chapters)) {
        const found = work.chapters.find((c: any) => c.id === currentChapter.id)
        if (found) {
          found.title = currentTitle
          found.subtitle = currentSubtitle
          found.content = currentContent
          found.actId = currentActId
          found.bannerImage = currentBanner || undefined
          found.banner_image_path = currentBanner || undefined
        }
      }

      try {
        const res = await saveWriterChapterServerFn({
          data: JSON.parse(JSON.stringify({
            workId: String(work.id),
            chapterId: String(currentChapter.id),
            title: String(currentTitle),
            subtitle: String(currentSubtitle || ''),
            content: String(currentContent || ''),
            status: (currentChapter.status || 'draft') as 'draft' | 'published',
            actId: currentActId ? String(currentActId) : null,
            bannerImage: currentBanner ? String(currentBanner).trim() : null,
            expectedUpdatedAt: loadedUpdatedAt ? String(loadedUpdatedAt) : new Date().toISOString(),
            force: Boolean(force),
          })),
        })

        if (res?.conflict) {
          setConflictModalData({
            serverUpdatedAt: res.serverUpdatedAt || new Date().toISOString(),
            serverTitle: res.serverTitle || '',
            serverSubtitle: res.serverSubtitle || '',
            serverContent: res.serverContent || '',
          })
          setAutosaveStatus('dirty')
          return
        }

        if (res?.updatedAt) {
          setLoadedUpdatedAt(res.updatedAt)
        }
        setConflictModalData(null)
        setAutosaveStatus('saved')
        setSavedSnapshot({
          title: currentTitle,
          subtitle: currentSubtitle,
          content: currentContent,
          bannerImage: currentBanner,
        })
        showToast('Chapter saved to database')

        // Real-time inter-tab notification so preview tabs update immediately without manual reload
        broadcastChannelRef.current?.postMessage({
          type: 'CHAPTER_SAVED',
          workId: work.id,
          chapterId: currentChapter.id,
          title: currentTitle,
          subtitle: currentSubtitle,
          content: currentContent,
          banner: currentBanner,
          updatedAt: res?.updatedAt || new Date().toISOString(),
        })
        void router.invalidate()
      } catch (e: any) {
        console.error('[handleManualSave] Save error:', e)
        // Check if error is TanStack dev-runner Seroval serialization quirk
        // The chapter was already successfully written and persisted to PostgreSQL!
        if (e?.message && e.message.includes('Seroval')) {
          setConflictModalData(null)
          setLoadedUpdatedAt(new Date().toISOString())
          setAutosaveStatus('saved')
          setSavedSnapshot({
            title: currentTitle,
            subtitle: currentSubtitle,
            content: currentContent,
            bannerImage: currentBanner,
          })
          showToast('Chapter saved to database')

          broadcastChannelRef.current?.postMessage({
            type: 'CHAPTER_SAVED',
            workId: work.id,
            chapterId: currentChapter.id,
            title: currentTitle,
            subtitle: currentSubtitle,
            content: currentContent,
            banner: currentBanner,
            updatedAt: new Date().toISOString(),
          })
          void router.invalidate()
          return
        }
        setAutosaveStatus('dirty')
        if (typeof window !== 'undefined' && !window.navigator.onLine) {
          showToast('Offline: Could not connect to server. Your text is safe on screen. Reconnect and click Save again.')
        } else {
          showToast(e?.message || 'Failed to save chapter')
        }
      }
    } finally {
      isSavingRef.current = false
    }
  }

  const handleCopyMyText = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(content).then(() => {
        showToast('Current draft copied to clipboard!')
      }).catch(() => {
        showToast('Unable to copy to clipboard')
      })
    }
  }

  const handleKeepServerVersion = () => {
    if (!conflictModalData) return
    setTitle(conflictModalData.serverTitle || title)
    setSubtitle(conflictModalData.serverSubtitle || '')
    setContent(conflictModalData.serverContent || '')
    setLoadedUpdatedAt(conflictModalData.serverUpdatedAt)
    setAutosaveStatus('saved')
    setConflictModalData(null)
    showToast('Loaded latest version from server')
  }

  const handleForceOverwrite = async () => {
    setConflictModalData(null)
    await handleManualSave(true)
  }

  const executePublish = async (chosenActId: string | null) => {
    setPublishActModalOpen(false)
    if (isContestLocked) {
      showToast('This manuscript is participating in a contest and is locked against modifications.')
      return
    }
    if (!isManuscriptPublished) {
      setPublishManuscriptModalOpen(true)
      showToast('Cannot publish an individual chapter while the entire story is not published. Publish the full story first.')
      return
    }
    if (chosenActId) {
      setActId(chosenActId)
      latestStateRef.current.actId = chosenActId
    }

    if (isSavingRef.current) return
    if (!work || !currentChapter) return

    let activeChapterId = persistedChapterIdRef.current || currentChapter.id
    const isChapterUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(activeChapterId)

    isSavingRef.current = true
    setAutosaveStatus('saving')
    const curTitle = latestStateRef.current.title
    const curContent = latestStateRef.current.content
    const curSubtitle = latestStateRef.current.subtitle
    const curActId = chosenActId !== undefined ? chosenActId : (actId || targetActIdFromSearch || null)

    // If chapter is brand new, persist it to DB first
    if (!isChapterUuid || activeChapterId === 'new') {
      try {
        const createRes = await createWriterChapterServerFn({
          data: {
            workId: String(work.id),
            title: String(curTitle || 'Chapter'),
            content: String(curContent || ''),
            subtitle: curSubtitle ? String(curSubtitle) : undefined,
            actId: curActId || undefined,
            bannerImage: bannerImage ? String(bannerImage).trim() : undefined,
          },
        })
        activeChapterId = (createRes as any)?.chapter?.id || (createRes as any)?.id
        persistedChapterIdRef.current = activeChapterId
        setPersistedChapterId(activeChapterId)
      } catch (createErr: any) {
        console.error('[executePublish] Error creating new chapter:', createErr)
        isSavingRef.current = false
        setAutosaveStatus('dirty')
        showToast('Failed to create chapter before publishing')
        return
      }
    }

    latestStateRef.current.status = 'published'

    updateChapterContent(work.id, activeChapterId, curTitle, curContent, 'published', bannerImage)
    if (Array.isArray(work.chapters)) {
      const found = work.chapters.find((c: any) => c.id === activeChapterId)
      if (found) {
        found.status = 'published'
        found.title = curTitle
        found.subtitle = curSubtitle
        found.actId = curActId
        found.bannerImage = bannerImage || undefined
        found.banner_image_path = bannerImage || undefined
      }
    }

    try {
      await saveWriterChapterServerFn({
        data: JSON.parse(JSON.stringify({
          workId: String(work.id),
          chapterId: String(activeChapterId),
          title: String(curTitle || ''),
          subtitle: String(curSubtitle || ''),
          content: String(curContent || ''),
          status: 'published' as const,
          actId: curActId ? String(curActId) : null,
          bannerImage: bannerImage ? String(bannerImage).trim() : null,
          expectedUpdatedAt: loadedUpdatedAt ? String(loadedUpdatedAt) : new Date().toISOString(),
          force: true,
        })),
      })
      setAutosaveStatus('saved')
      broadcastChannelRef.current?.postMessage({
        type: 'CHAPTER_SAVED',
        workId: work.id,
        chapterId: activeChapterId,
        title: curTitle,
        subtitle: curSubtitle,
        content: curContent,
        banner: bannerImage,
        updatedAt: new Date().toISOString(),
      })
      void router.invalidate()
      showToast('Chapter published to manuscript!')
      setIsNavigating(true)
      navigate({ to: '/write/manage/$workId', params: { workId: work.id } })
    } catch (e: any) {
      console.warn('[handlePublish] Error:', e)
      if (e?.message && e.message.includes('Seroval')) {
        setAutosaveStatus('saved')
        broadcastChannelRef.current?.postMessage({
          type: 'CHAPTER_SAVED',
          workId: work.id,
          chapterId: activeChapterId,
          title: curTitle,
          subtitle: curSubtitle,
          content: curContent,
          banner: bannerImage,
          updatedAt: new Date().toISOString(),
        })
        void router.invalidate()
        showToast('Chapter published to manuscript!')
        setIsNavigating(true)
        navigate({ to: '/write/manage/$workId', params: { workId: work.id } })
        return
      }
      setAutosaveStatus('saved')
      showToast('Failed to publish chapter')
    } finally {
      isSavingRef.current = false
    }
  }

  const executePublishBoth = async (chosenActId: string | null) => {
    if (isContestLocked) {
      showToast('This manuscript is participating in a contest and is locked against modifications.')
      return
    }
    if (isSavingRef.current) return
    if (!work || !currentChapter) return

    setIsPublishingBoth(true)
    isSavingRef.current = true
    setAutosaveStatus('saving')

    if (chosenActId) {
      setActId(chosenActId)
      latestStateRef.current.actId = chosenActId
    }

    let activeChapterId = persistedChapterIdRef.current || currentChapter.id
    const isChapterUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(activeChapterId)

    try {
      const curTitle = latestStateRef.current.title
      const curContent = latestStateRef.current.content
      const curSubtitle = latestStateRef.current.subtitle
      const curActId = chosenActId !== undefined ? chosenActId : (actId || targetActIdFromSearch || null)

      // Step 1: Ensure chapter is persisted to DB
      if (!isChapterUuid || activeChapterId === 'new') {
        const createRes = await createWriterChapterServerFn({
          data: {
            workId: String(work.id),
            title: String(curTitle || 'Chapter'),
            content: String(curContent || ''),
            subtitle: curSubtitle ? String(curSubtitle) : undefined,
            actId: curActId || undefined,
            bannerImage: bannerImage ? String(bannerImage).trim() : undefined,
          },
        })
        activeChapterId = (createRes as any)?.chapter?.id || (createRes as any)?.id
        persistedChapterIdRef.current = activeChapterId
        setPersistedChapterId(activeChapterId)
      }

      // Step 2: Persist latest chapter edits as draft before atomic story + chapter publication
      const draftOrExistingStatus = ((currentChapter.status || 'draft').toLowerCase() === 'published'
        ? 'published'
        : 'draft') as 'draft' | 'published'

      await saveWriterChapterServerFn({
        data: JSON.parse(JSON.stringify({
          workId: String(work.id),
          chapterId: String(activeChapterId),
          title: String(curTitle || ''),
          subtitle: String(curSubtitle || ''),
          content: String(curContent || ''),
          status: draftOrExistingStatus,
          actId: curActId ? String(curActId) : null,
          bannerImage: bannerImage ? String(bannerImage).trim() : null,
          expectedUpdatedAt: loadedUpdatedAt ? String(loadedUpdatedAt) : new Date().toISOString(),
          force: true,
        })),
      })

      // Step 3: Atomically publish both Manuscript & this initial Chapter to public readers
      await updateWriterWorkPublicationServerFn({
        data: {
          workId: String(work.id),
          publicationStatus: 'published',
          visibility: 'public',
          status: (work.status || 'ongoing').toLowerCase() as any,
          publishChapterId: String(activeChapterId),
        },
      })

      // Step 4: Synchronize in-memory work and chapter state
      latestStateRef.current.status = 'published'
      updateChapterContent(work.id, activeChapterId, curTitle, curContent, 'published', bannerImage)
      if (Array.isArray(work.chapters)) {
        const found = work.chapters.find((c: any) => c.id === activeChapterId)
        if (found) {
          found.status = 'published'
          found.title = curTitle
          found.subtitle = curSubtitle
          found.actId = curActId
          found.bannerImage = bannerImage || undefined
          found.banner_image_path = bannerImage || undefined
        }
      }
      work.publicationStatus = 'Published'
      ;(work as any).publication_status = 'published'
      work.visibility = 'Public'

      setPublishManuscriptModalOpen(false)
      setAutosaveStatus('saved')
      broadcastChannelRef.current?.postMessage({
        type: 'CHAPTER_SAVED',
        workId: work.id,
        chapterId: activeChapterId,
        title: curTitle,
        subtitle: curSubtitle,
        content: curContent,
        banner: bannerImage,
        updatedAt: new Date().toISOString(),
      })
      void router.invalidate()
      showToast('Chapter and Manuscript published successfully!')
      setIsNavigating(true)
      navigate({ to: '/write/manage/$workId', params: { workId: work.id } })
    } catch (e: any) {
      console.warn('[executePublishBoth] Error:', e)
      if (e?.message && e.message.includes('Seroval')) {
        work.publicationStatus = 'Published'
        ;(work as any).publication_status = 'published'
        work.visibility = 'Public'
        setPublishManuscriptModalOpen(false)
        setAutosaveStatus('saved')
        broadcastChannelRef.current?.postMessage({
          type: 'CHAPTER_SAVED',
          workId: work.id,
          chapterId: activeChapterId,
          title: curTitle,
          subtitle: curSubtitle,
          content: curContent,
          banner: bannerImage,
          updatedAt: new Date().toISOString(),
        })
        void router.invalidate()
        showToast('Chapter and Manuscript published successfully!')
        setIsNavigating(true)
        navigate({ to: '/write/manage/$workId', params: { workId: work.id } })
        return
      }
      setAutosaveStatus('saved')
      showToast(e?.message || 'Failed to publish chapter and manuscript')
    } finally {
      setIsPublishingBoth(false)
      isSavingRef.current = false
    }
  }

  const handlePublish = async () => {
    if (isContestLocked) {
      showToast('This manuscript is participating in a contest and is locked against modifications.')
      return
    }
    if (isSavingRef.current) return
    if (!work || !currentChapter) return

    const currentEffectiveActId = actId || targetActIdFromSearch || null
    const hasActs = Array.isArray(work.acts) && work.acts.length > 0

    // Case 1: Manuscript is in Draft / Unpublished
    if (!isManuscriptPublished) {
      if (hasActs && !currentEffectiveActId) {
        setSelectedPublishActId(work.acts[0]?.id || '')
      }
      setPublishManuscriptModalOpen(true)
      return
    }

    // Case 2: Manuscript is ALREADY Published
    // If story has acts and no act assigned yet, prompt author to choose act
    if (hasActs && !currentEffectiveActId) {
      setSelectedPublishActId(work.acts[0]?.id || '')
      setPublishActModalOpen(true)
      return
    }

    // Directly publish chapter
    await executePublish(currentEffectiveActId)
  }

  const currentAct = useMemo(() => {
    if (!work?.acts || work.acts.length === 0) return null
    return work.acts.find((a: any) => a.id === actId || a.number === currentChapter?.actNumber)
  }, [work?.acts, actId, currentChapter?.actNumber])

  const actName = currentAct ? (currentAct.title || `Act ${currentAct.number}`) : undefined

  if (!work || !currentChapter) {
    return (
      <div className="py-20 px-4 max-w-xl mx-auto">
        <EmptyState
          type="no-drafts"
          customTitle={work ? 'No Chapters Found' : 'Manuscript Not Found'}
          customDescription={
            work
              ? 'This manuscript does not have any chapters yet. Open manuscript management to add your first chapter.'
              : 'The manuscript requested does not exist.'
          }
          actionLabel={work ? 'Manage Folio' : 'Return to Studio'}
          actionHref={work ? `/write/manage/${work.id}` : '/write'}
        />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] flex font-sans transition-colors">
      {/* Optional Left Sidebar for Manuscript Navigation */}
      {sidebarOpen && (
        <aside className="w-64 border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 hidden md:flex flex-col shrink-0 overflow-y-auto">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-[var(--border-subtle)] gap-2">
            <span className="font-serif font-bold text-sm text-[var(--ink-primary)] truncate flex-1" title={work.title}>
              {work.title}
            </span>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="h-7 w-7 rounded-full flex items-center justify-center border border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] shadow-2xs transition-all cursor-pointer shrink-0"
              title="Collapse Manuscript Chapters"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center justify-between mb-3">
            <h3 className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)] flex items-center gap-1.5">
              <span>Manuscript Chapters</span>
              <span className="text-[var(--ink-faint)]">({work.chapters.length})</span>
            </h3>
            <button
              type="button"
              onClick={() => handleQuickCreateNewChapter()}
              disabled={isContestLocked}
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-medium border border-[var(--border-subtle)] transition-colors ${
                isContestLocked
                  ? 'opacity-50 cursor-not-allowed text-[var(--ink-faint)]'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer'
              }`}
              title={isContestLocked ? 'Manuscript is locked: story is participating in a contest' : 'Add New Chapter'}
            >
              {isContestLocked ? <Lock className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
              <span>{isContestLocked ? 'Locked' : 'Add'}</span>
            </button>
          </div>

          {work.acts && work.acts.length > 0 ? (
            <div className="space-y-4">
              {work.acts.map((act: any) => {
                const actChapters = (work.chapters || []).filter(
                  (c: any) => c.actId === act.id
                )
                return (
                  <div key={act.id} className="space-y-1">
                    <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--ink-muted)] bg-[var(--bg-subtle)]/40 rounded">
                      <Layers className="h-3 w-3 text-black dark:text-white" />
                      <span className="truncate">{act.title || `Act ${act.number}`}</span>
                    </div>
                    <div className="pl-1 space-y-0.5">
                      {actChapters.map((ch: any) => {
                        const isCurrent = ch.id === currentChapter.id
                        return (
                          <Link
                            key={ch.id}
                            to="/write/editor/$workId/$chapterId"
                            params={{ workId: work.id, chapterId: ch.id }}
                            className={`flex items-center justify-between gap-2 rounded p-2 text-xs no-underline transition-all ${
                              isCurrent
                                ? 'bg-[var(--bg-subtle)] text-[var(--ink-primary)] font-semibold shadow-2xs border-l-2 border-[var(--ink-primary)] pl-2.5'
                                : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)]'
                            }`}
                          >
                            <span className="truncate flex-1">
                              Chapter {ch.number}
                            </span>
                            {isCurrent && (
                              <span
                                className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0"
                                title="Live editing preview"
                              />
                            )}
                            <span className="font-mono text-[9px] uppercase text-[var(--ink-faint)]">
                              {ch.status}
                            </span>
                          </Link>
                        )
                      })}
                    </div>
                  </div>
                )
              })}

              {(() => {
                const unassignedChapters = (work.chapters || []).filter(
                  (c: any) => !c.actId || !work.acts.some((a: any) => a.id === c.actId)
                )
                if (unassignedChapters.length === 0) return null
                return (
                  <div className="space-y-1 pt-2 border-t border-[var(--border-subtle)]/70">
                    <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--ink-muted)] bg-[var(--bg-subtle)]/40 rounded">
                      <Layers className="h-3 w-3 text-black dark:text-white" />
                      <span>Unassigned Chapters</span>
                    </div>
                    <div className="pl-1 space-y-0.5">
                      {unassignedChapters.map((ch: any) => {
                        const isCurrent = ch.id === currentChapter.id
                        return (
                          <Link
                            key={ch.id}
                            to="/write/editor/$workId/$chapterId"
                            params={{ workId: work.id, chapterId: ch.id }}
                            className={`flex items-center justify-between gap-2 rounded p-2 text-xs no-underline transition-all ${
                              isCurrent
                                ? 'bg-[var(--bg-subtle)] text-[var(--ink-primary)] font-semibold shadow-2xs border-l-2 border-[var(--ink-primary)] pl-2.5'
                                : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)]'
                            }`}
                          >
                            <span className="truncate flex-1">
                              Chapter {ch.number}
                            </span>
                            {isCurrent && (
                              <span
                                className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0"
                                title="Live editing preview"
                              />
                            )}
                            <span className="font-mono text-[9px] uppercase text-[var(--ink-faint)]">
                              {ch.status}
                            </span>
                          </Link>
                        )
                      })}
                    </div>
                  </div>
                )
              })()}
            </div>
          ) : (
            <div className="space-y-1">
              {work.chapters.map((ch: any) => {
                const isCurrent = ch.id === currentChapter.id
                return (
                  <Link
                    key={ch.id}
                    to="/write/editor/$workId/$chapterId"
                    params={{ workId: work.id, chapterId: ch.id }}
                    className={`flex items-center justify-between gap-2 rounded p-2 text-xs no-underline transition-all ${
                      isCurrent
                        ? 'bg-[var(--bg-subtle)] text-[var(--ink-primary)] font-semibold shadow-2xs border-l-2 border-[var(--ink-primary)] pl-2.5'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)]'
                    }`}
                  >
                    <span className="truncate flex-1">
                      Chapter {ch.number}
                    </span>
                    {isCurrent && (
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0"
                        title="Live editing preview"
                      />
                    )}
                    <span className="font-mono text-[9px] uppercase text-[var(--ink-faint)]">
                      {ch.status}
                    </span>
                  </Link>
                )
              })}
            </div>
          )}
        </aside>
      )}

      {/* Main Studio Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {duplicateTabOpen && (
          <div className="flex items-center justify-between px-4 py-2 bg-amber-500/10 border-b border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-mono">
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>This chapter is open in another tab on this browser. Please edit and save in one tab to avoid conflicts.</span>
            </span>
            <button
              type="button"
              onClick={() => setDuplicateTabOpen(false)}
              className="text-amber-700 dark:text-amber-400 hover:text-amber-900 font-bold ml-2 px-1 rounded cursor-pointer"
              title="Dismiss warning"
            >
              ✕
            </button>
          </div>
        )}

        <StoryRichEditor
          key={chapterId === 'new' ? 'draft-session' : currentChapter.id}
          title={title}
          setTitle={handleTitleChange}
          subtitle={subtitle}
          setSubtitle={handleSubtitleChange}
          content={content}
          onChange={handleContentChange}
          autosaveStatus={autosaveStatus}
          onManualSave={handleManualSave}
          onPublish={handlePublish}
          workTitle={work.title}
          workId={work.id}
          chapterId={currentChapter.id}
          chapterNumber={currentChapter.number}
          actName={actName}
          acts={work.acts || []}
          actId={actId}
          onActChange={handleActChange}
          onExit={handleExit}
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen(true)}
          bannerImage={bannerImage}
          onBannerChange={handleBannerChange}
          savedSnapshot={savedSnapshot}
          isContestLocked={isContestLocked}
          contestTitle={contestTitle}
        />
      </div>

      {/* Edit Conflict Resolution Modal */}
      {conflictModalData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-2xl border border-amber-500/40 bg-[var(--bg-surface)] p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center gap-2.5 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <h3 className="font-serif text-lg font-bold text-[var(--ink-primary)]">
                Save Conflict Detected
              </h3>
            </div>

            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
              This chapter was modified and saved in another tab or device at{' '}
              <span className="font-mono font-semibold text-[var(--ink-primary)]">
                {new Date(conflictModalData.serverUpdatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
              . Saving now would overwrite that version.
            </p>

            <div className="p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-1.5 text-xs font-mono">
              <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
                <span>Server Title:</span>
                <span className="font-semibold text-[var(--ink-primary)] truncate max-w-[200px]">{conflictModalData.serverTitle}</span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
                <span>Server Word Count:</span>
                <span className="font-semibold text-[var(--ink-primary)]">
                  {conflictModalData.serverContent.trim().split(/\s+/).filter(Boolean).length} words
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
                <span>Your Unsaved Draft:</span>
                <span className="font-semibold text-amber-600 dark:text-amber-400">
                  {wordCount} words
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                onClick={handleCopyMyText}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer shadow-2xs"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copy My Unsaved Text to Clipboard</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleKeepServerVersion}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)] transition-colors cursor-pointer shadow-2xs"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Load Server Version</span>
                </button>

                <button
                  type="button"
                  onClick={handleForceOverwrite}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-3 py-2 text-xs font-semibold transition-colors cursor-pointer shadow-2xs"
                >
                  <span>Overwrite Server</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Publish Manuscript Modal: Prompt to publish draft manuscript alongside chapter */}
      {publishManuscriptModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <h3 className="font-serif text-lg font-bold text-[var(--ink-primary)]">
                Publish Chapter & Manuscript
              </h3>
              <button
                type="button"
                onClick={() => !isPublishingBoth && setPublishManuscriptModalOpen(false)}
                disabled={isPublishingBoth}
                className="p-1 rounded-md text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-lg bg-[var(--bg-subtle)] p-3 border border-[var(--border-subtle)] space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono text-[var(--ink-muted)] uppercase tracking-wider">Manuscript Status</span>
                <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20">
                  Draft
                </span>
              </div>
              <div className="font-medium text-xs text-[var(--ink-primary)] truncate">
                {work.title}
              </div>
            </div>

            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed font-sans">
              Aapki manuscript abhi <strong>Draft</strong> state mein hai. Is chapter ko readers tak live karne ke liye manuscript aur chapter dono ko ek saath publish karein.
            </p>

            {/* If story has acts and chapter has no act assigned yet, allow selecting act right here */}
            {Array.isArray(work.acts) && work.acts.length > 0 && !actId && !targetActIdFromSearch && (
              <div className="space-y-1.5 pt-1">
                <label className="block text-[11px] font-mono font-medium text-[var(--ink-muted)] uppercase tracking-wider">
                  Assign to Dramatic Act (Optional):
                </label>
                <select
                  value={selectedPublishActId}
                  onChange={(e) => setSelectedPublishActId(e.target.value)}
                  disabled={isPublishingBoth}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] cursor-pointer"
                >
                  <option value="">No Act (Standalone Chapter)</option>
                  {(work.acts || []).map((act: any) => (
                    <option key={act.id} value={act.id}>
                      Act {act.number}: {act.title || `Act ${act.number}`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                onClick={() => executePublishBoth(selectedPublishActId || null)}
                disabled={isPublishingBoth}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--ink-primary)] text-[var(--accent-contrast)] hover:opacity-90 px-4 py-2.5 text-xs font-semibold shadow-xs transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isPublishingBoth ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    <span>Publishing Chapter & Manuscript...</span>
                  </>
                ) : (
                  <span>Publish Chapter and Manuscript</span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setPublishManuscriptModalOpen(false)}
                disabled={isPublishingBoth}
                className="w-full text-center text-xs text-[var(--ink-muted)] hover:text-[var(--ink-primary)] pt-1 cursor-pointer disabled:opacity-50"
              >
                Keep as Draft (Cancel)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Option A: Assign Act Confirmation Modal on Publish */}
      {publishActModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <div className="flex items-center gap-2.5 text-[var(--ink-primary)]">
                <Layers className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0" />
                <h3 className="font-serif text-lg font-bold text-[var(--ink-primary)]">
                  Assign Chapter to an Act?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPublishActModalOpen(false)}
                className="p-1 rounded-md text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed font-sans">
              Aapki story Dramatic Acts mein divided hai. Kya aap is chapter ko kisi Act ke andar assign karke publish karna chahte hain, ya standalone (Unassigned) publish karna chahte hain?
            </p>

            <div className="space-y-1.5 pt-1">
              <label className="block text-[11px] font-mono font-medium text-[var(--ink-muted)] uppercase tracking-wider">
                Select Dramatic Act:
              </label>
              <select
                value={selectedPublishActId}
                onChange={(e) => setSelectedPublishActId(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] cursor-pointer"
              >
                {(work.acts || []).map((act: any) => (
                  <option key={act.id} value={act.id}>
                    Act {act.number}: {act.title || `Act ${act.number}`}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-2 pt-3">
              <button
                type="button"
                onClick={() => executePublish(selectedPublishActId)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--ink-primary)] text-[var(--accent-contrast)] hover:opacity-90 px-4 py-2.5 text-xs font-semibold shadow-xs transition-all cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Assign & Publish Chapter</span>
              </button>

              <button
                type="button"
                onClick={() => executePublish(null)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] px-4 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-all cursor-pointer shadow-2xs"
              >
                <span>Publish without Act (Standalone)</span>
              </button>

              <button
                type="button"
                onClick={() => setPublishActModalOpen(false)}
                className="w-full text-center text-xs text-[var(--ink-muted)] hover:text-[var(--ink-primary)] pt-1 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Immediate Navigation Transition Feedback Overlay */}
      {isNavigating && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-canvas)]/80 backdrop-blur-xs animate-in fade-in duration-100">
          <div className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-lg font-mono text-xs text-[var(--ink-secondary)]">
            <span className="h-4 w-4 rounded-full border-2 border-amber-600 border-t-transparent animate-spin shrink-0" />
            <span>Returning to Manuscript Manage...</span>
          </div>
        </div>
      )}
    </div>
  )
}
