import React, { Suspense, useState, useRef, useEffect } from 'react'
import { Link, useRouterState, useNavigate, useRouter } from '@tanstack/react-router'
import {
  PenTool,
  PenLine,
  Search,
  Bookmark,
  Compass,
  Bell,
  Sun,
  Moon,
  Coffee,
  Menu,
  X,
  User,
  Settings,
  BookOpen,
  LogOut,
  Plus,
  Users,
  ArrowRight,
  Home,
  Trophy,
  Flame,
  Building2,
} from 'lucide-react'
import { getIncompleteHealthWorks } from '../lib/storyHealth'
import { useUser, useClerk } from '@clerk/react'
import { useApp } from '../context/AppContext'
import { PaletteSearch } from '../design-system/PaletteSearch'
import { OmniSearch } from '../design-system/OmniSearch'
import { Drawer } from '../design-system/Drawer'
import { SPRINGS } from '../design-system/tokens'
import { motion, AnimatePresence } from 'motion/react'
import { UnisexAvatar, UnisexAvatarIcon } from './UnisexAvatar'
import { HatchpenLogo } from './HatchpenLogo'
import {
  hasActiveClientSession,
  hasLikelyClientSessionOnHome,
  clearClientSession,
  notifyClientLoggedOut,
} from '../lib/authSession'
import { clearCompanySignupContext } from '../lib/companyAuthContext'
const ContestDetailsModal = React.lazy(() =>
  import('./ContestDetailsModal').then((m) => ({ default: m.ContestDetailsModal }))
)
import {
  getMySubUserArticleStudioServerFn,
  type SubUserArticleStudioSummary,
} from '../server/companyAccess'
import { globalSearchServerFn, type SearchStoriesResultItem } from '../server/search'
import {
  SEARCH_PAGE_SIZE,
  getSearchMemoryCache,
  makeSearchCacheKey,
  setSearchMemoryCache,
} from '../lib/searchMemoryCache'

export interface HeaderProps {
  serverAuthenticated?: boolean
  serverUser?: {
    userId: string | null
    isAuthenticated: boolean
    avatarUrl?: string | null
    displayName?: string | null
    username?: string | null
    subUserStudio?: SubUserArticleStudioSummary | null
  } | null
}

export default function Header({ serverAuthenticated, serverUser }: HeaderProps = {}) {
  const router = useRouter()
  const navigate = useNavigate()
  const clerk = useClerk()
  const { signOut } = clerk
  const { user, isSignedIn: rawIsSignedIn, isLoaded } = useUser()

  // Immediate optimistic logout tracker so buttons instantly switch to public without skeleton
  const [optimisticLoggedOut, setOptimisticLoggedOut] = useState(() => {
    if (typeof window !== 'undefined') {
      return sessionStorage.getItem('hatchpen_just_logged_out') === 'true'
    }
    return false
  })

  // Listen to cross-app logout/login events so Header instantly updates auth UI in 0ms
  useEffect(() => {
    const handleLogout = () => {
      setOptimisticLoggedOut(true)
      setUserMenuOpen(false)
      setMobileDrawerOpen(false)
    }
    const handleLogin = () => {
      setOptimisticLoggedOut(false)
    }
    window.addEventListener('hatchpen:logged-out', handleLogout)
    window.addEventListener('hatchpen:logged-in', handleLogin)
    return () => {
      window.removeEventListener('hatchpen:logged-out', handleLogout)
      window.removeEventListener('hatchpen:logged-in', handleLogin)
    }
  }, [])

  const isExplicitlyLoggedOut =
    optimisticLoggedOut ||
    (typeof window !== 'undefined' && sessionStorage.getItem('hatchpen_just_logged_out') === 'true')

  const isClientClerkLoaded = Boolean(clerk?.loaded) && isLoaded

  const isHomePathname = typeof window !== 'undefined' && window.location.pathname === '/'
  const clientSessionActive = isHomePathname
    ? hasLikelyClientSessionOnHome(Boolean(serverAuthenticated || serverUser?.isAuthenticated))
    : hasActiveClientSession()

  const hasSessionIndicator =
    !isExplicitlyLoggedOut &&
    (Boolean(serverAuthenticated) || Boolean(serverUser?.isAuthenticated) || clientSessionActive)

  const isAuthResolving = !isClientClerkLoaded && hasSessionIndicator

  // Ground truth:
  // 1. If user explicitly logged out -> ALWAYS false (0ms instant switch)
  // 2. If Clerk client is loaded -> rawIsSignedIn is 100% authoritative
  // 3. Only during initial SSR hydration before Clerk loads -> fallback to serverAuthenticated / active session indicator
  const isSignedIn = !isExplicitlyLoggedOut && (
    isClientClerkLoaded ? Boolean(rawIsSignedIn) : hasSessionIndicator
  )

  const handleSignOut = async () => {
    setOptimisticLoggedOut(true)
    setUserMenuOpen(false)
    setMobileDrawerOpen(false)
    if (typeof window !== 'undefined') {
      try {
        clearCompanySignupContext()
        localStorage.removeItem('relay_auth_hint')
        localStorage.removeItem('hatchpen_cached_bookmarks')
        localStorage.removeItem('hatchpen_custom_avatar')
        localStorage.removeItem('tellnest_custom_avatar')
        sessionStorage.removeItem('hatchpen_cached_rec_signals')
        if (user?.id) {
          sessionStorage.removeItem(`hatchpen_cached_rec_signals_${user.id}`)
        }
        notifyClientLoggedOut()
      } catch {}
    }
    try {
      await signOut()
      await router.invalidate()
      navigate({ to: '/', replace: true })
    } catch {
      if (typeof window !== 'undefined') {
        window.location.href = '/'
      }
    }
  }
  const {
    unreadNotificationCount,
    siteTheme,
    setSiteTheme,
    openAuthModal,
    openPublicWriteModal,
    userDisplayName,
    userProfileUsername,
    customAvatarUrl,
    genres,
    showToast,
    savedWorkIds,
    isHeaderScrolled,
    mobileDrawerOpen,
    setMobileDrawerOpen,
    writerWorks,
    hasLoadedWriterWorks,
  } = useApp()
  const incompleteHealthCount = React.useMemo(
    () =>
      isSignedIn && hasLoadedWriterWorks
        ? getIncompleteHealthWorks(writerWorks).length
        : 0,
    [isSignedIn, hasLoadedWriterWorks, writerWorks]
  )
  const isAvatarRemoved = customAvatarUrl === 'none'
  const activeAvatar = isAvatarRemoved
    ? null
    : (customAvatarUrl || serverUser?.avatarUrl || user?.imageUrl || null)
  // Strictly prioritize user's profile display name set in Hatchpen Settings / Profile
  const profileDisplayName =
    userDisplayName ||
    serverUser?.displayName ||
    userProfileUsername ||
    serverUser?.username ||
    'Hatchpen Member'
  const profileHandle =
    userProfileUsername ||
    serverUser?.username ||
    (user?.username ? user.username : (user?.primaryEmailAddress?.emailAddress?.split('@')[0] || 'reader'))

  // Speculative preloader for modals on hover/focus to achieve instant 0ms interactions
  const preloadAuthModal = () => {
    try {
      import('./AuthModal')
    } catch {}
  }

  const preloadWriteModal = () => {
    try {
      import('./PublicWriteModal')
    } catch {}
  }
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [contestModalOpen, setContestModalOpen] = useState(false)
  const [subUserStudio, setSubUserStudio] = useState<SubUserArticleStudioSummary | null>(
    () => serverUser?.subUserStudio || null
  )
  const userMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (serverUser?.subUserStudio) {
      setSubUserStudio(serverUser.subUserStudio)
    } else if (serverUser && !serverUser.isAuthenticated) {
      setSubUserStudio(null)
    }
  }, [serverUser])

  useEffect(() => {
    const refreshSubUserStudio = () => {
      if (!isSignedIn || !user?.id) {
        setSubUserStudio(null)
        return
      }
      getMySubUserArticleStudioServerFn()
        .then((studio) => setSubUserStudio(studio || null))
        .catch(() => {})
    }

    refreshSubUserStudio()
    const handleClear = () => setSubUserStudio(null)
    window.addEventListener('hatchpen:company-subuser-updated', refreshSubUserStudio)
    window.addEventListener('hatchpen:logged-out', handleClear)
    return () => {
      window.removeEventListener('hatchpen:company-subuser-updated', refreshSubUserStudio)
      window.removeEventListener('hatchpen:logged-out', handleClear)
    }
  }, [isSignedIn, user?.id])

  // Close desktop user avatar menu when clicking outside or pressing Escape
  useEffect(() => {
    if (!userMenuOpen) return

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false)
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setUserMenuOpen(false)
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('touchstart', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('touchstart', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [userMenuOpen])
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [navSearchQuery, setNavSearchQuery] = useState('')
  const [isNavSearchOpen, setIsNavSearchOpen] = useState(false)
  const [navSearchResults, setNavSearchResults] = useState<SearchStoriesResultItem[]>([])
  const [isNavSearching, setIsNavSearching] = useState(false)
  const navSearchSeqRef = useRef(0)
  const navSearchContainerRef = useRef<HTMLDivElement>(null)

  const routerState = useRouterState()
  const currentPath = routerState.location.pathname

  // Live debounced navbar search dropdown (pure RAM cache only, zero browser storage)
  useEffect(() => {
    if (!isNavSearchOpen || !isSignedIn) {
      setNavSearchResults([])
      setIsNavSearching(false)
      return
    }

    const trimmed = navSearchQuery.trim()
    const effectiveLen = trimmed.replace(/^#+/, '').trim().length
    if (effectiveLen < 2) {
      setNavSearchResults([])
      setIsNavSearching(false)
      return
    }

    const cacheKey = makeSearchCacheKey({
      type: 'stories',
      query: trimmed,
      page: 1,
      limit: SEARCH_PAGE_SIZE,
    })
    const cached = getSearchMemoryCache(cacheKey)
    if (cached) {
      setNavSearchResults(cached.stories.slice(0, 6))
      setIsNavSearching(false)
      return
    }

    const reqId = ++navSearchSeqRef.current
    setIsNavSearching(true)
    const timer = setTimeout(async () => {
      try {
        const res = await globalSearchServerFn({
          data: { query: trimmed, type: 'stories', page: 1, limit: SEARCH_PAGE_SIZE },
        })
        if (reqId !== navSearchSeqRef.current) return
        if (res) {
          setSearchMemoryCache(cacheKey, res)
          setNavSearchResults(res.stories.slice(0, 6))
        }
      } catch (e) {
        if (reqId === navSearchSeqRef.current) {
          setNavSearchResults([])
        }
      } finally {
        if (reqId === navSearchSeqRef.current) {
          setIsNavSearching(false)
        }
      }
    }, 180)

    return () => clearTimeout(timer)
  }, [navSearchQuery, isNavSearchOpen, isSignedIn])

  // Close navbar search dropdown on outside click or Escape
  useEffect(() => {
    if (!isNavSearchOpen) return
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (navSearchContainerRef.current && !navSearchContainerRef.current.contains(e.target as Node)) {
        setIsNavSearchOpen(false)
      }
    }
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsNavSearchOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('touchstart', handleOutside)
    window.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('touchstart', handleOutside)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [isNavSearchOpen])

  // Close navbar search dropdown on route navigation
  useEffect(() => {
    setIsNavSearchOpen(false)
  }, [currentPath])

  const [mounted, setMounted] = useState(false)

  React.useEffect(() => {
    setMounted(true)
  }, [])

  // Global Cmd+K shortcut listener
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        if (isOnboardingRoute) return
        if (!isSignedIn) {
          openAuthModal(undefined, {
            canClose: true,
            title: 'Sign In to Search',
            reason: 'Create a free account or sign in to search across all Hatchpen manuscripts and authors.',
          })
          return
        }
        setPaletteOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isSignedIn, openAuthModal])

  // Don't show regular header in focused reading mode or focused chapter editor mode
  const isReaderMode = currentPath.startsWith('/read/')
  const isEditorMode = currentPath.startsWith('/write/editor')
  const isWorksRoute = currentPath.startsWith('/works')
  const isOnboardingRoute = currentPath.startsWith('/onboarding')

  const isHomePage = currentPath === '/'
  const search = (routerState.location.search || {}) as Record<string, any>
  const searchView = search?.view || (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('view') : undefined)

  const isPublicHome = React.useMemo(() => {
    if (currentPath !== '/') return false
    if (isExplicitlyLoggedOut) return true
    if (searchView === 'public') return true
    if (searchView === 'signed-in') return false
    return !isSignedIn
  }, [currentPath, isExplicitlyLoggedOut, searchView, isSignedIn])

  const [hasScrolled, setHasScrolled] = useState(false)

  React.useEffect(() => {
    const handleScroll = () => {
      const top = window.scrollY || document.documentElement.scrollTop || 0
      setHasScrolled((prev) => {
        if (!prev && top > 35) return true
        if (prev && top < 15) return false
        return prev
      })
    }
    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true, capture: true })
    return () => window.removeEventListener('scroll', handleScroll, { capture: true })
  }, [])

  // Dual navigation styling:
  // 1. Public Home: Atmospheric ivory hero background with transparent top and frosted ivory/dark glass on scroll
  // 2. Logged-in / App: Clean monochrome black & white palette. Sticky top-0 in document flow (never overlaps content).
  //    - Top state: crisp white/black background with subtle border
  //    - Scrolled state: frosted white/black glass (bg-white/95 dark:bg-black/95) with subtle elevation shadow
  const headerClasses = isPublicHome
    ? hasScrolled
      ? 'hidden md:block fixed top-0 left-0 right-0 z-40 w-full border-b border-[#D7CFC3]/50 dark:border-neutral-800 bg-[#F2EDE3]/90 dark:bg-[#121316]/90 backdrop-blur-md shadow-xs transition-all duration-300'
      : 'hidden md:block absolute top-0 left-0 right-0 z-40 w-full border-b border-transparent bg-transparent transition-all duration-300'
    : 'relative md:sticky top-0 z-30 w-full border-b border-neutral-200/60 dark:border-neutral-800/60 bg-white/95 dark:bg-black/95 backdrop-blur-md shadow-xs'

  return (
    <>
      {!isReaderMode && !isEditorMode && (
        <header className={headerClasses}>
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8 gap-2 sm:gap-4">
        
        {/* Left: Brand Identity */}
        <div className="flex items-center gap-4 lg:gap-8 flex-shrink-0">
          <Link
            to={isOnboardingRoute ? '/onboarding' : '/'}
            preload="intent"
            onClick={(e) => {
              if (isOnboardingRoute) e.preventDefault()
            }}
            className={`group flex items-center text-inherit no-underline flex-shrink-0 select-none ${isOnboardingRoute ? 'cursor-default' : ''}`}
          >
            {/* Desktop: Constant Full Wordmark */}
            <div className="hidden md:inline-flex items-center">
              <HatchpenLogo size="sm" variant="full" />
            </div>

            {/* Mobile: Ultra-smooth GPU-accelerated Logo Morph (Zero-lag, pre-decoded in DOM) */}
            <div
              className={`relative md:hidden flex items-center h-8 overflow-hidden transition-[width] duration-160 ease-[cubic-bezier(0.2,0,0,1)] transform-gpu ${
                isNavSearchOpen ? 'w-8' : 'w-[144px]'
              }`}
            >
              {/* Full Wordmark Layer */}
              <div
                className={`absolute left-0 flex items-center transition-all duration-160 ease-[cubic-bezier(0.2,0,0,1)] transform-gpu will-change-[transform,opacity] ${
                  isNavSearchOpen
                    ? 'opacity-0 -translate-x-2 scale-95 pointer-events-none'
                    : 'opacity-100 translate-x-0 scale-100 pointer-events-auto'
                }`}
              >
                <HatchpenLogo size="sm" variant="full" />
              </div>

              {/* Icon Emblem Layer */}
              <div
                className={`flex items-center justify-center h-8 w-8 transition-all duration-160 ease-[cubic-bezier(0.2,0,0,1)] transform-gpu will-change-[transform,opacity] ${
                  isNavSearchOpen
                    ? 'opacity-100 scale-100 translate-x-0 pointer-events-auto'
                    : 'opacity-0 scale-80 -translate-x-1 pointer-events-none'
                }`}
              >
                <HatchpenLogo size="sm" variant="icon" />
              </div>
            </div>
          </Link>

          {/* Primary Desktop Navigation */}
          {!isReaderMode && (
            <nav className={`hidden ${isNavSearchOpen ? 'lg:flex' : 'md:flex'} items-center gap-1 text-[13px] font-medium text-[var(--ink-muted)] ${isOnboardingRoute ? 'pointer-events-none opacity-40 select-none' : ''}`}>
              {isSignedIn && (
                <Link
                  to="/"
                  preload="intent"
                  className={`px-3 py-1.5 rounded transition-colors hover:text-[var(--ink-primary)] ${
                    isHomePage ? 'text-[var(--ink-primary)] font-semibold' : ''
                  }`}
                >
                  Home
                </Link>
              )}
              <Link
                to="/discover"
                preload="intent"
                className={`px-3 py-1.5 rounded transition-colors hover:text-[var(--ink-primary)] ${
                  currentPath.startsWith('/discover') ? 'text-[var(--ink-primary)] font-semibold' : ''
                }`}
              >
                Discover
              </Link>
              <Link
                to="/hatchpen-hits"
                preload="intent"
                title="HatchPen Hits"
                className={`px-3 py-1.5 rounded transition-colors hover:text-[var(--ink-primary)] ${
                  currentPath.startsWith('/hatchpen-hits') ? 'text-[var(--ink-primary)] font-semibold' : ''
                }`}
              >
                Hits
              </Link>
              <Link
                to="/writing-contests"
                className="sr-only"
                aria-hidden="true"
                tabIndex={-1}
              >
                Writing Contests
              </Link>
              <Link
                to="/search"
                preload="intent"
                onClick={(e) => {
                  if (!isSignedIn) {
                    e.preventDefault()
                    openAuthModal(undefined, {
                      canClose: true,
                      title: 'Sign In to Search',
                      reason: 'Create a free account or sign in to search across all Hatchpen manuscripts and authors.',
                    })
                  }
                }}
                className={`px-3 py-1.5 rounded transition-colors hover:text-[var(--ink-primary)] ${
                  currentPath.startsWith('/search') ? 'text-[var(--ink-primary)] font-semibold' : ''
                }`}
              >
                Search
              </Link>

              {isSignedIn && (
                <>
                  <Link
                    to="/library"
                    preload="intent"
                    className={`px-3 py-1.5 rounded transition-colors hover:text-[var(--ink-primary)] inline-flex items-center gap-1.5 ${
                      currentPath.startsWith('/library') ? 'text-[var(--ink-primary)] font-semibold' : ''
                    }`}
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                    <span>Library</span>
                    {savedWorkIds.length > 0 && (
                      <span className="rounded-full bg-[var(--bg-subtle)] border border-[var(--border-subtle)] px-1.5 py-0.5 text-[10px] font-mono leading-none">
                        {savedWorkIds.length}
                      </span>
                    )}
                  </Link>
                  <Link
                    to="/following"
                    preload="intent"
                    className={`px-3 py-1.5 rounded transition-colors hover:text-[var(--ink-primary)] ${
                      currentPath.startsWith('/following') ? 'text-[var(--ink-primary)] font-semibold' : ''
                    }`}
                  >
                    Following
                  </Link>
                  {subUserStudio && (
                    <Link
                      to="/company/$companySlug"
                      params={{ companySlug: subUserStudio.companySlug }}
                      preload="intent"
                      className={`px-3 py-1.5 rounded transition-colors hover:text-[var(--ink-primary)] inline-flex items-center gap-1.5 ${
                        currentPath.startsWith(`/company/${subUserStudio.companySlug}`)
                          ? 'text-[var(--ink-primary)] font-semibold'
                          : ''
                      }`}
                    >
                      <Building2 className="h-3.5 w-3.5" />
                      <span>Article Studio</span>
                    </Link>
                  )}
                </>
              )}

              {/* Active Contest Quick Details Button */}
              <button
                type="button"
                onClick={() => setContestModalOpen(true)}
                className="inline-flex items-center justify-center rounded-full bg-[#18181B] hover:bg-black dark:bg-white dark:hover:bg-neutral-100 text-white dark:text-[#18181B] px-3.5 py-1 text-xs font-medium transition-all shadow-xs cursor-pointer shrink-0 select-none ml-2 tracking-tight"
                title="Active Writing Contest Details"
              >
                <span>Contest</span>
              </button>
            </nav>
          )}
        </div>

        {/* Right Actions & Responsive Expansion Search */}
        <div className="flex items-center gap-1.5 sm:gap-3 flex-1 justify-end min-w-0">
          
          {/* Responsive Expansion OmniSearch on Nav Menu (Hidden on public homepage) */}
          {!isPublicHome && (
            <div
              ref={navSearchContainerRef}
              onClickCapture={(e) => {
                if (!isSignedIn) {
                  e.preventDefault()
                  e.stopPropagation()
                  openAuthModal(undefined, {
                    canClose: true,
                    title: 'Sign In to Search',
                    reason: 'Create a free account or sign in to search across all Hatchpen manuscripts and authors.',
                  })
                }
              }}
              className={`relative transition-[flex-grow,max-width] duration-160 ease-[cubic-bezier(0.2,0,0,1)] min-w-0 ${
                isNavSearchOpen
                  ? 'flex-1 max-w-xs sm:max-w-sm md:max-w-md w-full'
                  : 'flex-initial'
              } ${isOnboardingRoute ? 'pointer-events-none opacity-40 select-none' : ''}`}
            >
              <OmniSearch
                expandMode="responsive"
                size="sm"
                iconButtonClassName="bg-white text-black border border-neutral-200/80 shadow-xs hover:bg-neutral-100 hover:text-black"
                value={navSearchQuery}
                onChange={setNavSearchQuery}
                isLoading={isNavSearching}
                isExpanded={isNavSearchOpen}
                onExpand={() => {
                  if (!isSignedIn) {
                    openAuthModal(undefined, {
                      canClose: true,
                      title: 'Sign In to Search',
                      reason: 'Create a free account or sign in to search across all Hatchpen manuscripts and authors.',
                    })
                    return
                  }
                  setIsNavSearchOpen(true)
                }}
                onCollapse={() => setIsNavSearchOpen(false)}
                onSubmit={(q) => {
                  if (!isSignedIn) {
                    openAuthModal(undefined, {
                      canClose: true,
                      title: 'Sign In to Search',
                      reason: 'Create a free account or sign in to search across all Hatchpen manuscripts and authors.',
                    })
                    return
                  }
                  const trimmed = q.trim()
                  if (!trimmed) return
                  const lower = trimmed.toLowerCase()
                  if (lower === 'hatchpen hits' || lower === 'hatch pen hits') {
                    navigate({ to: '/hatchpen-hits' as any })
                    setNavSearchQuery('')
                    setNavSearchResults([])
                    setIsNavSearchOpen(false)
                    return
                  }
                  if (trimmed.replace(/^#+/, '').trim().length < 2) {
                    showToast('Please enter at least 2 letters to search.')
                    return
                  }
                  navigate({
                    to: '/search',
                    search: {
                      q: trimmed,
                      type: 'stories',
                    } as any,
                  })
                  setNavSearchQuery('')
                  setNavSearchResults([])
                  setIsNavSearchOpen(false)
                }}
                shortcut={false}
                showShortcut={false}
                placeholders={[
                  "Search stories & manuscripts...",
                  "Search 'A Winter in Kyoto'...",
                  "Search 'The Cold Perimeter'...",
                  "Search by title, author, genre, or tags...",
                ]}
              />

              {/* Instant Live Suggestions Dropdown */}
              {isNavSearchOpen &&
                isSignedIn &&
                navSearchQuery.trim().replace(/^#+/, '').trim().length >= 2 && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 z-50 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl overflow-hidden">
                    {isNavSearching && navSearchResults.length === 0 ? (
                      <div className="px-3.5 py-3 text-xs font-sans text-[var(--ink-muted)]">
                        Searching stories...
                      </div>
                    ) : navSearchResults.length === 0 ? (
                      <div className="px-3.5 py-3 text-xs text-[var(--ink-muted)]">
                        No matches for &ldquo;{navSearchQuery.trim()}&rdquo;
                      </div>
                    ) : (
                      <div className="divide-y divide-[var(--border-subtle)] max-h-80 overflow-y-auto">
                        {navSearchResults.map((story) => (
                          <Link
                            key={story.id}
                            to="/works/$workId"
                            params={{ workId: story.slug || story.id }}
                            preload="intent"
                            onClick={() => {
                              setNavSearchQuery('')
                              setNavSearchResults([])
                              setIsNavSearchOpen(false)
                            }}
                            className="flex items-center gap-2.5 px-3 py-2 hover:bg-[var(--bg-subtle)] transition-colors no-underline text-inherit"
                          >
                            <img
                              src={story.cover || '/default-book-cover.webp'}
                              alt={story.title}
                              className="h-9 w-7 rounded object-cover border border-[var(--border-subtle)] shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                                {story.title}
                              </p>
                              <p className="text-[11px] text-[var(--ink-muted)] truncate">
                                {story.author?.name || 'Hatchpen Author'} • {story.genre || story.category}
                              </p>
                            </div>
                          </Link>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        const trimmed = navSearchQuery.trim()
                        if (trimmed.replace(/^#+/, '').trim().length < 2) return
                        navigate({
                          to: '/search',
                          search: {
                            q: trimmed,
                            type: 'stories',
                          } as any,
                        })
                        setNavSearchQuery('')
                        setNavSearchResults([])
                        setIsNavSearchOpen(false)
                      }}
                      className="w-full flex items-center justify-between px-3.5 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 hover:bg-[var(--bg-subtle)] text-[11px] font-sans font-medium text-[var(--ink-primary)] transition-colors cursor-pointer"
                    >
                      <span className="truncate">
                        View all results for &ldquo;{navSearchQuery.trim()}&rdquo;
                      </span>
                      <ArrowRight className="h-3 w-3 shrink-0 ml-2" />
                    </button>
                  </div>
                )}
            </div>
          )}

          {/* Prominent + New Story CTA (Mobile & Desktop when signed in) */}
          {isSignedIn && (
            <Link
              to="/write/new"
              preload="intent"
              title="Create New Story"
              className={`${isNavSearchOpen ? 'hidden sm:inline-flex' : 'inline-flex'} items-center gap-1 rounded-full border border-[var(--ink-primary)] bg-[var(--ink-primary)] px-2.5 sm:px-3 py-1 sm:py-1.5 text-xs font-semibold text-[var(--accent-contrast)] hover:opacity-90 active:scale-95 transition-all flex-shrink-0 no-underline ${isOnboardingRoute ? 'pointer-events-none opacity-40 select-none' : ''}`}
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="font-sans tracking-wide">New</span>
            </Link>
          )}

          {/* Prominent Studio CTA (Only when signed in) */}
          {isSignedIn && (
            <Link
              to="/write"
              preload="intent"
              title={
                incompleteHealthCount > 0
                  ? `${incompleteHealthCount} ${incompleteHealthCount === 1 ? 'story is' : 'stories are'} below 100% Story Health — complete to appear in keyword search`
                  : 'Writer Studio'
              }
              className={`${isNavSearchOpen ? 'hidden xl:inline-flex' : 'hidden sm:inline-flex'} items-center gap-1.5 rounded border border-[var(--ink-primary)] bg-[var(--ink-primary)] px-3 py-1.5 text-xs font-medium text-[var(--accent-contrast)] hover:opacity-90 transition-opacity flex-shrink-0 ${isOnboardingRoute ? 'pointer-events-none opacity-40 select-none' : ''}`}
            >
              <PenTool className="h-3.5 w-3.5" />
              <span className="font-sans font-semibold tracking-wide">Studio</span>
              {incompleteHealthCount > 0 && (
                <span
                  className="rounded-full bg-amber-400 text-black px-1.5 py-0.5 text-[10px] font-sans font-bold leading-none"
                  aria-label={`${incompleteHealthCount} incomplete Story Health`}
                >
                  {incompleteHealthCount}
                </span>
              )}
            </Link>
          )}

          {/* Notifications Link (Only when signed in) */}
          {isSignedIn && (
            <Link
              to="/notifications"
              preload="intent"
              className={`${isNavSearchOpen ? 'hidden md:flex' : 'hidden sm:flex'} relative h-8 w-8 items-center justify-center rounded border border-transparent text-[var(--ink-muted)] hover:border-[var(--border-subtle)] hover:text-[var(--ink-primary)] transition-colors flex-shrink-0 ${isOnboardingRoute ? 'pointer-events-none opacity-40 select-none' : ''}`}
              title="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadNotificationCount > 0 && (
                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[var(--ink-primary)] ring-2 ring-[var(--bg-canvas)]" />
              )}
            </Link>
          )}


          {/* Dark Mode Quick Toggle (Hidden on public homepage and on mobile screen) */}
          {!isPublicHome && (
            <button
              onClick={() => setSiteTheme(siteTheme === 'dark' ? 'light' : 'dark')}
              className="hidden sm:flex h-8 w-8 items-center justify-center rounded-full bg-white text-black dark:bg-neutral-900 dark:text-white border border-neutral-200/80 dark:border-neutral-800 shadow-xs hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-all flex-shrink-0 cursor-pointer"
              title={mounted && siteTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label="Toggle dark mode"
            >
              {mounted && siteTheme === 'dark' ? (
                <Sun className="h-4 w-4 text-white stroke-[2.2]" />
              ) : (
                <Moon className="h-4 w-4 text-black stroke-[2.2]" />
              )}
            </button>
          )}
          {isAuthResolving ? (
            <div className="hidden md:block h-8 w-8 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] animate-pulse shrink-0" />
          ) : isSignedIn ? (
            <div className={`hidden md:block relative ${isOnboardingRoute ? 'pointer-events-none opacity-40 select-none' : ''}`} ref={userMenuRef}>
              <button
                onClick={() => setUserMenuOpen(!userMenuOpen)}
                className="flex h-8 w-8 items-center justify-center rounded-full overflow-hidden focus:outline-none hover:ring-2 hover:ring-[var(--border-strong)] transition-all cursor-pointer border border-[var(--border-subtle)]"
                title={profileDisplayName}
              >
                <UnisexAvatar
                  src={activeAvatar}
                  forceUnisex={isAvatarRemoved}
                  name={profileDisplayName}
                  size="sm"
                />
              </button>

              {userMenuOpen && (
                <div
                  className="absolute right-0 mt-2 w-56 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 shadow-xl z-50 text-xs animate-in fade-in duration-100"
                  onClick={() => setUserMenuOpen(false)}
                >
                  <div className="flex items-center gap-2.5 px-3 py-2 border-b border-[var(--border-subtle)]">
                    <UnisexAvatar
                      src={activeAvatar}
                      forceUnisex={isAvatarRemoved}
                      name={profileDisplayName}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-[var(--ink-primary)] truncate">
                        {profileDisplayName}
                      </p>
                      <p className="text-[11px] text-[var(--ink-muted)] font-mono truncate">
                        @{profileHandle}
                      </p>
                    </div>
                  </div>

                  {/* Section 1: Creator Workspace (Hidden on mobile screen, moved to Nav Menu) */}
                  <div className="hidden md:block py-1">
                    <p className="px-3 pt-1.5 pb-0.5 text-[9.5px] font-mono uppercase tracking-wider text-[var(--ink-muted)] font-semibold">
                      Creator Workspace
                    </p>
                    <Link
                      to="/write"
                      preload="intent"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                    >
                      <span className="flex items-center gap-2">
                        <PenTool className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                        <span>Studio Dashboard</span>
                      </span>
                      {incompleteHealthCount > 0 && (
                        <span
                          className="rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 px-1.5 py-0.5 text-[10px] font-sans font-bold leading-none"
                          aria-label={`${incompleteHealthCount} incomplete Story Health`}
                        >
                          {incompleteHealthCount}
                        </span>
                      )}
                    </Link>
                    <Link
                      to="/write/new"
                      preload="intent"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-2 px-3 py-1.5 text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                    >
                      <Plus className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                      <span>Create New Work</span>
                    </Link>
                  </div>

                  <div className="hidden md:block border-t border-[var(--border-subtle)]" />

                  {/* Section 2: Reader Shelf */}
                  <div className="py-1">
                    <p className="px-3 pt-1.5 pb-0.5 text-[9.5px] font-mono uppercase tracking-wider text-[var(--ink-muted)] font-semibold">
                      Your Reading
                    </p>
                    <Link
                      to="/library"
                      preload="intent"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-2 px-3 py-1.5 text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                    >
                      <Bookmark className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                      <span>My Library (Saved & History)</span>
                    </Link>
                    <Link
                      to="/following"
                      preload="intent"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-2 px-3 py-1.5 text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                    >
                      <Users className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                      <span>Author Dispatches</span>
                    </Link>
                  </div>

                  <div className="border-t border-[var(--border-subtle)]" />

                  {/* Section 3: Settings & Sign Out */}
                  <div className="py-1">
                    <Link
                      to="/settings"
                      preload="intent"
                      onClick={() => setUserMenuOpen(false)}
                      className="hidden md:flex items-center gap-2 px-3 py-1.5 text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                    >
                      <Settings className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                      <span>Settings</span>
                    </Link>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="w-full text-left flex items-center gap-2 px-3 py-1.5 text-xs text-rose-600 dark:text-rose-400 hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-1.5 sm:gap-2.5">
              <Link
                to="/login"
                onMouseEnter={preloadAuthModal}
                onFocus={preloadAuthModal}
                className="hidden sm:inline-flex items-center justify-center rounded-full bg-white text-[#18181B] border border-neutral-200/80 px-3.5 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-[13px] font-medium hover:bg-neutral-100 transition-all shadow-xs no-underline cursor-pointer"
              >
                <span>Log in</span>
              </Link>
              <button
                type="button"
                onMouseEnter={preloadAuthModal}
                onFocus={preloadAuthModal}
                onClick={() =>
                  openAuthModal(undefined, {
                    title: 'Create your HatchPen account',
                    reason: 'Join our community of bold storytellers and avid readers.',
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-full bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] px-3.5 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-[13px] font-medium hover:opacity-90 transition-all shadow-xs cursor-pointer"
              >
                <span className="sm:hidden">Join</span>
                <span className="hidden sm:inline">Join HatchPen</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Mobile Navigation Hamburger */}
          <button
            onClick={() => {
              if (isOnboardingRoute) return
              setMobileDrawerOpen(!mobileDrawerOpen)
            }}
            disabled={isOnboardingRoute}
            className={`md:hidden flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors ${isOnboardingRoute ? 'pointer-events-none opacity-40 select-none' : ''}`}
            aria-label="Toggle mobile menu"
          >
            {mobileDrawerOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </header>
    )}

    {/* Mobile Right Navigation Drawer */}
    <Drawer
      isOpen={mobileDrawerOpen}
      onClose={() => setMobileDrawerOpen(false)}
      side="right"
      title="Navigation"
      className="w-[85vw] max-w-[320px]"
    >
        <div className="flex flex-col h-full space-y-3 text-[13px] font-medium">
          {isSignedIn && (
            <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
              <UnisexAvatar
                src={activeAvatar}
                forceUnisex={isAvatarRemoved}
                name={profileDisplayName}
                size="sm"
              />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-xs text-[var(--ink-primary)] truncate">
                  {profileDisplayName}
                </p>
                <p className="text-[10px] text-[var(--ink-muted)] font-mono truncate">
                  @{profileHandle}
                </p>
              </div>
            </div>
          )}

          <div className="space-y-0.5">
            <Link
              to="/"
              preload="intent"
              onClick={() => setMobileDrawerOpen(false)}
              className="flex items-center gap-2 py-1.5 px-2.5 rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
            >
              <Home className="h-4 w-4" />
              <span>Home</span>
            </Link>

            <Link
              to="/discover"
              preload="intent"
              onClick={() => setMobileDrawerOpen(false)}
              className="flex items-center gap-2 py-1.5 px-2.5 rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
            >
              <Compass className="h-4 w-4" />
              <span>Discover</span>
            </Link>

            <Link
              to="/hatchpen-hits"
              preload="intent"
              onClick={() => setMobileDrawerOpen(false)}
              className="flex items-center gap-2 py-1.5 px-2.5 rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
            >
              <Flame className="h-4 w-4 text-rose-500" />
              <span>HatchPen Hits</span>
            </Link>

            <Link
              to="/wattpad-alternative"
              preload="intent"
              onClick={() => setMobileDrawerOpen(false)}
              className="flex items-center gap-2 py-1.5 px-2.5 rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
            >
              <BookOpen className="h-4 w-4" />
              <span>Wattpad Alternative</span>
            </Link>

            {/* Active Contest Link in Mobile Drawer */}
            <button
              type="button"
              onClick={() => {
                setMobileDrawerOpen(false)
                setContestModalOpen(true)
              }}
              className="flex items-center justify-between w-full text-left py-2 px-3 rounded-lg bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] font-medium text-xs shadow-xs cursor-pointer transition-opacity hover:opacity-90 my-1"
            >
              <span>Writing Contest — ₹2k</span>
              <span className="font-mono text-[10px] opacity-75">₹2,000 Prize</span>
            </button>

            {isSignedIn && (
              <Link
                to="/following"
                preload="intent"
                onClick={() => setMobileDrawerOpen(false)}
                className="flex items-center gap-2 py-1.5 px-2.5 rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
              >
                <Users className="h-4 w-4" />
                <span>Following</span>
              </Link>
            )}

            {isSignedIn && subUserStudio && (
              <Link
                to="/company/$companySlug"
                params={{ companySlug: subUserStudio.companySlug }}
                preload="intent"
                onClick={() => setMobileDrawerOpen(false)}
                className="flex items-center gap-2 py-1.5 px-2.5 rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors font-medium"
              >
                <Building2 className="h-4 w-4" />
                <span>Article Studio</span>
              </Link>
            )}

            <Link
              to="/library"
              preload="intent"
              onClick={() => setMobileDrawerOpen(false)}
              className="flex items-center gap-2 py-1.5 px-2.5 rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
            >
              <Bookmark className="h-4 w-4" />
              <span>Library</span>
            </Link>

            {isSignedIn && (
              <Link
                to="/notifications"
                preload="intent"
                onClick={() => setMobileDrawerOpen(false)}
                className="flex items-center gap-2 py-1.5 px-2.5 rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
              >
                <Bell className="h-4 w-4" />
                <span className="flex-1">Notifications</span>
                {unreadNotificationCount > 0 && (
                  <span className="text-[10px] font-mono font-semibold bg-rose-500 text-white px-1.5 py-0.5 rounded-full">
                    {unreadNotificationCount}
                  </span>
                )}
              </Link>
            )}

            <Link
              to="/settings"
              preload="intent"
              onClick={() => setMobileDrawerOpen(false)}
              className="flex items-center gap-2 py-1.5 px-2.5 rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors font-medium"
            >
              <Settings className="h-4 w-4" />
              <span>Settings</span>
            </Link>

            {!isSignedIn && (
              <button
                type="button"
                onMouseEnter={preloadWriteModal}
                onFocus={preloadWriteModal}
                onClick={() => {
                  setMobileDrawerOpen(false)
                  openPublicWriteModal()
                }}
                className="flex items-center gap-2 w-full text-left py-1.5 px-2.5 rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer transition-colors"
              >
                <PenTool className="h-4 w-4" />
                <span>Studio</span>
              </button>
            )}
          </div>

          {/* Section: Creator Workspace (Mobile Nav Menu) */}
          {isSignedIn && (
            <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-0.5">
              <p className="px-2.5 pb-1 text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)] font-semibold">
                Creator Workspace
              </p>
              <Link
                to="/write"
                preload="intent"
                onClick={() => setMobileDrawerOpen(false)}
                className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
              >
                <span className="flex items-center gap-2">
                  <PenTool className="h-4 w-4 text-[var(--ink-muted)]" />
                  <span>Studio Dashboard</span>
                </span>
                {incompleteHealthCount > 0 && (
                  <span
                    className="rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 px-1.5 py-0.5 text-[10px] font-sans font-bold leading-none"
                    aria-label={`${incompleteHealthCount} incomplete Story Health`}
                  >
                    {incompleteHealthCount}
                  </span>
                )}
              </Link>
              <Link
                to="/write/new"
                preload="intent"
                onClick={() => setMobileDrawerOpen(false)}
                className="flex items-center gap-2 py-1.5 px-2.5 rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
              >
                <Plus className="h-4 w-4 text-[var(--ink-muted)]" />
                <span>Create New Work</span>
              </Link>
            </div>
          )}

          {/* Mobile Theme Toggle (Hidden on public homepage) */}
          {!isPublicHome && (
            <div className="pt-2.5 border-t border-[var(--border-subtle)] flex items-center justify-between">
              <span className="text-xs text-[var(--ink-secondary)]">Theme Appearance</span>
              <button
                type="button"
                onClick={() => setSiteTheme(siteTheme === 'dark' ? 'light' : 'dark')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white text-black border border-neutral-200 text-xs font-mono shadow-xs cursor-pointer hover:bg-neutral-100 transition-colors"
              >
                {siteTheme === 'dark' ? <Sun className="h-3.5 w-3.5 text-black stroke-[2.2]" /> : <Moon className="h-3.5 w-3.5 text-black stroke-[2.2]" />}
                <span className="text-black font-semibold">{siteTheme === 'dark' ? 'Dark' : 'Light'}</span>
              </button>
            </div>
          )}

          {/* Auth Button */}
          <div className="pt-2.5 border-t border-[var(--border-subtle)] mt-auto">
            {!isSignedIn ? (
              <Link
                to="/login"
                onMouseEnter={preloadAuthModal}
                onFocus={preloadAuthModal}
                onClick={() => setMobileDrawerOpen(false)}
                className="w-full block text-left py-1.5 px-2.5 font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] rounded-lg transition-colors no-underline"
              >
                Sign In
              </Link>
            ) : (
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full text-left py-1.5 px-2.5 font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-2 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        </div>
      </Drawer>

      {/* Global Command Search Palette */}
      <PaletteSearch
        isOpen={paletteOpen}
        onClose={() => setPaletteOpen(false)}
      />

      {/* Active Contest Quick Details Modal */}
      {contestModalOpen && (
        <Suspense fallback={null}>
          <ContestDetailsModal
            isOpen={contestModalOpen}
            onClose={() => setContestModalOpen(false)}
          />
        </Suspense>
      )}
    </>
  )
}
