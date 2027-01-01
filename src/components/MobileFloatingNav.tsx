import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useRouterState, useNavigate } from '@tanstack/react-router'
import { useUser } from '@clerk/react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Home,
  Compass,
  Search,
  Flame,
  Trophy,
  Bookmark,
  PenTool,
  Plus,
  Sun,
  Moon,
  X,
  LogIn,
  LayoutGrid,
  PanelBottom,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import { getIncompleteHealthWorks } from '../lib/storyHealth'
import { isHiddenMobileNavRoute, useHideOnMobileKeyboard } from '../lib/mobileNavUtils'

const ORB_SIZE = 42
const EDGE_MARGIN = 10
const TOP_SAFE = 64
const BOTTOM_SAFE = 14
const DRAG_THRESHOLD_PX = 6

// Persist position across route transitions in RAM
let lastFloatingPos: { x: number; y: number } | null = null

function clampPosition(x: number, y: number, vw: number, vh: number) {
  const minX = EDGE_MARGIN
  const maxX = Math.max(EDGE_MARGIN, vw - ORB_SIZE - EDGE_MARGIN)
  const minY = TOP_SAFE
  const maxY = Math.max(TOP_SAFE, vh - ORB_SIZE - BOTTOM_SAFE)
  return {
    x: Math.min(Math.max(x, minX), maxX),
    y: Math.min(Math.max(y, minY), maxY),
  }
}

/**
 * Mobile AssistiveTouch-Style Floating Navigation Button
 * - Visible only on mobile viewports (`md:hidden`)
 * - Freely draggable anywhere on screen, snapping smoothly to left/right edge on release
 * - Tapping opens a quadrant-aware quick navigation panel
 */
export function MobileFloatingNav() {
  const routerState = useRouterState()
  const currentPath = routerState.location.pathname
  const navigate = useNavigate()
  const { isSignedIn } = useUser()
  const {
    siteTheme,
    setSiteTheme,
    mobileNavMode,
    setMobileNavMode,
    showToast,
    openAuthModal,
    openPublicWriteModal,
    writerWorks,
  } = useApp()

  const [mounted, setMounted] = useState(false)
  const [viewport, setViewport] = useState({ w: 390, h: 844 })
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 330, y: 520 })
  const [isDragging, setIsDragging] = useState(false)
  const [isOpen, setIsOpen] = useState(false)
  const isTypingOrKeyboardOpen = useHideOnMobileKeyboard(
    React.useCallback(() => setIsOpen(false), [])
  )

  const dragStateRef = useRef<{
    pointerId: number | null
    startX: number
    startY: number
    originX: number
    originY: number
    moved: boolean
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
    moved: false,
  })

  const isHiddenRoute = isHiddenMobileNavRoute(currentPath)

  const isPublicHome =
    (currentPath === '/' || currentPath === '') && !isSignedIn

  const incompleteHealthCount = useMemo(() => {
    if (!isSignedIn || !Array.isArray(writerWorks) || writerWorks.length === 0) return 0
    return getIncompleteHealthWorks(writerWorks).length
  }, [isSignedIn, writerWorks])

  useEffect(() => {
    setMounted(true)
    if (typeof window === 'undefined') return

    const syncBounds = () => {
      const vw = window.innerWidth
      const vh = window.innerHeight
      setViewport({ w: vw, h: vh })
      setPos((prev) => {
        const seed = lastFloatingPos || {
          x: vw - ORB_SIZE - EDGE_MARGIN,
          y: Math.round(vh * 0.62),
        }
        const next = clampPosition(
          lastFloatingPos ? prev.x : seed.x,
          lastFloatingPos ? prev.y : seed.y,
          vw,
          vh
        )
        lastFloatingPos = next
        return next
      })
    }

    syncBounds()
    window.addEventListener('resize', syncBounds)
    return () => window.removeEventListener('resize', syncBounds)
  }, [])

  // Close menu automatically when navigating to a new route
  useEffect(() => {
    setIsOpen(false)
  }, [currentPath])

  if (!mounted || mobileNavMode !== 'floating' || isHiddenRoute || isTypingOrKeyboardOpen) return null

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {}
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: pos.x,
      originY: pos.y,
      moved: false,
    }
    setIsDragging(true)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current
    if (state.pointerId !== e.pointerId) return
    const dx = e.clientX - state.startX
    const dy = e.clientY - state.startY
    if (!state.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
      state.moved = true
      if (isOpen) setIsOpen(false)
    }
    if (state.moved) {
      const clamped = clampPosition(
        state.originX + dx,
        state.originY + dy,
        viewport.w,
        viewport.h
      )
      setPos(clamped)
      lastFloatingPos = clamped
    }
  }

  const handlePointerEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current
    if (state.pointerId !== e.pointerId) return
    dragStateRef.current.pointerId = null
    setIsDragging(false)
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    } catch {}

    if (state.moved) {
      // Snap cleanly to the nearest horizontal edge (left or right), preserving vertical position
      const center = pos.x + ORB_SIZE / 2
      const snapX =
        center < viewport.w / 2
          ? EDGE_MARGIN
          : Math.max(EDGE_MARGIN, viewport.w - ORB_SIZE - EDGE_MARGIN)
      const snapped = clampPosition(snapX, pos.y, viewport.w, viewport.h)
      setPos(snapped)
      lastFloatingPos = snapped
    } else {
      setIsOpen((prev) => !prev)
    }
  }

  const isOnLeft = pos.x + ORB_SIZE / 2 < viewport.w / 2
  const isInBottomHalf = pos.y + ORB_SIZE / 2 > viewport.h / 2

  const handleProtectedNav = (target: '/search' | '/library' | '/write' | '/write/new', title: string, reason: string) => {
    setIsOpen(false)
    if (!isSignedIn && target === '/search') {
      openAuthModal(undefined, { canClose: true, title, reason })
      return
    }
    navigate({ to: target as any })
  }

  return (
    <div className="md:hidden">
      {/* Backdrop when menu is open */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={() => setIsOpen(false)}
            className="fixed inset-0 z-[9988] bg-black/30 backdrop-blur-[1px]"
          />
        )}
      </AnimatePresence>

      {/* Quadrant-Aware Floating Navigation Panel */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.92 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            style={{
              left: isOnLeft ? Math.max(EDGE_MARGIN, pos.x) : undefined,
              right: isOnLeft ? undefined : Math.max(EDGE_MARGIN, viewport.w - pos.x - ORB_SIZE),
              bottom: isInBottomHalf ? Math.max(EDGE_MARGIN, viewport.h - pos.y + 8) : undefined,
              top: isInBottomHalf ? undefined : Math.max(EDGE_MARGIN, Math.min(viewport.h - 236, pos.y + ORB_SIZE + 8)),
              transformOrigin: `${isOnLeft ? 'left' : 'right'} ${isInBottomHalf ? 'bottom' : 'top'}`,
            }}
            className="fixed z-[9990] w-[208px] max-h-[calc(100dvh-80px)] overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)]/95 backdrop-blur-xl shadow-2xl p-2 space-y-1.5 text-[11px]"
          >
            <div className="flex items-center justify-between px-1 pb-1 border-b border-[var(--border-subtle)]">
              <span className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                Navigate
              </span>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-0.5 rounded text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                aria-label="Close quick navigation"
              >
                <X className="h-3 w-3" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1">
              <Link
                to="/"
                search={{} as any}
                onClick={() => setIsOpen(false)}
                className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-xl border text-[10px] leading-tight font-medium no-underline transition-colors ${
                  currentPath === '/'
                    ? 'border-[var(--ink-primary)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] font-semibold'
                    : 'border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <Home className="h-3.5 w-3.5 shrink-0" />
                <span>Home</span>
              </Link>

              <Link
                to="/discover"
                onClick={() => setIsOpen(false)}
                className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-xl border text-[10px] leading-tight font-medium no-underline transition-colors ${
                  currentPath.startsWith('/discover')
                    ? 'border-[var(--ink-primary)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] font-semibold'
                    : 'border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <Compass className="h-3.5 w-3.5 shrink-0" />
                <span>Discover</span>
              </Link>

              <button
                type="button"
                onClick={() =>
                  handleProtectedNav(
                    '/search',
                    'Sign In to Search',
                    'Create a free account or sign in to search across all Hatchpen manuscripts and authors.'
                  )
                }
                className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-xl border text-[10px] leading-tight font-medium cursor-pointer transition-colors ${
                  currentPath.startsWith('/search')
                    ? 'border-[var(--ink-primary)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] font-semibold'
                    : 'border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <Search className="h-3.5 w-3.5 shrink-0" />
                <span>Search</span>
              </button>

              <Link
                to="/hatchpen-hits"
                onClick={() => setIsOpen(false)}
                className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-xl border text-[10px] leading-tight font-medium no-underline transition-colors ${
                  currentPath.startsWith('/hatchpen-hits')
                    ? 'border-[var(--ink-primary)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] font-semibold'
                    : 'border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <Flame className="h-3.5 w-3.5 shrink-0" />
                <span>Hits</span>
              </Link>

              <Link
                to="/writing-contests"
                onClick={() => setIsOpen(false)}
                className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-xl border text-[10px] leading-tight font-medium no-underline transition-colors ${
                  currentPath.startsWith('/writing-contests')
                    ? 'border-[var(--ink-primary)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] font-semibold'
                    : 'border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <Trophy className="h-3.5 w-3.5 shrink-0" />
                <span>Contests</span>
              </Link>

              <Link
                to="/library"
                onClick={() => setIsOpen(false)}
                className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-xl border text-[10px] leading-tight font-medium no-underline transition-colors ${
                  currentPath.startsWith('/library')
                    ? 'border-[var(--ink-primary)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] font-semibold'
                    : 'border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <Bookmark className="h-3.5 w-3.5 shrink-0" />
                <span>Library</span>
              </Link>
            </div>

            {/* Creator / Auth Actions Row */}
            {isSignedIn ? (
              <div className="grid grid-cols-2 gap-1 pt-1 border-t border-[var(--border-subtle)]">
                <Link
                  to="/write"
                  onClick={() => setIsOpen(false)}
                  className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl border border-[var(--border-subtle)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] text-[11px] font-medium no-underline"
                >
                  <PenTool className="h-3 w-3 shrink-0" />
                  <span>Studio</span>
                  {incompleteHealthCount > 0 && (
                    <span className="rounded-full bg-[var(--ink-primary)] text-[var(--accent-contrast)] px-1 py-0.5 text-[8.5px] font-bold leading-none">
                      {incompleteHealthCount}
                    </span>
                  )}
                </Link>

                <Link
                  to="/write/new"
                  onClick={() => setIsOpen(false)}
                  className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl bg-[var(--ink-primary)] text-[var(--accent-contrast)] text-[11px] font-semibold no-underline"
                >
                  <Plus className="h-3 w-3 shrink-0" />
                  <span>New</span>
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-1 pt-1 border-t border-[var(--border-subtle)]">
                <Link
                  to="/login"
                  onClick={() => setIsOpen(false)}
                  className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl border border-[var(--border-subtle)] text-[var(--ink-primary)] text-[11px] font-medium no-underline"
                >
                  <LogIn className="h-3 w-3 shrink-0" />
                  <span>Sign In</span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false)
                    openPublicWriteModal()
                  }}
                  className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl bg-[var(--ink-primary)] text-[var(--accent-contrast)] text-[11px] font-semibold cursor-pointer"
                >
                  <Plus className="h-3 w-3 shrink-0" />
                  <span>New</span>
                </button>
              </div>
            )}

            <div className={`grid gap-1 ${!isPublicHome ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {!isPublicHome && (
                <button
                  type="button"
                  onClick={() => setSiteTheme(siteTheme === 'dark' ? 'light' : 'dark')}
                  className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 hover:bg-[var(--bg-subtle)] text-[10px] font-mono font-medium text-[var(--ink-primary)] cursor-pointer transition-colors"
                >
                  {siteTheme === 'dark' ? <Moon className="h-3 w-3 shrink-0" /> : <Sun className="h-3 w-3 shrink-0" />}
                  <span>{siteTheme === 'dark' ? 'Dark' : 'Light'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setIsOpen(false)
                  setMobileNavMode('bottom')
                  showToast('Switched to Bottom Navigation Bar. Change anytime in Settings.')
                }}
                className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 hover:bg-[var(--bg-subtle)] text-[10px] font-mono font-medium text-[var(--ink-primary)] cursor-pointer transition-colors"
              >
                <PanelBottom className="h-3 w-3 shrink-0" />
                <span>Bottom Bar</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* AssistiveTouch-Style Draggable Floating Orb */}
      <button
        type="button"
        data-testid="mobile-floating-nav-btn"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        style={{
          left: pos.x,
          top: pos.y,
          width: ORB_SIZE,
          height: ORB_SIZE,
          transition: isDragging ? 'none' : 'left 220ms cubic-bezier(0.22, 1, 0.36, 1), top 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease, transform 180ms ease',
        }}
        aria-label="Quick mobile navigation"
        aria-expanded={isOpen}
        className={`fixed ${isOpen ? 'z-[9991]' : 'z-30'} touch-none select-none rounded-full flex items-center justify-center bg-[#18181B]/85 dark:bg-neutral-900/90 text-white backdrop-blur-md border border-white/25 shadow-[0_8px_24px_rgba(0,0,0,0.32)] cursor-grab active:cursor-grabbing ${
          isDragging || isOpen ? 'opacity-100 scale-105' : 'opacity-80 hover:opacity-100'
        }`}
      >
        <span className="w-7 h-7 rounded-full border border-white/30 bg-white/10 flex items-center justify-center">
          {isOpen ? (
            <X className="h-3.5 w-3.5 text-white" />
          ) : (
            <LayoutGrid className="h-3.5 w-3.5 text-white" />
          )}
        </span>
      </button>
    </div>
  )
}

export default MobileFloatingNav
