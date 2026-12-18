/**
 * Client Session Verification & Synchronization Helpers
 *
 * Provides unified, fail-safe detection of active Clerk sessions during client-side
 * hydration before the remote `@clerk/clerk-js` bundle has fully initialized.
 */

export const OAUTH_IN_FLIGHT_TTL_MS = 10 * 60 * 1000 // 10 minutes

export function hasPendingClerkOAuthState(clerk: any): boolean {
  if (!clerk) return false
  const signIn = clerk?.client?.signIn
  const signUp = clerk?.client?.signUp
  const firstFactorStatus = signIn?.firstFactorVerification?.status
  const signUpExternalStatus = signUp?.verifications?.externalAccount?.status

  return Boolean(
    firstFactorStatus === 'transferable' ||
      firstFactorStatus === 'verified' ||
      signIn?.status === 'needs_second_factor' ||
      signIn?.status === 'complete' ||
      signUp?.status === 'missing_requirements' ||
      signUp?.status === 'complete' ||
      signUp?.protectCheck ||
      signUpExternalStatus === 'transferable' ||
      signUpExternalStatus === 'verified'
  )
}

export function isRecoverableClerkCallbackError(err: any, clerk?: any): boolean {
  const errCode = err?.errors?.[0]?.code || err?.code || err?.captchaError || ''
  const rawMsg = (
    err?.errors?.[0]?.longMessage ||
    err?.errors?.[0]?.message ||
    err?.message ||
    err?.captchaError ||
    ''
  ).toLowerCase()

  // Terminal account/session errors must not be blindly retried
  const terminalCodes = new Set([
    'user_locked',
    'user_banned',
    'user_deactivated',
    'external_account_not_found',
    'identifier_already_signed_in',
    'session_exists',
  ])
  if (terminalCodes.has(errCode)) return false

  if (
    err?.captchaError ||
    errCode === 'requires_captcha' ||
    errCode === 'captcha_invalid' ||
    errCode === 'captcha_unavailable' ||
    errCode === 'captcha_script_failed_to_load' ||
    errCode === 'modal_component_not_ready' ||
    errCode === 'network_error' ||
    rawMsg.includes('captcha') ||
    rawMsg.includes('network') ||
    rawMsg.includes('timeout') ||
    rawMsg.includes('fetch')
  ) {
    return true
  }

  return Boolean(clerk?.client?.signIn?.firstFactorVerification?.status === 'transferable')
}

export function extractClerkErrorMessage(err: any): string | null {
  const apiMsg = err?.errors?.[0]?.longMessage || err?.errors?.[0]?.message || err?.message
  if (typeof apiMsg === 'string' && apiMsg.trim()) return apiMsg.trim()

  const captchaErr = err?.captchaError
  if (typeof captchaErr === 'string' && captchaErr.trim()) {
    if (captchaErr === 'captcha_script_failed_to_load') {
      return 'Security verification could not load on this connection. Please retry.'
    }
    if (captchaErr === 'modal_component_not_ready' || captchaErr === 'captcha_unavailable') {
      return 'Security verification is still initializing. Please tap Retry.'
    }
    return 'Security verification did not complete. Please tap Retry.'
  }

  return null
}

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

export function markOAuthInFlight(now = Date.now()): void {
  if (typeof window === 'undefined') return
  try {
    sessionStorage.removeItem('hatchpen_just_logged_out')
    sessionStorage.setItem('hatchpen_just_signed_up_google', 'true')
    sessionStorage.setItem('hatchpen_oauth_in_flight', 'true')
    sessionStorage.setItem('hatchpen_oauth_in_flight_at', String(now))
  } catch {}
  try {
    localStorage.setItem('hatchpen_just_signed_up_google', 'true')
    localStorage.setItem('hatchpen_oauth_in_flight', 'true')
    localStorage.setItem('hatchpen_oauth_in_flight_at', String(now))
  } catch {}
}

export function clearOAuthInFlight(): void {
  if (typeof window === 'undefined') return
  try {
    sessionStorage.removeItem('hatchpen_just_signed_up_google')
    sessionStorage.removeItem('hatchpen_oauth_in_flight')
    sessionStorage.removeItem('hatchpen_oauth_in_flight_at')
  } catch {}
  try {
    localStorage.removeItem('hatchpen_just_signed_up_google')
    localStorage.removeItem('hatchpen_oauth_in_flight')
    localStorage.removeItem('hatchpen_oauth_in_flight_at')
  } catch {}
}

export function isOAuthInFlightActive(now = Date.now()): boolean {
  if (typeof window === 'undefined') return false
  try {
    if (sessionStorage.getItem('hatchpen_just_logged_out') === 'true') {
      return false
    }

    if (
      window.location.search.includes('__clerk') ||
      window.location.hash.includes('__clerk')
    ) {
      return true
    }

    const rawAt =
      sessionStorage.getItem('hatchpen_oauth_in_flight_at') ||
      localStorage.getItem('hatchpen_oauth_in_flight_at')
    const startedAt = rawAt ? Number(rawAt) : 0

    const hasSessionFlag =
      sessionStorage.getItem('hatchpen_just_signed_up_google') === 'true' ||
      sessionStorage.getItem('hatchpen_oauth_in_flight') === 'true'

    if (hasSessionFlag) {
      // If timestamp exists and expired, clear stale flag
      if (startedAt > 0 && now - startedAt > OAUTH_IN_FLIGHT_TTL_MS) {
        clearOAuthInFlight()
        return false
      }
      return true
    }

    const hasLocalFlag =
      localStorage.getItem('hatchpen_just_signed_up_google') === 'true' ||
      localStorage.getItem('hatchpen_oauth_in_flight') === 'true'

    if (hasLocalFlag) {
      if (startedAt > 0 && now - startedAt <= OAUTH_IN_FLIGHT_TTL_MS) {
        return true
      }
      clearOAuthInFlight()
    }
  } catch {}
  return false
}

export function hasActiveClientSession(): boolean {
  if (typeof window === 'undefined') return false

  // 1. Explicit user logout always trumps any stale session indicators
  if (sessionStorage.getItem('hatchpen_just_logged_out') === 'true') {
    return false
  }

  // 2. OAuth in-flight return signals (returning from Google/Clerk OAuth redirect)
  if (isOAuthInFlightActive()) {
    return true
  }

  // 3. Clerk synchronous cookies:
  // If Clerk explicitly wrote __client_uat=0 (signed out), do not treat stale cookies as active.
  const uatMatch = document.cookie.match(/(?:^|;\s*)__client_uat=([0-9]+)/)
  const hasExplicitSignedOutUat = Boolean(uatMatch && Number(uatMatch[1]) === 0)

  // An authentic active session requires a valid, non-empty `__session` token (or non-zero UAT with session).
  const hasSessionToken = !hasExplicitSignedOutUat && hasClerkSessionCookie()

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

export function hasLikelyClientSessionOnHome(isServerAuthenticated = false): boolean {
  if (typeof window === 'undefined') return isServerAuthenticated
  if (sessionStorage.getItem('hatchpen_just_logged_out') === 'true') return false
  if (!hasActiveClientSession()) return false

  const hasPersistedSessionMarker =
    localStorage.getItem('hatchpen_has_session') === 'true' ||
    document.cookie.includes('hatchpen_has_session=true')

  return (
    isServerAuthenticated ||
    hasClerkSessionCookie() ||
    hasClerkUatCookie() ||
    hasPersistedSessionMarker
  )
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

    clearOAuthInFlight()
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

/**
 * Resolves a new member's display name from Google/Clerk profile metadata,
 * falling back cleanly to their chosen official pen name when absent.
 */
export function resolveOnboardingDisplayName(
  user: { fullName?: string | null; firstName?: string | null; lastName?: string | null } | null | undefined,
  penName: string
): string {
  const fromProvider =
    user?.fullName?.trim() ||
    [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() ||
    ''
  return fromProvider || penName.trim()
}
