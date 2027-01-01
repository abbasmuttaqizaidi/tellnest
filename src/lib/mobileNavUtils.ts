import { useEffect, useState } from 'react'

/**
 * Returns true on distraction-free reader/editor routes or auth/admin routes
 * where persistent mobile navigation should be suppressed.
 */
export function isHiddenMobileNavRoute(pathname: string): boolean {
  return (
    pathname.startsWith('/onboarding') ||
    pathname.startsWith('/sso-callback') ||
    pathname.startsWith('/login') ||
    pathname.startsWith('/secret-adminpanel') ||
    pathname.startsWith('/read/') ||
    pathname.startsWith('/write/editor') ||
    pathname.startsWith('/admin-work-editor')
  )
}

function isEditableElement(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false
  const tag = el.tagName
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    el.isContentEditable
  )
}

/**
 * Detects when an input/textarea is focused or the mobile virtual keyboard
 * shrinks the visual viewport so mobile chrome can hide without overlapping typing.
 */
export function useHideOnMobileKeyboard(onHide?: () => void): boolean {
  const [isHidden, setIsHidden] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return

    const syncInputFocus = () => {
      const activeIsInput = isEditableElement(document.activeElement)
      const vv = window.visualViewport
      const keyboardReduced = Boolean(vv && vv.height < window.innerHeight * 0.78)
      const nextHidden = activeIsInput || keyboardReduced
      setIsHidden(nextHidden)
      if (nextHidden) onHide?.()
    }

    let blurTimer: ReturnType<typeof setTimeout> | null = null
    const handleFocusOut = () => {
      if (blurTimer) clearTimeout(blurTimer)
      blurTimer = setTimeout(syncInputFocus, 50)
    }

    document.addEventListener('focusin', syncInputFocus)
    document.addEventListener('focusout', handleFocusOut)
    window.visualViewport?.addEventListener('resize', syncInputFocus)
    return () => {
      if (blurTimer) clearTimeout(blurTimer)
      document.removeEventListener('focusin', syncInputFocus)
      document.removeEventListener('focusout', handleFocusOut)
      window.visualViewport?.removeEventListener('resize', syncInputFocus)
    }
  }, [onHide])

  return isHidden
}
