/**
 * Client Session Verification & Synchronization Helpers
 *
 * Provides unified, fail-safe detection of active Clerk sessions during client-side
 * hydration before the remote `@clerk/clerk-js` bundle has fully initialized.
 */

export function hasClerkSessionCookie(): boolean {
  if (typeof document === 'undefined') return false
  const match = document.cookie.match(/(?:^|;\s*)__session=([^;]+)/)
  return Boolean(match && match[1] && match[1].trim() !== '')
}

export function hasClerkUatCookie(): boolean {
  if (typeof document === 'undefined') return false
  const match = document.cookie.match(/(?:^|;\s*)__client_uat=([0-9]+)/)
  if (!match) return false
  const uat = Number(match[1])
  return !Number.isNaN(uat) && uat > 0
}

export function hasActiveClientSession(): boolean {
  if (typeof window === 'undefined') return false

  // 1. Explicit user logout always trumps any stale session indicators
  if (sessionStorage.getItem('hatchpen_just_logged_out') === 'true') {
    return false
  }

  // 2. OAuth in-flight return signals (returning from Google/Clerk OAuth redirect)
  if (
    sessionStorage.getItem('hatchpen_just_signed_up_google') === 'true' ||
    sessionStorage.getItem('hatchpen_oauth_in_flight') === 'true' ||
    window.location.search.includes('__clerk') ||
    window.location.hash.includes('__clerk')
  ) {
    return true
  }

  // 3. Clerk synchronous cookies:
  // An authentic active session requires a valid, non-empty `__session` token.
  // Note: __client_uat is a 1-year timestamp that persists even after session expiry/logout,
  // so it does NOT alone signify an active authenticated session.
  const hasSessionToken = hasClerkSessionCookie()

  // 4. Clean up stale HatchPen markers if session is gone
  const hasHatchpenMarker =
    localStorage.getItem('hatchpen_has_session') === 'true' ||
    document.cookie.includes('hatchpen_has_session=true')

  if (!hasSessionToken) {
    if (hasHatchpenMarker) {
      try {
        localStorage.removeItem('hatchpen_has_session')
        document.cookie = 'hatchpen_has_session=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax'
      } catch {}
    }
    return false
  }

  return true
}

export function markClientSessionActive(): void {
  if (typeof window === 'undefined') return
  // If user explicitly logged out, do not reactivate session until they explicitly sign in/up again
  if (sessionStorage.getItem('hatchpen_just_logged_out') === 'true') {
    return
  }
  try {
    localStorage.setItem('hatchpen_has_session', 'true')
    document.cookie = 'hatchpen_has_session=true; path=/; max-age=31536000; SameSite=Lax'
    window.dispatchEvent(new CustomEvent('hatchpen:logged-in'))
  } catch {}
}

export function clearClientSession(): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem('hatchpen_has_session')
    localStorage.removeItem('hatchpen_cached_bookmarks')
    localStorage.removeItem('hatchpen_username')
    localStorage.removeItem('hatchpen_display_name')
    localStorage.removeItem('hatchpen_custom_avatar')
    localStorage.removeItem('tellnest_custom_avatar')

    // Clean user onboarding flags from previous accounts in this browser
    const keysToRemove: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith('hatchpen_onboarding_completed_')) {
        keysToRemove.push(k)
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k)
    }

    sessionStorage.removeItem('hatchpen_just_signed_up_google')
    sessionStorage.removeItem('hatchpen_oauth_in_flight')
    sessionStorage.removeItem('hatchpen_auth_return_url')
    sessionStorage.removeItem('hatchpen_signup_source')
    localStorage.removeItem('hatchpen_signup_source')
    sessionStorage.removeItem('hatchpen_company_signup_slug')
    localStorage.removeItem('hatchpen_company_signup_slug')
    sessionStorage.removeItem('hatchpen_company_signup_origin')
    localStorage.removeItem('hatchpen_company_signup_origin')
    sessionStorage.removeItem('hatchpen_company_signup_intent')
    localStorage.removeItem('hatchpen_company_signup_intent')
    document.cookie = 'hatchpen_studio_intent=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax'
    document.cookie = 'hatchpen_has_session=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax'
    document.cookie = '__client_uat=0; path=/; SameSite=Lax'
  } catch {}
}

export function notifyClientLoggedOut(): void {
  if (typeof window === 'undefined') return
  try {
    sessionStorage.setItem('hatchpen_just_logged_out', 'true')
    clearClientSession()
    window.dispatchEvent(new CustomEvent('hatchpen:logged-out'))
  } catch {}
}

/**
 * Validates and sanitizes internal return URLs to prevent open redirects and redirect loops
 */
export function sanitizeInternalReturnUrl(url?: string | null): string | null {
  if (!url || typeof url !== 'string') return null
  const trimmed = url.trim()
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) return null
  if (
    trimmed === '/' ||
    trimmed === '/login' ||
    trimmed === '/onboarding' ||
    trimmed.startsWith('/login') ||
    trimmed.startsWith('/onboarding') ||
    trimmed.startsWith('/sso-callback')
  ) {
    return null
  }
  return trimmed
}
