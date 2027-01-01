import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { useRouterState } from '@tanstack/react-router'
import {
  CATEGORIES,
  GENRES,
  getWorkLatestActivityDate,
  getWorkSlug
} from '../data/mockData'
import type {
  Work,
  Author,
  WriterWorkSummary,
  NotificationItem,
  Chapter,
  Act,
  CategoryInfo,
  GenreInfo
} from '../data/mockData'
import { getTaxonomyServerFn } from '../server/taxonomy'
import { getPlatformWorksServerFn, getUserBookmarksServerFn, toggleBookmarkServerFn } from '../server/works'
import { updateMobileNavModeServerFn } from '../server/settings'
import {
  getWriterWorksServerFn,
  createWriterWorkServerFn,
  getWriterWorkDetailsServerFn,
  saveWriterChapterServerFn,
  createWriterChapterServerFn,
} from '../server/writer'
import {
  toggleFollowAuthorServerFn,
  getUserFollowedAuthorIdsServerFn,
  getUserNotificationsServerFn,
  markNotificationReadServerFn,
  getUserProfileServerFn,
  getUserSessionBootstrapServerFn,
  updateUserProfileServerFn,
} from '../server/authors'
import { isDefaultOrInitialAvatar } from '../components/UnisexAvatar'
import {
  getAllUserReadingProgressServerFn,
} from '../server/reader'
import { parseStoryPdfServerFn, type ParseStoryPdfResult } from '../server/storyPdfImport'
import { supabase } from '../lib/supabase/client'
import { useUser } from '@clerk/react'
import type { ServerAuthState } from '../server/auth'
import {
  buildStoryAnalyticsParams,
  normalizeContentType,
  trackAnalyticsEvent,
} from '../lib/googleAnalytics'
import { saveFunnelAttribution } from '../lib/analytics/funnelAttribution'

export interface ReaderSettings {
  fontSize: 'sm' | 'base' | 'lg' | 'xl'
  fontFamily: 'serif' | 'sans' | 'mono'
  lineHeight: 'tight' | 'normal' | 'relaxed' | 'loose'
  customLineHeight?: number
  paragraphSpacing?: number
  readingWidth: 'narrow' | 'medium' | 'wide'
  theme: 'light' | 'sepia' | 'dark'
}

export interface ReadingProgress {
  workId: string
  chapterId: string
  chapterNumber: number
  chapterTitle: string
  progressPercent: number
  position?: string | null
  lastReadAt: string
}

export interface AuthModalOptions {
  canClose?: boolean
  title?: string
  reason?: string
}

export type MobileNavMode = 'floating' | 'bottom'

interface AppContextType {
  // Theme & Reading Settings
  readerSettings: ReaderSettings
  updateReaderSettings: (partial: Partial<ReaderSettings>) => void
  siteTheme: 'light' | 'dark' | 'auto' | 'linen' | 'sage' | 'paper' | 'sepia'
  setSiteTheme: (theme: 'light' | 'dark' | 'auto' | 'linen' | 'sage' | 'paper' | 'sepia') => void
  mobileNavMode: MobileNavMode
  setMobileNavMode: (mode: MobileNavMode) => void

  // Library & Reading
  savedWorkIds: string[]
  toggleSaveWork: (workId: string) => void | Promise<{ success: boolean; isSaved?: boolean; saveCount?: number } | void>
  isWorkSaved: (workId: string) => boolean
  readingProgress: Record<string, ReadingProgress>
  isReadingProgressLoading: boolean
  updateReadingProgress: (workId: string, progress: Partial<ReadingProgress>, options?: { immediate?: boolean }) => void
  isOwnWork: (workId: string) => boolean

  // Authors
  followedAuthorIds: string[]
  toggleFollowAuthor: (authorId: string) => void
  isAuthorFollowed: (authorId: string) => boolean

  // Writer Dashboard
  writerWorks: WriterWorkSummary[]
  isWriterWorksLoading: boolean
  hasLoadedWriterWorks: boolean
  writerWorksError: string | null
  writerTotalReads: number
  writerTotalSaves: number
  writerDraftsCount: number
  reloadWriterWorksFromDb: () => Promise<void>
  addWriterWork: (work: Omit<WriterWorkSummary, 'id' | 'lastUpdated' | 'totalReads' | 'totalSaves'>) => string
  allWorks: Work[]
  recentWorks: Work[]
  isWorksLoading: boolean
  worksError: boolean
  getWorkById: (id: string) => Work | undefined
  getAuthorById: (id: string) => Author | undefined
  updateChapterContent: (workId: string, chapterId: string, title: string, content: string, status?: 'draft' | 'published', bannerImage?: string | null) => void
  addNewChapter: (workId: string, title: string, actId?: string) => Promise<Chapter> | Chapter
  addActToWork: (workId: string, title: string, description?: string) => void
  updateActInWork: (workId: string, actId: string, title: string, description?: string) => void
  updateWork: (workId: string, updates: Partial<Work>) => void

  // Global Taxonomy (from DB API with canonical fallback)
  categories: CategoryInfo[]
  genres: GenreInfo[]
  isTaxonomyLoading: boolean
  getCategoryBySlug: (slug: string) => CategoryInfo | undefined
  getGenreBySlug: (slug: string) => GenreInfo | undefined

  // Notifications
  notifications: NotificationItem[]
  unreadNotificationCount: number
  markNotificationRead: (id: string) => void
  markAllNotificationsRead: () => void
  addNotification: (notif: Omit<NotificationItem, 'id' | 'isRead' | 'timestamp'>) => void

  // Toast
  toastMessage: string | null
  showToast: (msg: string) => void

  // Custom Avatar & User Identity
  user: any
  isSignedIn: boolean | undefined
  isUserLoaded: boolean
  userDisplayName: string | null
  setUserDisplayName: (name: string | null) => void
  userProfileUsername: string | null
  setUserProfileUsername: (name: string | null) => void
  customAvatarUrl: string | null
  setCustomAvatarUrl: (url: string | null) => void

  // Auth Modal
  isAuthModalOpen: boolean
  authModalCanClose: boolean
  authModalTitle: string | null
  authModalReason: string | null
  openAuthModal: (returnUrl?: string, options?: AuthModalOptions) => void
  closeAuthModal: (force?: boolean) => void
  authReturnUrl: string | null

  // Public Write Modal
  isPublicWriteModalOpen: boolean
  openPublicWriteModal: () => void
  closePublicWriteModal: () => void

  // User Onboarding State
  isOnboardingActive: boolean
  setIsOnboardingActive: (active: boolean) => void

  // Mobile Navigation Drawer
  mobileDrawerOpen: boolean
  setMobileDrawerOpen: (open: boolean) => void

  // Scroll state for Nav / Header scroll experiment
  isHeaderScrolled: boolean
  setIsHeaderScrolled: (scrolled: boolean) => void

  // Admin work injection & Database Sync
  addAdminPostedWork: (work: Work) => void
  addAdminPostedChapter: (workId: string, chapter: Chapter) => void
  reloadWorksFromDb: (opts?: { force?: boolean }) => Promise<void>

  // Global Background Manuscript Extraction & Modals
  isExtractingManuscript: boolean
  extractionElapsedSeconds: number
  extractionError: string | null
  extractedManuscriptResult: any | null
  showExtractionCompletionModal: boolean
  isImportModalOpen: boolean
  setIsImportModalOpen: (open: boolean) => void
  openImportModal: () => void
  closeImportModal: () => void
  startBackgroundExtraction: (file: File, clerkUserId: string) => Promise<void>
  dismissCompletionAndOpenReview: () => void
  cancelExtractedManuscript: () => void
  clearExtractedManuscript: () => void
}

const defaultReaderSettings: ReaderSettings = {
  fontSize: 'base',
  fontFamily: 'serif',
  lineHeight: 'normal',
  customLineHeight: 1.5,
  paragraphSpacing: 16,
  readingWidth: 'medium',
  theme: 'light'
}

const initialProgress: Record<string, ReadingProgress> = {}

const AppContext = createContext<AppContextType | undefined>(undefined)

export interface AppProviderProps {
  children: React.ReactNode
  initialAuthUser?: ServerAuthState | null
}

export function AppProvider({ children, initialAuthUser }: AppProviderProps) {
  const [readerSettings, setReaderSettings] = useState<ReaderSettings>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('relay_stories_reader_settings')
        if (saved) return JSON.parse(saved)
      } catch (e) {}
    }
    return defaultReaderSettings
  })

  const [siteTheme, setSiteThemeState] = useState<'light' | 'dark' | 'auto' | 'linen' | 'sage' | 'paper' | 'sepia'>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('theme') as any
        if (saved && (['light', 'dark', 'auto', 'linen', 'sage', 'paper', 'sepia'].includes(saved))) return saved
      } catch (e) {}
    }
    return 'light'
  })

  const { user, isSignedIn, isLoaded: isUserLoaded } = useUser()

  const [mobileNavMode, setMobileNavModeState] = useState<MobileNavMode>(() => {
    return initialAuthUser?.mobileNavMode === 'bottom' ? 'bottom' : 'floating'
  })

  useEffect(() => {
    if (initialAuthUser?.mobileNavMode === 'bottom' || initialAuthUser?.mobileNavMode === 'floating') {
      setMobileNavModeState(initialAuthUser.mobileNavMode)
    }
  }, [initialAuthUser?.mobileNavMode])

  useEffect(() => {
    if (isUserLoaded && !isSignedIn) {
      setMobileNavModeState('floating')
    }
  }, [isUserLoaded, isSignedIn])

  const setMobileNavMode = React.useCallback((mode: MobileNavMode) => {
    const resolved: MobileNavMode = mode === 'bottom' ? 'bottom' : 'floating'
    setMobileNavModeState(resolved)
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('hatchpen:mobile-nav-updated', { detail: resolved }))
    }
    if (isSignedIn) {
      void updateMobileNavModeServerFn({ data: { mobileNavMode: resolved } }).catch((err) => {
        console.warn('[AppContext] Failed to persist mobileNavMode to DB:', err?.message || err)
      })
    }
  }, [isSignedIn])

  // Bookmarks are connected to DB with instant localStorage caching for zero-latency shelf render
  const [savedWorkIds, setSavedWorkIds] = useState<string[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('hatchpen_cached_bookmarks')
        if (stored) return JSON.parse(stored)
      } catch (e) {}
    }
    return []
  })
  const [followedAuthorIds, setFollowedAuthorIds] = useState<string[]>([])
  const [userProfileId, setUserProfileId] = useState<string | null>(null)
  const [readingProgress, setReadingProgress] = useState<Record<string, ReadingProgress>>({})
  const [isReadingProgressLoading, setIsReadingProgressLoading] = useState(true)

  // Ensure reading progress is not stored in browser storage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem('hatchpen_reading_progress')
        localStorage.removeItem('tellnest_reading_progress')
      } catch (e) {}
    }
  }, [])
  const [writerWorks, setWriterWorks] = useState<WriterWorkSummary[]>([])
  const [isWriterWorksLoading, setIsWriterWorksLoading] = useState(false)
  const [hasLoadedWriterWorks, setHasLoadedWriterWorks] = useState(false)
  const [writerWorksError, setWriterWorksError] = useState<string | null>(null)
  const writerWorksReqSeqRef = React.useRef(0)
  const autoLoadedWriterUserRef = React.useRef<string | null>(null)
  const pendingBookmarkWorkIdsRef = React.useRef<Set<string>>(new Set())
  const currentPathname = useRouterState({ select: (s) => s.location.pathname })
  const [writerTotalReads, setWriterTotalReads] = useState(0)
  const [writerTotalSaves, setWriterTotalSaves] = useState(0)
  const [writerDraftsCount, setWriterDraftsCount] = useState(0)

  const [allWorks, setAllWorks] = useState<Work[]>(() => {
    let base: Work[] = []
    if (typeof window !== 'undefined') {
      try {
        const cachedPlatform = localStorage.getItem('hatchpen_cached_platform_works')
        if (cachedPlatform) {
          const list: Work[] = JSON.parse(cachedPlatform)
          if (Array.isArray(list) && list.length > 0) {
            for (const item of list) {
              const idx = base.findIndex((w) => w.id === item.id)
              if (idx >= 0) {
                base[idx] = { ...base[idx], ...item }
              } else {
                base.unshift(item)
              }
            }
          }
        }
        const stored = localStorage.getItem('hatchpen_admin_posted_works')
        if (stored) {
          const list: Work[] = JSON.parse(stored)
          for (const item of list) {
            const idx = base.findIndex((w) => w.id === item.id)
            if (idx >= 0) {
              base[idx] = { ...base[idx], ...item }
            } else {
              base.unshift(item)
            }
          }
        }
      } catch (e) {}
    }
    return base
  })
  const [isWorksLoading, setIsWorksLoading] = useState(false)
  const [worksError, setWorksError] = useState(false)

  // Determine if a given work is authored by the currently authenticated user
  const isOwnWork = React.useCallback(
    (workId: string): boolean => {
      if (!workId) return false
      // 1. Direct check against writerWorks (manuscripts belonging to current user in Writer Studio)
      if (writerWorks.some((w) => w.id === workId)) return true

      // 2. Check allWorks author match against profile ID, Clerk ID, or username
      const target = allWorks.find((w) => w.id === workId)
      if (target) {
        if (userProfileId && target.author?.id === userProfileId) return true
        if (user?.id && (target.author?.id === user.id || (target as any).authorId === user.id)) return true
        if (
          user?.username &&
          target.author?.handle &&
          target.author.handle.toLowerCase() === user.username.toLowerCase()
        ) {
          return true
        }
      }
      return false
    },
    [writerWorks, allWorks, userProfileId, user?.id, user?.username]
  )

  // Fetch user reading progress directly from Database for authenticated reader
  const reloadUserReadingProgressFromDb = React.useCallback(async () => {
    if (!isSignedIn || !user?.id) {
      setIsReadingProgressLoading(false)
      return
    }
    try {
      setIsReadingProgressLoading(true)
      const dbProgressList = await getAllUserReadingProgressServerFn({ data: { userId: user.id } })
      if (Array.isArray(dbProgressList) && dbProgressList.length > 0) {
        setReadingProgress((prev) => {
          const merged = { ...prev }
          for (const item of dbProgressList) {
            // Authors reading their own works should never appear in currently reading
            if (!item.work_id || isOwnWork(item.work_id)) {
              delete merged[item.work_id]
              continue
            }

            const matchedWork = allWorks.find((w) => w.id === item.work_id)
            const matchedChapter = matchedWork?.chapters?.find((c) => c.id === item.chapter_id)
            const chNum = (item as any).chapter_number || matchedChapter?.number || 1
            const chTitle = (item as any).chapter_title || matchedChapter?.title || `Chapter ${chNum}`

            merged[item.work_id] = {
              workId: item.work_id,
              chapterId: item.chapter_id || matchedWork?.chapters?.[0]?.id || 'ch-1',
              chapterNumber: chNum,
              chapterTitle: chTitle,
              progressPercent: Math.min(100, Math.max(0, Math.round(Number(item.progress_percent || 0)))),
              lastReadAt: item.last_read_at || new Date().toISOString(),
            }
          }
          return merged
        })
      }
    } catch (err) {
      console.warn('[AppContext] Failed to load reading progress from DB:', err)
    } finally {
      setIsReadingProgressLoading(false)
    }
  }, [isSignedIn, user?.id, allWorks, isOwnWork])

  const worksRequestSeqRef = React.useRef(0)

  // Fetch works from Database (works_with_collections view) and sync into allWorks.
  // Restricted strictly to authenticated admin users with a hard limit of 15 items.
  const reloadWorksFromDb = React.useCallback(async (opts?: { force?: boolean }) => {
    // Only execute if an admin session is active or explicitly forced (e.g., in controlled tests or admin panel)
    const isAdmin = typeof window !== 'undefined' && Boolean(
      sessionStorage.getItem('hatchpen_admin_session_token') ||
      localStorage.getItem('hatchpen_admin_session_token') ||
      sessionStorage.getItem('tellnest_admin_session_token') ||
      localStorage.getItem('tellnest_admin_session_token')
    )

    if (!isAdmin && !opts?.force) {
      return
    }

    const seq = ++worksRequestSeqRef.current
    try {
      setIsWorksLoading((loading) => (allWorks.length === 0 ? true : loading))
      setWorksError(false)
      const dbWorks = await getPlatformWorksServerFn({ data: { limit: 15 } })
      if (seq !== worksRequestSeqRef.current) {
        return
      }
      setWorksError(false)
      if (Array.isArray(dbWorks) && dbWorks.length > 0) {
        const cappedWorks = dbWorks.slice(0, 15)
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem('hatchpen_cached_platform_works', JSON.stringify(cappedWorks))
          } catch (e) {}
        }
        setAllWorks((prev) => {
          let updated = [...prev]
          for (const dbW of cappedWorks) {
            const idx = updated.findIndex((w) => w.id === dbW.id)
            if (idx >= 0) {
              updated[idx] = { ...updated[idx], ...dbW }
            } else {
              updated.unshift(dbW as any)
            }
          }
          if (!isSignedIn) {
            // Strip any protected discovery collections and flags when logged out
            updated = updated.map((w) => ({
              ...w,
              rising: false,
              collection: (w.collection || []).filter(
                (c: string) => c !== 'rising_stories' && c !== 'new_voices' && c !== 'fresh_voices'
              ),
            }))
          }
          return updated
        })
      } else if (Array.isArray(dbWorks) && dbWorks.length === 0) {
        // Genuine empty catalog returned from DB
        setAllWorks([])
      }
    } catch (err) {
      if (seq !== worksRequestSeqRef.current) return
      console.warn('[AppContext] Failed to load DB works:', err)
      setWorksError(true)
    } finally {
      if (seq === worksRequestSeqRef.current) {
        setIsWorksLoading(false)
      }
    }
  }, [isSignedIn, allWorks.length])

  // Auto-enrich reading progress metadata (chapter numbers/titles) when allWorks finishes hydrating from DB
  useEffect(() => {
    if (allWorks.length === 0) return
    setReadingProgress((prev) => {
      let changed = false
      const updated = { ...prev }
      for (const [workId, prog] of Object.entries(updated)) {
        const work = allWorks.find((w) => w.id === workId)
        if (work && work.chapters && work.chapters.length > 0) {
          const ch = work.chapters.find((c) => c.id === prog.chapterId)
          if (ch) {
            if (prog.chapterNumber !== ch.number || prog.chapterTitle !== ch.title) {
              updated[workId] = {
                ...prog,
                chapterNumber: ch.number,
                chapterTitle: ch.title,
              }
              changed = true
            }
          }
        }
      }
      return changed ? updated : prev
    })
  }, [allWorks])

  // Fetch writer works directly from Database for authenticated writer (sequence-guarded, works across all routes)
  const reloadWriterWorksFromDb = React.useCallback(async () => {
    if (!isSignedIn || !user?.id) {
      setWriterWorks([])
      setHasLoadedWriterWorks(false)
      setWriterWorksError(null)
      setIsWriterWorksLoading(false)
      return
    }
    const seq = ++writerWorksReqSeqRef.current
    try {
      setIsWriterWorksLoading(true)
      setWriterWorksError(null)
      const res = await getWriterWorksServerFn({ data: { clerkUserId: user.id } })
      if (seq !== writerWorksReqSeqRef.current) return
      if (res && Array.isArray(res.works)) {
        setWriterWorks(res.works)
        setWriterTotalReads(res.totalReads || 0)
        setWriterTotalSaves(res.totalSaves || 0)
        setWriterDraftsCount(res.activeDraftsCount || 0)
        setHasLoadedWriterWorks(true)
      }
    } catch (err: any) {
      if (seq !== writerWorksReqSeqRef.current) return
      console.warn('[AppContext] Failed to load writer manuscripts from DB:', err)
      setWriterWorksError(err?.message || 'Could not load your manuscripts from database.')
    } finally {
      if (seq === writerWorksReqSeqRef.current) {
        setIsWriterWorksLoading(false)
      }
    }
  }, [isSignedIn, user?.id])

  useEffect(() => {
    if (isUserLoaded && isSignedIn && user?.id) {
      const path = currentPathname || (typeof window !== 'undefined' ? window.location.pathname : '')
      const isAuthTransitionRoute =
        path.startsWith('/onboarding') || path.startsWith('/sso-callback')
      if (!isAuthTransitionRoute && autoLoadedWriterUserRef.current !== user.id) {
        autoLoadedWriterUserRef.current = user.id
        void reloadWriterWorksFromDb()
      }
    } else if (isUserLoaded && !isSignedIn) {
      autoLoadedWriterUserRef.current = null
      writerWorksReqSeqRef.current++
      setWriterWorks([])
      setHasLoadedWriterWorks(false)
      setWriterWorksError(null)
    }
  }, [isUserLoaded, isSignedIn, user?.id, currentPathname, reloadWriterWorksFromDb])

  // Load user bookmarks and follows strictly from DB when authenticated
  useEffect(() => {
    const handleExplicitLogout = () => {
      setSavedWorkIds([])
      setReadingProgress({})
      setIsReadingProgressLoading(false)
      setFollowedAuthorIds([])
      setNotifications([])
      setUserProfileId(null)
      setCustomAvatarUrlState(null)
      setUserDisplayNameState(null)
      setUserProfileUsernameState(null)
      setWriterWorks([])
      if (typeof window !== 'undefined') {
        try {
          localStorage.removeItem('hatchpen_cached_bookmarks')
          localStorage.removeItem('hatchpen_custom_avatar')
          localStorage.removeItem('tellnest_custom_avatar')
          localStorage.removeItem('hatchpen_display_name')
          localStorage.removeItem('hatchpen_username')
        } catch (e) {}
      }
    }
    window.addEventListener('hatchpen:logged-out', handleExplicitLogout)
    return () => window.removeEventListener('hatchpen:logged-out', handleExplicitLogout)
  }, [])

  useEffect(() => {
    if (!isUserLoaded) return

    if (!isSignedIn || !user?.id) {
      setSavedWorkIds([])
      setReadingProgress({})
      setIsReadingProgressLoading(false)
      setFollowedAuthorIds([])
      setNotifications([])
      setUserProfileId(null)
      setCustomAvatarUrlState(null)
      setUserDisplayNameState(null)
      setUserProfileUsernameState(null)
      if (typeof window !== 'undefined') {
        try {
          localStorage.removeItem('hatchpen_cached_bookmarks')
          localStorage.removeItem('hatchpen_custom_avatar')
          localStorage.removeItem('tellnest_custom_avatar')
          localStorage.removeItem('hatchpen_display_name')
          localStorage.removeItem('hatchpen_username')
        } catch (e) {}
      }
      return
    }

    let isMounted = true
    async function loadUserData() {
      // Do NOT load user session bootstrap if user is actively onboarding
      if (typeof window !== 'undefined' && user?.id) {
        const isCompleted =
          localStorage.getItem(`hatchpen_onboarding_completed_${user.id}`) === 'true' ||
          Boolean((user?.publicMetadata as any)?.onboardingCompleted)
        const isActive = sessionStorage.getItem('hatchpen_onboarding_active') === 'true'
        if (!isCompleted && isActive) {
          setIsReadingProgressLoading(false)
          return
        }
      }

      setIsReadingProgressLoading(true)
      try {
        const bootstrap = await getUserSessionBootstrapServerFn({ data: user!.id })
        if (isMounted) {
          if (bootstrap.profileId) {
            setUserProfileId(bootstrap.profileId)
          }

          if (bootstrap.profile) {
            if (bootstrap.profile.display_name) {
              setUserDisplayNameState(bootstrap.profile.display_name)
              if (typeof window !== 'undefined') {
                try {
                  localStorage.setItem('hatchpen_display_name', bootstrap.profile.display_name)
                } catch (e) {}
              }
            }

            if (bootstrap.profile.username) {
              setUserProfileUsernameState(bootstrap.profile.username)
              if (typeof window !== 'undefined') {
                try {
                  localStorage.setItem('hatchpen_username', bootstrap.profile.username)
                } catch (e) {}
              }
            }

            if (bootstrap.profile.avatar_path === 'none') {
              setCustomAvatarUrlState('none')
              if (typeof window !== 'undefined') {
                try {
                  localStorage.setItem('hatchpen_custom_avatar', 'none')
                } catch (e) {}
              }
            } else if (bootstrap.profile.avatar_path && !isDefaultOrInitialAvatar(bootstrap.profile.avatar_path)) {
              setCustomAvatarUrlState(bootstrap.profile.avatar_path)
              if (typeof window !== 'undefined') {
                try {
                  localStorage.setItem('hatchpen_custom_avatar', bootstrap.profile.avatar_path)
                } catch (e) {}
              }
            } else {
              // If DB avatar is null or a default initial, check if localStorage retains a valid custom avatar
              const cachedAvatar =
                typeof window !== 'undefined'
                  ? localStorage.getItem('hatchpen_custom_avatar') || localStorage.getItem('tellnest_custom_avatar')
                  : null

              if (cachedAvatar && cachedAvatar !== 'none' && !isDefaultOrInitialAvatar(cachedAvatar)) {
                setCustomAvatarUrlState(cachedAvatar)
                // Background sync to DB so it persists permanently in user's profile
                updateUserProfileServerFn({
                  data: {
                    clerkUserId: user!.id,
                    avatarUrl: cachedAvatar,
                  },
                }).catch(() => {})
              } else if (bootstrap.profile.avatar_path) {
                // If no custom avatar in localStorage, use DB avatar if available
                setCustomAvatarUrlState(bootstrap.profile.avatar_path)
              } else {
                setCustomAvatarUrlState(null)
                if (typeof window !== 'undefined') {
                  try {
                    localStorage.removeItem('hatchpen_custom_avatar')
                    localStorage.removeItem('tellnest_custom_avatar')
                  } catch (e) {}
                }
              }
            }
          }

          if (Array.isArray(bootstrap.bookmarkIds)) {
            setSavedWorkIds(bootstrap.bookmarkIds)
            if (typeof window !== 'undefined') {
              try {
                localStorage.setItem('hatchpen_cached_bookmarks', JSON.stringify(bootstrap.bookmarkIds))
              } catch (e) {}
            }
          }

          if (Array.isArray(bootstrap.followedAuthorIds)) {
            setFollowedAuthorIds(bootstrap.followedAuthorIds)
          }

          if (Array.isArray(bootstrap.notifications)) {
            setNotifications(bootstrap.notifications)
          }

          // Hydrate user reading progress directly from bootstrap in 1 unified roundtrip
          if (Array.isArray(bootstrap.readingProgress) && bootstrap.readingProgress.length > 0) {
            setReadingProgress((prev) => {
              const merged = { ...prev }
              for (const item of bootstrap.readingProgress) {
                if (!item.work_id || isOwnWork(item.work_id)) {
                  delete merged[item.work_id]
                  continue
                }
                const matchedWork = allWorks.find((w) => w.id === item.work_id)
                const matchedChapter = matchedWork?.chapters?.find((c) => c.id === item.chapter_id)
                const chNum = (item as any).chapter_number || matchedChapter?.number || 1
                const chTitle = (item as any).chapter_title || matchedChapter?.title || `Chapter ${chNum}`
                merged[item.work_id] = {
                  workId: item.work_id,
                  chapterId: item.chapter_id || matchedWork?.chapters?.[0]?.id || 'ch-1',
                  chapterNumber: chNum,
                  chapterTitle: chTitle,
                  progressPercent: Math.min(100, Math.max(0, Math.round(Number(item.progress_percent || 0)))),
                  lastReadAt: item.last_read_at || new Date().toISOString(),
                }
              }
              return merged
            })
          }

          // Hydrate user reading preferences & atmosphere theme from DB
          const profile = bootstrap.profile
          if (profile?.preferences?.reading) {
            const r = profile.preferences.reading
            const partial: Partial<ReaderSettings> = {}
            if (r.fontSize) partial.fontSize = r.fontSize
            if (r.fontFamily) partial.fontFamily = r.fontFamily
            if (r.lineHeight) partial.lineHeight = r.lineHeight
            if (typeof r.customLineHeight === 'number') partial.customLineHeight = r.customLineHeight
            if (r.theme) partial.theme = r.theme
            updateReaderSettings(partial)

            if (r.atmosphereTone) {
              setSiteTheme(r.atmosphereTone === 'obsidian' ? 'dark' : r.atmosphereTone)
            }
          }

          if (profile?.preferences?.readerUx && typeof window !== 'undefined') {
            const ux = profile.preferences.readerUx
            if (typeof ux.inlineMarginalia === 'boolean') {
              localStorage.setItem('relay_reader_inline_marginalia', String(ux.inlineMarginalia))
            }
            if (typeof ux.continuousScroll === 'boolean') {
              localStorage.setItem('relay_reader_continuous_scroll', String(ux.continuousScroll))
            }
            if (typeof ux.floatingToc === 'boolean') {
              localStorage.setItem('relay_reader_floating_toc', String(ux.floatingToc))
            }
          }
        }
      } catch (err) {
        console.warn('[AppContext] Failed to load user data from DB:', err)
      } finally {
        if (isMounted) {
          setIsReadingProgressLoading(false)
        }
      }
    }

    loadUserData()

    const handleOnboardingCompleted = () => {
      if (isMounted && user?.id) {
        loadUserData()
      }
    }
    window.addEventListener('hatchpen:onboarding-completed', handleOnboardingCompleted)

    return () => {
      isMounted = false
      window.removeEventListener('hatchpen:onboarding-completed', handleOnboardingCompleted)
    }
  }, [user?.id, isSignedIn, isUserLoaded, allWorks, isOwnWork])

  // Automatically purge any own works from readingProgress whenever writerWorks or allWorks updates
  useEffect(() => {
    if (!isUserLoaded || !isSignedIn) return
    setReadingProgress((prev) => {
      let hasOwn = false
      for (const wId of Object.keys(prev)) {
        if (isOwnWork(wId)) {
          hasOwn = true
          break
        }
      }
      if (!hasOwn) return prev
      const next = { ...prev }
      for (const wId of Object.keys(next)) {
        if (isOwnWork(wId)) {
          delete next[wId]
        }
      }
      return next
    })
  }, [writerWorks, allWorks, userProfileId, isOwnWork, isUserLoaded, isSignedIn])

  const [notifications, setNotifications] = useState<NotificationItem[]>([])

  // Listen to notifications via Supabase Realtime (WebSockets)
  useEffect(() => {
    if (!userProfileId) return

    let isMounted = true
    let channel: any = null

    const connectChannel = () => {
      if (!isMounted) return
      channel = supabase
        .channel(`realtime:notifications:${userProfileId}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${userProfileId}`,
          },
          (payload: any) => {
            const row = payload.new
            if (!row || row.user_id !== userProfileId) return
            const meta = row.metadata || {}
            const newNotif: NotificationItem = {
              id: row.id,
              type: row.type === 'new_chapter' ? 'publish' : 'update',
              actorName: meta.actorName || 'A reader',
              actorAvatar: meta.actorAvatar || '/unisex-avatar.svg',
              title: meta.title || (row.type === 'new_follower' ? 'New Follower' : 'New Notification'),
              description: meta.description || 'Activity on your profile',
              targetUrl: meta.targetUrl || '/write',
              timestamp: 'Just now',
              isRead: false,
            }

            setNotifications((prev) => [newNotif, ...prev])
            showToast(`🔔 ${newNotif.title}: ${newNotif.actorName}`)
          }
        )
        .subscribe()
    }

    let cleanupTimer: any = null
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      const idleId = (window as any).requestIdleCallback(connectChannel, { timeout: 3000 })
      cleanupTimer = () => {
        if ('cancelIdleCallback' in window) {
          ;(window as any).cancelIdleCallback(idleId)
        }
      }
    } else {
      const timer = setTimeout(connectChannel, 1500)
      cleanupTimer = () => clearTimeout(timer)
    }

    return () => {
      isMounted = false
      if (cleanupTimer) cleanupTimer()
      if (channel) {
        supabase.removeChannel(channel)
      }
    }
  }, [userProfileId])
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const showToast = useCallback((msg: string) => {
    setToastMessage(msg)
    setTimeout(() => {
      setToastMessage(current => (current === msg ? null : current))
    }, 2800)
  }, [])
  const [userDisplayName, setUserDisplayNameState] = useState<string | null>(() => {
    if (initialAuthUser?.displayName) return initialAuthUser.displayName
    if (typeof window !== 'undefined') {
      try {
        return localStorage.getItem('hatchpen_display_name')
      } catch (e) {}
    }
    return null
  })

  const setUserDisplayName = (name: string | null) => {
    setUserDisplayNameState(name)
    if (typeof window !== 'undefined') {
      try {
        if (name) {
          localStorage.setItem('hatchpen_display_name', name)
        } else {
          localStorage.removeItem('hatchpen_display_name')
        }
      } catch (e) {}
    }
  }

  const [userProfileUsername, setUserProfileUsernameState] = useState<string | null>(() => {
    if (initialAuthUser?.username) return initialAuthUser.username
    if (typeof window !== 'undefined') {
      try {
        return localStorage.getItem('hatchpen_username')
      } catch (e) {}
    }
    return null
  })

  const setUserProfileUsername = (uname: string | null) => {
    setUserProfileUsernameState(uname)
    if (typeof window !== 'undefined') {
      try {
        if (uname) {
          localStorage.setItem('hatchpen_username', uname)
        } else {
          localStorage.removeItem('hatchpen_username')
        }
      } catch (e) {}
    }
  }

  const [customAvatarUrl, setCustomAvatarUrlState] = useState<string | null>(() => {
    if (initialAuthUser?.avatarUrl) return initialAuthUser.avatarUrl
    if (typeof window !== 'undefined') {
      try {
        return localStorage.getItem('hatchpen_custom_avatar') || localStorage.getItem('tellnest_custom_avatar')
      } catch (e) {}
    }
    return null
  })

  // ── Global Taxonomy from Database (with instant fallback) ───────────
  const [categories, setCategories] = useState<CategoryInfo[]>(CATEGORIES)
  const [genres, setGenres] = useState<GenreInfo[]>(GENRES)
  const [isTaxonomyLoading, setIsTaxonomyLoading] = useState(false)

  useEffect(() => {
    let isMounted = true
    const fetchTaxonomy = async () => {
      try {
        setIsTaxonomyLoading(true)
        const res = await getTaxonomyServerFn()
        if (isMounted && res) {
          if (res.categories && res.categories.length > 0) {
            setCategories(
              res.categories
                .map((c) => ({
                  id: c.id,
                  name: c.name,
                  slug: c.slug,
                  description: c.description || '',
                  worksCount: CATEGORIES.find((m) => m.slug === c.slug)?.worksCount || 0,
                  accentLetter: c.accentLetter || c.name.charAt(0),
                }))
                .sort((a, b) => a.name.localeCompare(b.name))
            )
          }
          if (res.genres && res.genres.length > 0) {
            setGenres(
              res.genres
                .map((g) => ({
                  id: g.id,
                  name: g.name,
                  slug: g.slug,
                  group: g.group,
                  description: g.description || '',
                  worksCount: GENRES.find((m) => m.slug === g.slug)?.worksCount || 0,
                }))
                .sort((a, b) => a.name.localeCompare(b.name))
            )
          }
        }
      } catch (err) {
        console.warn('[AppContext] Failed to fetch live taxonomy from DB, using cache/mock:', err)
      } finally {
        if (isMounted) setIsTaxonomyLoading(false)
      }
    }

    fetchTaxonomy()
    return () => {
      isMounted = false
    }
  }, [])

  const getCategoryBySlug = (slug: string) => categories.find((c) => c.slug === slug)
  const getGenreBySlug = (slug: string) => genres.find((g) => g.slug === slug)


  const setCustomAvatarUrl = (url: string | null) => {
    setCustomAvatarUrlState(url)
    if (typeof window !== 'undefined') {
      try {
        if (url) {
          localStorage.setItem('hatchpen_custom_avatar', url)
          localStorage.setItem('tellnest_custom_avatar', url)
        } else {
          localStorage.removeItem('hatchpen_custom_avatar')
          localStorage.removeItem('tellnest_custom_avatar')
        }
      } catch (e) {}
    }
  }

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false)
  const [authReturnUrl, setAuthReturnUrl] = useState<string | null>(null)
  const [authModalCanClose, setAuthModalCanClose] = useState(true)
  const [authModalTitle, setAuthModalTitle] = useState<string | null>(null)
  const [authModalReason, setAuthModalReason] = useState<string | null>(null)

  const openAuthModal = useCallback((returnUrl?: string, options?: AuthModalOptions) => {
    if (
      returnUrl &&
      returnUrl !== 'sign-in' &&
      returnUrl !== 'sign-up' &&
      returnUrl !== '/sign-in' &&
      returnUrl !== '/sign-up' &&
      !returnUrl.startsWith('/sign-in') &&
      !returnUrl.startsWith('/sign-up') &&
      !returnUrl.startsWith('/sso-callback')
    ) {
      setAuthReturnUrl(returnUrl.startsWith('/') ? returnUrl : `/${returnUrl}`)
    } else {
      setAuthReturnUrl('/')
    }
    setAuthModalCanClose(options?.canClose !== false)
    setAuthModalTitle(options?.title || null)
    setAuthModalReason(options?.reason || null)
    setIsAuthModalOpen(true)
  }, [])

  const closeAuthModal = useCallback((force = false) => {
    if (!force && !authModalCanClose && !isSignedIn) return
    setIsAuthModalOpen(false)
    setAuthModalCanClose(true)
    setAuthReturnUrl(null)
    setAuthModalTitle(null)
    setAuthModalReason(null)
  }, [authModalCanClose, isSignedIn])

  // Automatically dismiss auth modal and reset closure locks once reader logs in
  useEffect(() => {
    if (isSignedIn && isAuthModalOpen) {
      closeAuthModal(true)
    }
  }, [isSignedIn, isAuthModalOpen, closeAuthModal])

  const [isPublicWriteModalOpen, setIsPublicWriteModalOpen] = useState(false)
  const openPublicWriteModal = () => setIsPublicWriteModalOpen(true)
  const closePublicWriteModal = () => setIsPublicWriteModalOpen(false)

  // Global Manuscript Extraction & Modals
  const [isExtractingManuscript, setIsExtractingManuscript] = useState(false)
  const [extractionElapsedSeconds, setExtractionElapsedSeconds] = useState(0)
  const [extractionError, setExtractionError] = useState<string | null>(null)
  const [extractedManuscriptResult, setExtractedManuscriptResult] = useState<ParseStoryPdfResult | null>(null)
  const [showExtractionCompletionModal, setShowExtractionCompletionModal] = useState(false)
  const [isImportModalOpen, setIsImportModalOpen] = useState(false)

  // Timer during active manuscript background extraction
  useEffect(() => {
    let timer: any = null
    if (isExtractingManuscript) {
      setExtractionElapsedSeconds(0)
      timer = setInterval(() => {
        setExtractionElapsedSeconds((prev) => prev + 1)
      }, 1000)
    }
    return () => {
      if (timer) clearInterval(timer)
    }
  }, [isExtractingManuscript])

  // Prevent accidental tab closure or navigation while manuscript extraction is in progress
  useEffect(() => {
    if (!isExtractingManuscript) return

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }

    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
    }
  }, [isExtractingManuscript])

  const openImportModal = useCallback(() => {
    setIsImportModalOpen(true)
  }, [])

  const closeImportModal = useCallback(() => {
    // Per live instruction 6: When extracted manuscript is present, neither modal can be closed by clicking outside/Escape
    if (extractedManuscriptResult) {
      return
    }
    setIsImportModalOpen(false)
  }, [extractedManuscriptResult])

  const dismissCompletionAndOpenReview = useCallback(() => {
    setShowExtractionCompletionModal(false)
    setIsImportModalOpen(true)
  }, [])

  const cancelExtractedManuscript = useCallback(() => {
    setExtractedManuscriptResult(null)
    setShowExtractionCompletionModal(false)
    setIsImportModalOpen(false)
    setExtractionError(null)
  }, [])

  const clearExtractedManuscript = useCallback(() => {
    setExtractedManuscriptResult(null)
    setShowExtractionCompletionModal(false)
    setIsImportModalOpen(false)
  }, [])

  const startBackgroundExtraction = useCallback(async (file: File, clerkUserId: string) => {
    setIsExtractingManuscript(true)
    setExtractionError(null)

    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as string)
        reader.onerror = (err) => reject(err)
        reader.readAsDataURL(file)
      })

      const parseResult = await parseStoryPdfServerFn({
        data: {
          pdfBase64: base64Data,
          clerkUserId,
        },
      })

      if (typeof window !== 'undefined') {
        try {
          const raw = sessionStorage.getItem('hatchpen_cached_pdf_imports')
          const store = raw ? JSON.parse(raw) : {}
          const key = `${file.name.toLowerCase().trim()}_${file.size}`
          store[key] = {
            fileName: file.name,
            fileSize: file.size,
            extractedAt: Date.now(),
            parseResult,
          }
          sessionStorage.setItem('hatchpen_cached_pdf_imports', JSON.stringify(store))
        } catch {}
      }

      setExtractedManuscriptResult(parseResult)
      setIsExtractingManuscript(false)
      setIsImportModalOpen(false)
      setShowExtractionCompletionModal(true)
    } catch (err: any) {
      console.error('[AppContext] Background extraction error:', err)
      const errorMsg = err?.message || 'Failed to extract story from manuscript PDF.'
      setExtractionError(errorMsg)
      setIsExtractingManuscript(false)
      showToast(errorMsg)
    }
  }, [showToast])

  // User Onboarding Active State
  const [isOnboardingActive, setIsOnboardingActive] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return sessionStorage.getItem('hatchpen_onboarding_active') === 'true'
    }
    return false
  })

  useEffect(() => {
    const handleOnboardingCompleted = () => {
      setIsOnboardingActive(false)
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('hatchpen_onboarding_active')
      }
    }
    const handleOnboardingActive = (e: any) => {
      const active = Boolean(e?.detail?.active)
      setIsOnboardingActive(active)
      if (typeof window !== 'undefined') {
        if (active) {
          sessionStorage.setItem('hatchpen_onboarding_active', 'true')
        } else {
          sessionStorage.removeItem('hatchpen_onboarding_active')
        }
      }
    }
    window.addEventListener('hatchpen:onboarding-completed', handleOnboardingCompleted)
    window.addEventListener('hatchpen:onboarding-active', handleOnboardingActive)
    return () => {
      window.removeEventListener('hatchpen:onboarding-completed', handleOnboardingCompleted)
      window.removeEventListener('hatchpen:onboarding-active', handleOnboardingActive)
    }
  }, [])

  // Mobile Navigation Drawer
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false)

  // Scroll state for Nav / Header experiment
  const [isHeaderScrolled, setIsHeaderScrolled] = useState(false)

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('relay_stories_reader_settings', JSON.stringify(readerSettings))
      } catch (e) {}
    }
  }, [readerSettings])

  const setSiteTheme = (mode: 'light' | 'dark' | 'auto' | 'linen' | 'sage' | 'paper' | 'sepia') => {
    setSiteThemeState(mode)
    if (typeof window !== 'undefined') {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
      const resolved = mode === 'auto' ? (prefersDark ? 'dark' : 'light') : mode
      const root = document.documentElement
      root.classList.remove('light', 'dark', 'theme-sepia', 'theme-linen', 'theme-sage', 'theme-paper')
      root.classList.add(resolved)
      if (resolved === 'linen' || resolved === 'sepia') {
        root.classList.add('theme-sepia', 'theme-linen')
      } else if (resolved === 'sage') {
        root.classList.add('theme-sage')
      } else if (resolved === 'paper') {
        root.classList.add('theme-paper')
      }
      root.setAttribute('data-theme', resolved)
      root.style.colorScheme = resolved === 'dark' ? 'dark' : 'light'
      localStorage.setItem('theme', mode)
    }
  }

  const updateReaderSettings = (partial: Partial<ReaderSettings>) => {
    setReaderSettings(prev => {
      const next = { ...prev, ...partial }
      // If reader theme changes, update document root data-theme if in reading mode
      if (partial.theme && typeof window !== 'undefined') {
        const root = document.documentElement
        root.classList.remove('light', 'dark', 'theme-sepia')
        if (partial.theme === 'sepia') {
          root.classList.add('theme-sepia')
          root.setAttribute('data-theme', 'sepia')
        } else {
          root.classList.add(partial.theme)
          root.setAttribute('data-theme', partial.theme)
        }
      }
      return next
    })
  }

  const persistBookmarksCache = (ids: string[]): string[] => {
    const deduped = Array.from(new Set(ids.filter(Boolean)))
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('hatchpen_cached_bookmarks', JSON.stringify(deduped))
      } catch (e) {}
    }
    return deduped
  }

  const toggleSaveWork = async (
    workId: string
  ): Promise<{ success: boolean; isSaved?: boolean; saveCount?: number } | void> => {
    const cleanWorkId = typeof workId === 'string' ? workId.trim() : ''
    if (!cleanWorkId) return

    const targetWork = getWorkById(cleanWorkId)
    const resolvedWorkId = targetWork?.id || cleanWorkId

    // 1. Strict Requirement: If user is not signed in, show Sign In / Sign Up modal immediately
    if (!isSignedIn || !user) {
      if (targetWork) {
        saveFunnelAttribution({
          storyId: targetWork.id,
          storyTitle: targetWork.title,
          storySlug: getWorkSlug(targetWork),
          genre: targetWork.genre,
          contentType: normalizeContentType(targetWork.category, targetWork.categorySlug),
          language: targetWork.language,
          authorId: targetWork.author?.id,
          targetPath: typeof window !== 'undefined' ? window.location.pathname : undefined,
          signupSource: 'bookmark',
        })
      }
      openAuthModal()
      showToast('Please sign in to bookmark stories to your library')
      return
    }

    // 2. Per-work in-flight lock prevents rapid double-click DB/state races
    if (pendingBookmarkWorkIdsRef.current.has(resolvedWorkId)) {
      return
    }
    pendingBookmarkWorkIdsRef.current.add(resolvedWorkId)

    // 3. Optimistic UI + localStorage cache + catalog save count update
    const currentlySaved =
      savedWorkIds.includes(resolvedWorkId) || savedWorkIds.includes(cleanWorkId)
    const previousSavedIds = savedWorkIds
    const nextOptimisticIds = currentlySaved
      ? previousSavedIds.filter((id) => id !== resolvedWorkId && id !== cleanWorkId)
      : [...previousSavedIds, resolvedWorkId]

    setSavedWorkIds(persistBookmarksCache(nextOptimisticIds))
    showToast(currentlySaved ? 'Removed from Library' : 'Saved to your Library')

    setAllWorks((prev) =>
      prev.map((w) =>
        w.id === resolvedWorkId
          ? {
              ...w,
              totalSaves: Math.max(0, Number(w.totalSaves || 0) + (currentlySaved ? -1 : 1)),
            }
          : w
      )
    )

    // 4. Persist directly to PostgreSQL DB and reconcile canonical state
    try {
      const res: any = await toggleBookmarkServerFn({
        data: {
          clerkUserId: user.id,
          workId: resolvedWorkId,
        },
      })

      if (res && Array.isArray(res.bookmarkIds)) {
        setSavedWorkIds(persistBookmarksCache(res.bookmarkIds))
      }
      if (res && typeof res.saveCount === 'number') {
        const canonicalWorkId = res.workId || resolvedWorkId
        setAllWorks((prev) =>
          prev.map((w) =>
            w.id === canonicalWorkId ? { ...w, totalSaves: res.saveCount } : w
          )
        )
      }
      if (res?.success && res?.isSaved === true) {
        const workForAnalytics = targetWork || getWorkById(resolvedWorkId) || { id: resolvedWorkId }
        trackAnalyticsEvent(
          'story_bookmark',
          buildStoryAnalyticsParams(workForAnalytics, true),
          { dedupeKey: `story_bookmark:${resolvedWorkId}`, dedupeWindowMs: 1000 }
        )
      }
      return {
        success: true,
        isSaved: Boolean(res?.isSaved),
        saveCount: typeof res?.saveCount === 'number' ? res.saveCount : undefined,
      }
    } catch (err) {
      console.error('[AppContext] Failed to update bookmark in DB:', err)
      showToast('Failed to save bookmark. Please try again.')
      setSavedWorkIds(persistBookmarksCache(previousSavedIds))
      setAllWorks((prev) =>
        prev.map((w) =>
          w.id === resolvedWorkId
            ? {
                ...w,
                totalSaves: Math.max(0, Number(w.totalSaves || 0) + (currentlySaved ? 1 : -1)),
              }
            : w
        )
      )
      return { success: false }
    } finally {
      pendingBookmarkWorkIdsRef.current.delete(resolvedWorkId)
    }
  }

  const isWorkSaved = (workId: string) => savedWorkIds.includes(workId)

  const toggleFollowAuthor = (authorId: string) => {
    // 1. If not authenticated, open login/signup modal immediately
    if (!isSignedIn || !user) {
      openAuthModal()
      showToast('Please sign in to follow authors')
      return
    }

    const cleanId = authorId.trim().toLowerCase()
    const currentlyFollowed = isAuthorFollowed(authorId)
    const authorObj =
      allWorks.find((w) => w.author.id.toLowerCase() === cleanId || w.author.handle?.toLowerCase() === cleanId)?.author ||
      AUTHORS.find((a) => a.id.toLowerCase() === cleanId || a.handle.toLowerCase() === cleanId)
    const name = authorObj ? authorObj.name : 'Author'

    // 2. Optimistic UI update
    setFollowedAuthorIds((prev) => {
      if (currentlyFollowed) {
        showToast(`Unfollowed ${name}`)
        return prev.filter((id) => id.toLowerCase().trim() !== cleanId)
      } else {
        showToast(`Now following ${name}`)
        return [...prev, authorId]
      }
    })

    // 3. Persist directly to PostgreSQL database via server function
    toggleFollowAuthorServerFn({
      data: {
        clerkUserId: user.id,
        targetAuthorId: authorId,
      },
    })
      .then((res) => {
        if (!res.success) {
          // Rollback and notify
          setFollowedAuthorIds((prev) =>
            currentlyFollowed ? [...prev, authorId] : prev.filter((id) => id !== authorId)
          )
          if (res.message) showToast(res.message)
          return
        }
        if (res && Array.isArray(res.followedAuthorIds)) {
          setFollowedAuthorIds(res.followedAuthorIds)
        }
      })
      .catch((err) => {
        console.error('[AppContext] Failed to update follow status in DB:', err)
        showToast('Failed to update follow status. Please try again.')
        // Rollback optimistic update
        setFollowedAuthorIds((prev) =>
          currentlyFollowed ? [...prev, authorId] : prev.filter((id) => id !== authorId)
        )
      })
  }

  const isAuthorFollowed = (authorId: string) => {
    if (!authorId) return false
    const clean = authorId.toLowerCase().trim()
    return followedAuthorIds.some((id) => id.toLowerCase().trim() === clean)
  }

  const updateReadingProgress = (workId: string, progress: Partial<ReadingProgress>, options?: { immediate?: boolean }) => {
    // If user is reading their own book, do not track reading progress!
    if (isOwnWork(workId)) {
      setReadingProgress((prev) => {
        if (!prev[workId]) return prev
        const next = { ...prev }
        delete next[workId]
        return next
      })
      return
    }

    const nowIso = new Date().toISOString()
    const safePercent = typeof progress.progressPercent === 'number'
      ? Math.min(100, Math.max(0, Math.round(progress.progressPercent)))
      : undefined

    let highWaterPercent = safePercent

    setReadingProgress(prev => {
      const existing = prev[workId]

      // High-water mark rule:
      // If we are updating the SAME chapter, NEVER downgrade the reading percentage!
      let resolvedPercent = safePercent
      if (existing && progress.chapterId && existing.chapterId === progress.chapterId && safePercent !== undefined) {
        resolvedPercent = Math.max(existing.progressPercent || 0, safePercent)
      }
      highWaterPercent = resolvedPercent

      const next = {
        ...prev,
        [workId]: {
          ...(existing || {
            workId,
            chapterId: 'ch-1',
            chapterNumber: 1,
            chapterTitle: 'Chapter 1',
            progressPercent: 0,
            lastReadAt: nowIso
          }),
          ...progress,
          ...(resolvedPercent !== undefined ? { progressPercent: resolvedPercent } : {}),
          lastReadAt: nowIso
        }
      }
      return next
    })

    // Invalidate cached recommendation signals and notify other open tabs
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.removeItem('hatchpen_cached_rec_signals')
        if (userProfileId) {
          sessionStorage.removeItem(`hatchpen_cached_rec_signals_${userProfileId}`)
        }
        localStorage.setItem('hatchpen_last_read_sync', String(Date.now()))
      } catch {}
    }
  }

  const addWriterWork = (workData: Omit<WriterWorkSummary, 'id' | 'lastUpdated' | 'totalReads' | 'totalSaves'>) => {
    const newId = `writer-work-${Date.now()}`
    const newSummary: WriterWorkSummary = {
      ...workData,
      id: newId,
      totalReads: '0',
      totalSaves: 0,
      lastUpdated: 'Just now'
    }
    setWriterWorks(prev => [newSummary, ...prev])

    // Also register as a full work
    const fullNewWork: Work = {
      id: newId,
      title: workData.title,
      author: {
        id: 'auth-user',
        name: 'Syed Abbas',
        handle: 'syedabbas',
        avatar: '/unisex-avatar.svg',
        bio: 'Writer and editor. Exploring quiet prose and narrative architecture.',
        worksCount: writerWorks.length + 1,
        followersCount: 140,
        totalReads: '124K',
        verified: true
      },
      cover: workData.cover || '/default-book-cover.webp',
      category: workData.category,
      categorySlug: workData.category.toLowerCase().replace(/\s+/g, '-'),
      genre: workData.genre || 'Literary Fiction',
      genreSlug: (workData.genre || 'Literary Fiction').toLowerCase().replace(/\s+/g, '-'),
      tags: workData.tags && workData.tags.length > 0 ? workData.tags : [],
      language: 'English',
      status: 'Ongoing',
      visibility: 'Public',
      isMature: false,
      synopsis: 'A newly created manuscript exploring memory, form, and modern human connection.',
      fullDescription: 'An unfolding manuscript written on Hatchpen. Published directly by the author with file-based serialized chapters.',
      chaptersCount: workData.chaptersCount || 1,
      publishedChaptersCount: workData.status === 'Published' ? 1 : 0,
      totalReads: '0',
      totalSaves: 0,
      ratingScore: 5.0,
      ratingCount: 1,
      createdAt: 'Today',
      updatedAt: 'Just now',
      chapters: [
        {
          id: `ch-${Date.now()}-1`,
          number: 1,
          title: 'Chapter One',
          subtitle: 'The Beginning',
          status: workData.status === 'Published' ? 'published' : 'draft',
          wordCount: 1250,
          readTimeMinutes: 5,
          publishedAt: 'Today',
          content: 'The morning arrived without sound, wrapping the city in a cold silver fog that swallowed the tops of the towers...'
        }
      ]
    }
    setAllWorks(prev => [fullNewWork, ...prev])
    showToast('Work created successfully!')
    return newId
  }

  const getWorkById = (idOrSlug: string) => {
    if (!idOrSlug) return undefined
    const clean = idOrSlug.trim().toLowerCase()

    // 1. Check allWorks in state (which includes DB works once synced)
    const inState = allWorks.find(
      (w) =>
        w.id === idOrSlug ||
        (w.slug && w.slug.toLowerCase() === clean) ||
        getWorkSlug(w) === clean
    )
    if (inState) return inState

    // 2. Fallback to localStorage admin posted works (ensures instant availability even during cold boot / SSR)
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('hatchpen_admin_posted_works')
        if (stored) {
          const list: Work[] = JSON.parse(stored)
          const inLocal = list.find(
            (w) =>
              w.id === idOrSlug ||
              (w.slug && w.slug.toLowerCase() === clean) ||
              getWorkSlug(w) === clean
          )
          if (inLocal) return inLocal
        }
      } catch (e) {}
    }

    return undefined
  }
  const getAuthorById = (id: string): Author | undefined => {
    if (!id) return undefined
    // 1. Direct match across all current works (including DB and admin posted works)
    const fromWorks = allWorks.find(
      (w) => w.author.id === id || w.author.handle.toLowerCase() === id.toLowerCase()
    )
    if (fromWorks) return fromWorks.author

    // 2. Fallback to localStorage admin works
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('hatchpen_admin_posted_works')
        if (stored) {
          const list: Work[] = JSON.parse(stored)
          const matched = list.find(
            (w) => w.author.id === id || w.author.handle.toLowerCase() === id.toLowerCase()
          )
          if (matched) return matched.author
        }
      } catch (e) {}
    }

    return undefined
  }

  const updateChapterContent = (
    workId: string, 
    chapterId: string, 
    title: string, 
    content: string,
    status?: 'draft' | 'published',
    bannerImage?: string | null
  ) => {
    const cleanContent = typeof content === 'string' ? content.replace(/\\+[ \t]*(?=\r?\n|$)/g, '') : content
    setAllWorks(prev => prev.map(work => {
      const isMatch =
        work.id === workId ||
        work.slug === workId ||
        work.id.toLowerCase() === workId.toLowerCase() ||
        (work.slug && work.slug.toLowerCase() === workId.toLowerCase())
      if (!isMatch) return work
      const words = cleanContent.trim().split(/\s+/).filter(Boolean).length
      const nowIso = new Date().toISOString()
      
      let targetChapterNumber = 1
      let targetActNumber: number | undefined = undefined
      let targetActTitle: string | undefined = undefined

      const updatedChapters = work.chapters.map(ch => {
        if (ch.id !== chapterId) return ch
        targetChapterNumber = ch.number
        if (ch.actNumber) targetActNumber = ch.actNumber
        if (ch.actTitle) targetActTitle = ch.actTitle
        return {
          ...ch,
          title,
          content: cleanContent,
          bannerImage: bannerImage !== undefined ? (bannerImage || undefined) : ch.bannerImage,
          status: status || ch.status,
          wordCount: words,
          readTimeMinutes: Math.max(1, Math.ceil(words / 220)),
          updatedAt: nowIso
        }
      })

      // If chapter was in acts, also sync inside acts array
      const updatedActs = work.acts?.map(act => {
        if (!act.chapters?.some(c => c.id === chapterId)) return act
        return {
          ...act,
          updatedAt: nowIso,
          chapters: act.chapters.map(c => {
            if (c.id !== chapterId) return c
            targetActNumber = act.number
            targetActTitle = act.title
            return {
              ...c,
              title,
              content,
              bannerImage: bannerImage !== undefined ? (bannerImage || undefined) : c.bannerImage,
              status: status || c.status,
              wordCount: words,
              readTimeMinutes: Math.max(1, Math.ceil(words / 220)),
              updatedAt: nowIso
            }
          })
        }
      })

      const actSummary = targetActNumber ? `Act ${targetActNumber}` : ''
      const chSummary = `Ch ${targetChapterNumber}`
      const fullSummary = actSummary ? `${actSummary}, ${chSummary}` : chSummary

      return {
        ...work,
        updatedAt: nowIso,
        lastActivityAt: nowIso,
        lastActivityType: status === 'published' ? 'chapter_published' : 'chapter_updated',
        lastActivityDetail: {
          chapterId,
          chapterNumber: targetChapterNumber,
          chapterTitle: title,
          chapterStatus: status || 'draft',
          actNumber: targetActNumber,
          actTitle: targetActTitle,
          updatedAt: nowIso,
          summaryText: fullSummary
        },
        acts: updatedActs,
        chapters: updatedChapters
      }
    }))
    showToast('Draft autosaved')

    // Persist to PostgreSQL database asynchronously
    saveWriterChapterServerFn({
      data: {
        workId,
        chapterId,
        title,
        content,
        status,
        bannerImage,
      },
    }).catch((err) => {
      console.warn('[AppContext] Failed to save chapter to DB:', err)
    })
  }

  const addNewChapter = (workId: string, title: string, actId?: string): Chapter => {
    let createdChapter: Chapter | null = null
    const nowIso = new Date().toISOString()

    setAllWorks(prev => prev.map(work => {
      if (work.id !== workId) return work
      const nextNum = work.chapters.length + 1
      
      let matchedAct: Act | undefined
      if (actId && work.acts) {
        matchedAct = work.acts.find(a => a.id === actId)
      } else if (work.acts && work.acts.length > 0) {
        matchedAct = work.acts[work.acts.length - 1]
      }

      const newCh: Chapter = {
        id: `ch-${work.id}-${nextNum}`,
        number: nextNum,
        title: title || `Chapter ${nextNum}`,
        status: 'draft',
        actId: matchedAct?.id,
        actNumber: matchedAct?.number,
        actTitle: matchedAct?.title,
        isNew: true,
        wordCount: 0,
        readTimeMinutes: 1,
        content: '',
        publishedAt: nowIso,
        updatedAt: nowIso
      }
      createdChapter = newCh

      // Bubble up to Acts
      const updatedActs = work.acts?.map(act => {
        if (act.id !== matchedAct?.id) return act
        return {
          ...act,
          updatedAt: nowIso,
          chapters: [...(act.chapters || []), newCh]
        }
      })

      const actSummary = matchedAct ? `Act ${matchedAct.number}` : ''
      const summaryText = actSummary ? `${actSummary}, Ch ${nextNum}` : `Chapter ${nextNum}`

      return {
        ...work,
        chaptersCount: work.chaptersCount + 1,
        updatedAt: nowIso,
        lastActivityAt: nowIso,
        lastActivityType: 'chapter_drafted',
        lastActivityDetail: {
          chapterId: newCh.id,
          chapterNumber: nextNum,
          chapterTitle: newCh.title,
          chapterStatus: 'draft',
          actId: matchedAct?.id,
          actNumber: matchedAct?.number,
          actTitle: matchedAct?.title,
          updatedAt: nowIso,
          summaryText
        },
        acts: updatedActs,
        chapters: [...work.chapters, newCh]
      }
    }))
    showToast(`Added Chapter to ${workId}`)

    // Create in PostgreSQL database and replace optimistic chapter ID
    createWriterChapterServerFn({
      data: {
        workId,
        title: title || 'New Chapter',
        actId,
      },
    })
      .then((res) => {
        if (res?.chapter?.id) {
          const dbCh = res.chapter
          setAllWorks((prev) =>
            prev.map((w) => {
              if (w.id !== workId) return w
              return {
                ...w,
                chapters: w.chapters.map((ch) =>
                  ch.number === dbCh.number ? { ...ch, id: dbCh.id } : ch
                ),
              }
            })
          )
        }
      })
      .catch((err) => {
        console.warn('[AppContext] Failed to create chapter in DB:', err)
      })

    return createdChapter!
  }

  const addActToWork = (workId: string, title: string, description?: string) => {
    const nowIso = new Date().toISOString()
    setAllWorks(prev => prev.map(work => {
      if (work.id !== workId) return work
      const nextActNum = (work.acts?.length || 0) + 1
      const newAct: Act = {
        id: `act-${work.id}-${nextActNum}`,
        workId: work.id,
        number: nextActNum,
        title: title || `Act ${nextActNum}`,
        slug: `act-${nextActNum}`,
        description: description || `Narrative cycle ${nextActNum}`,
        status: 'published',
        chapters: []
      }

      return {
        ...work,
        updatedAt: nowIso,
        lastActivityAt: nowIso,
        lastActivityType: 'act_created',
        lastActivityDetail: {
          actId: newAct.id,
          actNumber: nextActNum,
          actTitle: newAct.title,
          actStatus: 'published',
          updatedAt: nowIso,
          summaryText: `Act ${nextActNum} added`
        },
        acts: [...(work.acts || []), newAct]
      }
    }))
    showToast(`Added Act to manuscript`)
  }

  const updateActInWork = (workId: string, actId: string, title: string, description?: string) => {
    const nowIso = new Date().toISOString()
    setAllWorks(prev => {
      const next = prev.map(work => {
        if (work.id !== workId) return work
        const updatedActs = (work.acts || []).map(act => {
          if (act.id !== actId) return act
          return {
            ...act,
            title: title.trim() || act.title,
            description: description !== undefined ? description.trim() : act.description,
            updatedAt: nowIso
          }
        })

        return {
          ...work,
          updatedAt: nowIso,
          lastActivityAt: nowIso,
          lastActivityType: 'act_updated',
          lastActivityDetail: {
            actId,
            actTitle: title.trim(),
            updatedAt: nowIso,
            summaryText: `Act updated: ${title.trim()}`
          },
          acts: updatedActs
        }
      })

      if (typeof window !== 'undefined') {
        try {
          const stored = localStorage.getItem('hatchpen_admin_posted_works')
          if (stored) {
            const list: Work[] = JSON.parse(stored)
            const updated = list.map(w => {
              if (w.id !== workId) return w
              return next.find(nw => nw.id === workId) || w
            })
            localStorage.setItem('hatchpen_admin_posted_works', JSON.stringify(updated))
          }
        } catch (e) {}
      }

      return next
    })
    showToast(`Act updated successfully`)
  }

  const updateWork = (workId: string, updates: Partial<Work>) => {
    const nowIso = new Date().toISOString()
    setAllWorks(prev => {
      const next = prev.map(work => {
        if (work.id !== workId) return work

        const merged: Work = {
          ...work,
          ...updates,
          author: updates.author ? { ...work.author, ...updates.author } : work.author,
          updatedAt: nowIso,
          lastActivityAt: nowIso,
          lastActivityType: 'work_metadata_updated',
          lastActivityDetail: {
            updatedAt: nowIso,
            summaryText: `Work details updated`
          }
        }
        return merged
      })

      // Sync localStorage
      if (typeof window !== 'undefined') {
        try {
          const stored = localStorage.getItem('hatchpen_admin_posted_works')
          if (stored) {
            const list: Work[] = JSON.parse(stored)
            const updated = list.map(w => {
              if (w.id !== workId) return w
              return next.find(nw => nw.id === workId) || w
            })
            localStorage.setItem('hatchpen_admin_posted_works', JSON.stringify(updated))
          }
        } catch (e) {}
      }

      return next
    })
    showToast(`Manuscript updated successfully`)
  }

  // Real-time Recent Works sorted by latest narrative activity (acts or chapters)
  const recentWorks = React.useMemo(() => {
    return [...allWorks].sort((a, b) => {
      const timeA = getWorkLatestActivityDate(a).getTime()
      const timeB = getWorkLatestActivityDate(b).getTime()
      return timeB - timeA
    })
  }, [allWorks])

  const unreadNotificationCount = notifications.filter(n => !n.isRead).length

  const markNotificationRead = (id: string) => {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, isRead: true } : n))
    if (user?.id) {
      markNotificationReadServerFn({ data: { clerkUserId: user.id, notificationId: id } }).catch((err) => {
        console.warn('[AppContext] Failed to mark notification read in DB:', err)
      })
    }
  }

  const markAllNotificationsRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, isRead: true })))
    showToast('All notifications marked as read')
    if (user?.id) {
      markNotificationReadServerFn({ data: { clerkUserId: user.id, markAll: true } }).catch((err) => {
        console.warn('[AppContext] Failed to mark all notifications read in DB:', err)
      })
    }
  }

  const addNotification = (notif: Omit<NotificationItem, 'id' | 'isRead' | 'timestamp'>) => {
    const newNotif: NotificationItem = {
      ...notif,
      id: `notif-${Date.now()}`,
      isRead: false,
      timestamp: 'Just now'
    }
    setNotifications(prev => [newNotif, ...prev])
  }

  const addAdminPostedWork = (work: Work) => {
    setAllWorks(prev => {
      if (prev.some(w => w.id === work.id)) return prev
      const next = [work, ...prev]
      // Persist admin works to localStorage
      if (typeof window !== 'undefined') {
        try {
          const stored = localStorage.getItem('hatchpen_admin_posted_works')
          const existing: Work[] = stored ? JSON.parse(stored) : []
          if (!existing.some(w => w.id === work.id)) {
            existing.unshift(work)
          }
          localStorage.setItem('hatchpen_admin_posted_works', JSON.stringify(existing))
        } catch (e) {}
      }
      return next
    })
  }

  const addAdminPostedChapter = (workId: string, chapter: Chapter) => {
    const nowIso = new Date().toISOString()
    const actSummary = chapter.actNumber ? `Act ${chapter.actNumber}` : ''
    const chSummary = `Ch ${chapter.number}`
    const fullSummary = actSummary ? `${actSummary}, ${chSummary}` : chSummary

    setAllWorks(prev => {
      const next = prev.map(w => {
        if (w.id !== workId) return w
        const existingChapters = w.chapters || []
        // Avoid duplicate chapter IDs
        if (existingChapters.some(c => c.id === chapter.id)) return w
        const updatedChapters = [...existingChapters, chapter].sort((a, b) => a.number - b.number)
        
        // Also sync inside Acts if Act exists
        const updatedActs = w.acts?.map(act => {
          if (chapter.actNumber && act.number !== chapter.actNumber) return act
          return {
            ...act,
            updatedAt: nowIso,
            chapters: [...(act.chapters || []), chapter]
          }
        })

        return {
          ...w,
          chaptersCount: updatedChapters.length,
          publishedChaptersCount: updatedChapters.filter(c => c.status === 'published').length,
          updatedAt: nowIso,
          lastActivityAt: nowIso,
          lastActivityType: chapter.status === 'published' ? 'chapter_published' : 'chapter_drafted',
          lastActivityDetail: {
            chapterId: chapter.id,
            chapterNumber: chapter.number,
            chapterTitle: chapter.title,
            chapterStatus: chapter.status,
            actNumber: chapter.actNumber,
            actTitle: chapter.actTitle,
            updatedAt: nowIso,
            summaryText: fullSummary
          },
          acts: updatedActs || w.acts,
          chapters: updatedChapters
        }
      })

      // Also persist updated work into localStorage (admin works + updated baseline works)
      if (typeof window !== 'undefined') {
        try {
          const stored = localStorage.getItem('hatchpen_admin_posted_works')
          const adminWorks: Work[] = stored ? JSON.parse(stored) : []
          const updatedWork = next.find(w => w.id === workId)
          if (updatedWork) {
            const exists = adminWorks.some(aw => aw.id === workId)
            const nextAdminWorks = exists
              ? adminWorks.map(aw => aw.id === workId ? updatedWork : aw)
              : [updatedWork, ...adminWorks]
            localStorage.setItem('hatchpen_admin_posted_works', JSON.stringify(nextAdminWorks))
          }
        } catch (e) {}
      }

      return next
    })
  }

  return (
    <AppContext.Provider
      value={{
        readerSettings,
        updateReaderSettings,
        siteTheme,
        setSiteTheme,
        mobileNavMode,
        setMobileNavMode,
        savedWorkIds,
        toggleSaveWork,
        isWorkSaved,
        readingProgress,
        isReadingProgressLoading,
        updateReadingProgress,
        isOwnWork,
        followedAuthorIds,
        toggleFollowAuthor,
        isAuthorFollowed,
        writerWorks,
        isWriterWorksLoading,
        hasLoadedWriterWorks,
        writerWorksError,
        writerTotalReads,
        writerTotalSaves,
        writerDraftsCount,
        reloadWriterWorksFromDb,
        addWriterWork,
        allWorks,
        recentWorks,
        isWorksLoading,
        worksError,
        getWorkById,
        getAuthorById,
        updateChapterContent,
        addNewChapter,
        addActToWork,
        categories,
        genres,
        isTaxonomyLoading,
        getCategoryBySlug,
        getGenreBySlug,
        notifications,
        unreadNotificationCount,
        markNotificationRead,
        markAllNotificationsRead,
        addNotification,
        toastMessage,
        showToast,
        user,
        isSignedIn,
        isUserLoaded,
        userDisplayName,
        setUserDisplayName,
        userProfileUsername,
        setUserProfileUsername,
        customAvatarUrl,
        setCustomAvatarUrl,
        isAuthModalOpen,
        authModalCanClose,
        authModalTitle,
        authModalReason,
        openAuthModal,
        closeAuthModal,
        authReturnUrl,
        isPublicWriteModalOpen,
        openPublicWriteModal,
        closePublicWriteModal,
        isOnboardingActive,
        setIsOnboardingActive,
        mobileDrawerOpen,
        setMobileDrawerOpen,
        isHeaderScrolled,
        setIsHeaderScrolled,
        addAdminPostedWork,
        addAdminPostedChapter,
        reloadWorksFromDb,
        updateWork,
        updateActInWork,
        isExtractingManuscript,
        extractionElapsedSeconds,
        extractionError,
        extractedManuscriptResult,
        showExtractionCompletionModal,
        isImportModalOpen,
        setIsImportModalOpen,
        openImportModal,
        closeImportModal,
        startBackgroundExtraction,
        dismissCompletionAndOpenReview,
        cancelExtractedManuscript,
        clearExtractedManuscript
      }}
    >
      {children}
    </AppContext.Provider>
  )
}

export function useApp() {
  const context = useContext(AppContext)
  if (!context) {
    throw new Error('useApp must be used within an AppProvider')
  }
  return context
}
