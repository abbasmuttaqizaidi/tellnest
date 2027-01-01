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

  return (
    <div className="md:hidden">
      {/* Spacer so fixed bar never covers footer content */}
      <div className="h-14" aria-hidden="true" />

      <nav
        aria-label="Mobile bottom navigation"
        data-testid="mobile-bottom-nav"
        className="fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md shadow-[0_-4px_16px_rgba(0,0,0,0.06)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-6 h-14 max-w-lg mx-auto items-center px-1">
          <Link
            to="/"
            search={{} as any}
            className={`flex flex-col items-center justify-center gap-0.5 text-[9.5px] no-underline transition-colors ${
              currentPath === '/'
                ? 'text-[var(--ink-primary)] font-semibold'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Home className="h-4 w-4" />
            <span>Home</span>
          </Link>

          <Link
            to="/discover"
            className={`flex flex-col items-center justify-center gap-0.5 text-[9.5px] no-underline transition-colors ${
              currentPath.startsWith('/discover')
                ? 'text-[var(--ink-primary)] font-semibold'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Compass className="h-4 w-4" />
            <span>Discover</span>
          </Link>

          {/* Emphasized Compact Contest Button */}
          <Link
            to="/writing-contests"
            className="flex items-center justify-center no-underline px-0.5"
          >
            <span
              className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1 rounded-xl border text-[9.5px] font-semibold transition-all shadow-2xs ${
                isContestActive
                  ? 'bg-amber-500 text-white border-amber-500'
                  : 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/45 hover:bg-amber-500/20'
              }`}
            >
              <Trophy className="h-3.5 w-3.5 shrink-0" />
              <span>Contest</span>
            </span>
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
            className={`flex flex-col items-center justify-center gap-0.5 text-[9.5px] cursor-pointer transition-colors ${
              currentPath.startsWith('/search')
                ? 'text-[var(--ink-primary)] font-semibold'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Search className="h-4 w-4" />
            <span>Search</span>
          </button>

          <Link
            to="/library"
            className={`flex flex-col items-center justify-center gap-0.5 text-[9.5px] no-underline transition-colors ${
              currentPath.startsWith('/library')
                ? 'text-[var(--ink-primary)] font-semibold'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Bookmark className="h-4 w-4" />
            <span>Library</span>
          </Link>

          {isSignedIn ? (
            <Link
              to="/write"
              className={`relative flex flex-col items-center justify-center gap-0.5 text-[9.5px] no-underline transition-colors ${
                currentPath.startsWith('/write')
                  ? 'text-[var(--ink-primary)] font-semibold'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <span className="relative">
                <PenTool className="h-4 w-4" />
                {incompleteHealthCount > 0 && (
                  <span className="absolute -top-1 -right-1.5 h-2 w-2 rounded-full bg-amber-400 ring-1 ring-[var(--bg-surface)]" />
                )}
              </span>
              <span>Studio</span>
            </Link>
          ) : (
            <button
              type="button"
              onClick={openPublicWriteModal}
              className="flex flex-col items-center justify-center gap-0.5 text-[9.5px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer transition-colors"
            >
              <PenTool className="h-4 w-4" />
              <span>Write</span>
            </button>
          )}
        </div>
      </nav>
    </div>
  )
}

export default MobileBottomNav
