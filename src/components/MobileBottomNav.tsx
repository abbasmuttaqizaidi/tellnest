import { useMemo } from 'react'
import { Link, useRouterState, useNavigate } from '@tanstack/react-router'
import { useUser } from '@clerk/react'
import { Home, Compass, Search, Trophy, Bookmark, PenTool } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { getIncompleteHealthWorks } from '../lib/storyHealth'
import { isHiddenMobileNavRoute, useHideOnMobileKeyboard } from '../lib/mobileNavUtils'

/**
 * Simple Mobile Bottom Navigation Bar
 * - Shown on mobile viewports (`md:hidden`) only when `mobileNavMode === 'bottom'`
 * - Includes an emphasized compact Contest pill in the bar
 * - Hidden on distraction-free reader/editor/auth routes or while typing
 */
export function MobileBottomNav() {
  const routerState = useRouterState()
  const currentPath = routerState.location.pathname
  const navigate = useNavigate()
  const { isSignedIn } = useUser()
  const {
    mobileNavMode,
    openAuthModal,
    openPublicWriteModal,
    writerWorks,
  } = useApp()

  const isKeyboardHidden = useHideOnMobileKeyboard()
  const isHiddenRoute = isHiddenMobileNavRoute(currentPath)

  const incompleteHealthCount = useMemo(() => {
    if (!isSignedIn || !Array.isArray(writerWorks) || writerWorks.length === 0) return 0
    return getIncompleteHealthWorks(writerWorks).length
  }, [isSignedIn, writerWorks])

  if (mobileNavMode !== 'bottom' || isHiddenRoute || isKeyboardHidden) {
    return null
  }

  const isContestActive = currentPath.startsWith('/writing-contests')
  const isHomeActive = currentPath === '/'
  const isDiscoverActive = currentPath.startsWith('/discover')
  const isSearchActive = currentPath.startsWith('/search')
  const isLibraryActive = currentPath.startsWith('/library')
  const isStudioActive = currentPath.startsWith('/write')

  const getTabClass = (isActive: boolean, isHighlighted = false) =>
    `flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-xl text-[9.5px] leading-tight transition-all ${
      isActive
        ? 'bg-[var(--ink-primary)] text-[var(--accent-contrast)] font-semibold shadow-xs'
        : isHighlighted
          ? 'text-[var(--ink-secondary)] font-medium hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
          : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
    }`

  return (
    <div className="md:hidden">
      {/* Spacer so fixed bar never covers footer content */}
      <div className="h-14" aria-hidden="true" />

      <nav
        aria-label="Mobile bottom navigation"
        data-testid="mobile-bottom-nav"
        className="fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md shadow-[0_-4px_16px_rgba(0,0,0,0.06)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-6 gap-0.5 h-14 max-w-lg mx-auto items-center px-1.5">
          <Link
            to="/"
            search={{} as any}
            className={`${getTabClass(isHomeActive)} no-underline`}
          >
            <Home className="h-4 w-4 shrink-0" />
            <span>Home</span>
          </Link>

          <Link
            to="/discover"
            className={`${getTabClass(isDiscoverActive)} no-underline`}
          >
            <Compass className="h-4 w-4 shrink-0" />
            <span>Discover</span>
          </Link>

          {/* Compact Emphasized Contest Tab (active gets solid dark pill, inactive has warm icon accent only) */}
          <Link
            to="/writing-contests"
            className={`${getTabClass(isContestActive, true)} no-underline`}
          >
            <span className="relative">
              <Trophy
                className={`h-4 w-4 shrink-0 ${
                  isContestActive
                    ? 'text-[var(--accent-contrast)]'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              />
              {!isContestActive && (
                <span
                  aria-hidden="true"
                  className="absolute -top-0.5 -right-1 h-1.5 w-1.5 rounded-full bg-amber-500 ring-1 ring-[var(--bg-surface)]"
                />
              )}
            </span>
            <span>Contest</span>
          </Link>

          <button
            type="button"
            onClick={() => {
              if (!isSignedIn) {
                openAuthModal(undefined, {
                  canClose: true,
                  title: 'Sign In to Search',
                  reason: 'Create a free account or sign in to search across all Hatchpen manuscripts and authors.',
                })
                return
              }
              navigate({ to: '/search' as any })
            }}
            className={`${getTabClass(isSearchActive)} cursor-pointer`}
          >
            <Search className="h-4 w-4 shrink-0" />
            <span>Search</span>
          </button>

          <Link
            to="/library"
            className={`${getTabClass(isLibraryActive)} no-underline`}
          >
            <Bookmark className="h-4 w-4 shrink-0" />
            <span>Library</span>
          </Link>

          {isSignedIn ? (
            <Link
              to="/write"
              className={`${getTabClass(isStudioActive)} no-underline`}
            >
              <span className="relative">
                <PenTool className="h-4 w-4 shrink-0" />
                {incompleteHealthCount > 0 && (
                  <span
                    className={`absolute -top-1 -right-1.5 h-2 w-2 rounded-full bg-amber-400 ring-1 ${
                      isStudioActive ? 'ring-[var(--ink-primary)]' : 'ring-[var(--bg-surface)]'
                    }`}
                  />
                )}
              </span>
              <span>Studio</span>
            </Link>
          ) : (
            <button
              type="button"
              onClick={openPublicWriteModal}
              className={`${getTabClass(false)} cursor-pointer`}
            >
              <PenTool className="h-4 w-4 shrink-0" />
              <span>Write</span>
            </button>
          )}
        </div>
      </nav>
    </div>
  )
}

export default MobileBottomNav
