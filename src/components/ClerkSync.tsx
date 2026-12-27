import { useEffect, useRef } from 'react'
import { useUser, useClerk } from '@clerk/react'
import { useRouter } from '@tanstack/react-router'
import { syncClerkUserServerFn, recordUserPresenceServerFn } from '../server/authors'
import { useApp } from '../context/AppContext'
import { markClientSessionActive, clearClientSession } from '../lib/authSession'
import { clearClientAuthUserCache } from '../routes/__root'
import {
  getCompanySignupContext,
  clearCompanySignupContext,
  buildCompanySubUserPayload,
} from '../lib/companyAuthContext'
import { registerCompanySubUserServerFn } from '../server/companyAccess'

/**
 * ClerkSync Component
 * Automatically synchronizes authenticated Clerk users with the Supabase `profiles` table.
 */
export function ClerkSync() {
  const clerk = useClerk()
  const { user, isLoaded: isUserLoaded, isSignedIn } = useUser()
  const router = useRouter()
  const { setUserDisplayName, setUserProfileUsername } = useApp()
  const lastSyncedIdRef = useRef<string | null>(null)
  const isSyncingRef = useRef<string | null>(null)
  const prevSignedInRef = useRef<boolean>(false)

  const isClientClerkLoaded = Boolean(clerk?.loaded)

  useEffect(() => {
    const handleLogout = () => {
      lastSyncedIdRef.current = null
      isSyncingRef.current = null
      prevSignedInRef.current = false
    }
    const handleOnboardingCompleted = () => {
      // Allow post-onboarding profile sync with ground-truth chosen pen name
      lastSyncedIdRef.current = null
      isSyncingRef.current = null
    }
    window.addEventListener('hatchpen:logged-out', handleLogout)
    window.addEventListener('hatchpen:onboarding-completed', handleOnboardingCompleted)
    return () => {
      window.removeEventListener('hatchpen:logged-out', handleLogout)
      window.removeEventListener('hatchpen:onboarding-completed', handleOnboardingCompleted)
    }
  }, [])

  useEffect(() => {
    if (isUserLoaded) {
      if (isSignedIn) {
        markClientSessionActive()
      } else if (prevSignedInRef.current === true && !isSignedIn) {
        // ONLY clear client session if user transitioned from signed-in to signed-out.
        // Never clear prematurely on initial mount when Clerk might still be handshaking.
        clearClientSession()
        lastSyncedIdRef.current = null
        isSyncingRef.current = null
      }

      if (prevSignedInRef.current !== null && prevSignedInRef.current !== isSignedIn) {
        // Do not trigger router invalidation while currently on /sso-callback
        // The callback route will handle navigating to destination cleanly.
        const isCallbackRoute =
          typeof window !== 'undefined' && window.location.pathname === '/sso-callback'
        if (!isCallbackRoute) {
          router.invalidate()
        }
      }
      prevSignedInRef.current = isSignedIn
    }
  }, [isUserLoaded, isSignedIn, isClientClerkLoaded, router])

  useEffect(() => {
    if (!isUserLoaded || !isSignedIn || !user) return

    // Avoid redundant or in-flight syncs within the same session
    if (lastSyncedIdRef.current === user.id || isSyncingRef.current === user.id) return

    const clerkMetaCompleted = Boolean((user?.publicMetadata as any)?.onboardingCompleted)
    const isCompleted =
      (typeof window !== 'undefined' && localStorage.getItem(`hatchpen_onboarding_completed_${user.id}`) === 'true') ||
      clerkMetaCompleted

    // If multi-device Clerk metadata confirms onboarding, synchronize localStorage on this device
    if (clerkMetaCompleted && typeof window !== 'undefined' && localStorage.getItem(`hatchpen_onboarding_completed_${user.id}`) !== 'true') {
      try {
        localStorage.setItem(`hatchpen_onboarding_completed_${user.id}`, 'true')
      } catch {}
    }

    const isOnboardingPending =
      typeof window !== 'undefined' &&
      !isCompleted &&
      sessionStorage.getItem('hatchpen_onboarding_active') === 'true'

    isSyncingRef.current = user.id

    async function sync() {
      try {
        const username =
          user.username ||
          user.primaryEmailAddress?.emailAddress?.split('@')[0]?.replace(/[^a-z0-9_]/gi, '')?.toLowerCase() ||
          `user_${user.id.slice(0, 8)}`

        const displayName =
          user.fullName ||
          user.firstName ||
          user.username ||
          'HatchPen Author'

        const signupSource =
          (typeof window !== 'undefined'
            ? ((sessionStorage.getItem('hatchpen_signup_source') || localStorage.getItem('hatchpen_signup_source')) as 'reader_gate' | 'standard' | null)
            : null) || 'standard'

        // Sync User into Supabase `profiles` table via server function (Service Role Key runs strictly on server)
        const synced = await syncClerkUserServerFn({
          data: {
            clerkUserId: user.id,
            username,
            displayName,
            avatarUrl: user.imageUrl || '/unisex-avatar.svg',
            email: user.primaryEmailAddress?.emailAddress || undefined,
            onboardingCompleted: isOnboardingPending ? false : signupSource === 'reader_gate' ? false : isCompleted,
            signupSource,
            preserveUnverifiedUsername: isOnboardingPending || !isCompleted,
            stage: isOnboardingPending
              ? 'Onboarding Modal Opened (Step 1 Pending)'
              : isCompleted
                ? 'Clerk Returned'
                : 'Clerk Returned (Step 1 Pending)',
          },
        })

        // If user originally started signup from a Company Article Studio URL, bind their new account as sub_user
        const companyCtx = getCompanySignupContext()
        if (companyCtx.signupIntentToken) {
          try {
            const regRes = await registerCompanySubUserServerFn({
              data: buildCompanySubUserPayload(
                user,
                companyCtx.signupIntentToken,
                companyCtx.companySlug,
                companyCtx.originPath
              ),
            })
            clearCompanySignupContext()
            if (regRes.registered) {
              clearClientAuthUserCache()
              if (typeof window !== 'undefined') {
                window.dispatchEvent(new Event('hatchpen:company-subuser-updated'))
              }
              router.invalidate()
            }
          } catch (regErr) {
            // Preserve token on transient network error so next mount retries cleanly
            console.warn('[ClerkSync] Temporary error registering company sub-user:', regErr)
          }
        }

        if (synced) {
          if ((synced as any).isNewUser && typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('hatchpen:user-registered', { detail: { userId: user.id } }))
          }
          if (!isOnboardingPending) {
            if (synced.display_name) {
              setUserDisplayName(synced.display_name)
            }
            if (synced.username) {
              setUserProfileUsername(synced.username)
            }
          }
        }

        lastSyncedIdRef.current = user.id
      } catch (err) {
        console.error('[ClerkSync] Failed to sync user profile with Supabase:', err)
      } finally {
        if (isSyncingRef.current === user.id) {
          isSyncingRef.current = null
        }
      }
    }

    sync()
  }, [user, isUserLoaded, isSignedIn])

  // Active Presence Heartbeat (Every 2.5 minutes while tab is visible)
  useEffect(() => {
    if (!isUserLoaded || !isSignedIn || !user) return

    const pingPresence = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        recordUserPresenceServerFn({ data: { clerkUserId: user.id } }).catch(() => {})
      }
    }

    pingPresence()

    const interval = setInterval(pingPresence, 150_000) // 2.5 minutes
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        pingPresence()
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [isUserLoaded, isSignedIn, user?.id])

  // Proactively remove Clerk Development Mode banner from the DOM
  useEffect(() => {
    if (typeof document === 'undefined') return

    const hideBadge = () => {
      const selectors = [
        '#clerk-dev-badge',
        '[data-clerk-dev-badge]',
        '.cl-dev-badge',
        '.cl-dev-mode-badge',
        '.cl-development-badge',
        '.cl-clerk-branding',
        '.cl-clerkBranding',
        '.cl-footer',
        '.cl-footerAction',
        'div[aria-label="Development mode"]',
        '[data-localization-key*="developmentMode"]',
        '[data-localization-key*="devMode"]',
        'div[class*="cl-badge"]',
        'div[class*="development-badge"]',
      ].join(', ')

      const candidates = document.querySelectorAll(selectors)
      candidates.forEach((el) => {
        ;(el as HTMLElement).style.setProperty('display', 'none', 'important')
        ;(el as HTMLElement).style.setProperty('visibility', 'hidden', 'important')
        ;(el as HTMLElement).style.setProperty('height', '0', 'important')
        ;(el as HTMLElement).style.setProperty('opacity', '0', 'important')
      })

      // Piercing shadow roots if any host elements exist
      document.querySelectorAll('*').forEach((node) => {
        if (node.shadowRoot) {
          try {
            const shadowCandidates = node.shadowRoot.querySelectorAll(selectors)
            shadowCandidates.forEach((el) => {
              ;(el as HTMLElement).style.setProperty('display', 'none', 'important')
              ;(el as HTMLElement).style.setProperty('visibility', 'hidden', 'important')
              ;(el as HTMLElement).style.setProperty('height', '0', 'important')
              ;(el as HTMLElement).style.setProperty('opacity', '0', 'important')
            })
          } catch (e) {}
        }
      })

      // Any standalone text element saying "Development mode"
      document.querySelectorAll('span, p, div').forEach((el) => {
        if (el.children.length === 0 && el.textContent?.trim() === 'Development mode') {
          ;(el as HTMLElement).style.setProperty('display', 'none', 'important')
          ;(el as HTMLElement).style.setProperty('visibility', 'hidden', 'important')
          ;(el as HTMLElement).style.setProperty('height', '0', 'important')
          ;(el as HTMLElement).style.setProperty('opacity', '0', 'important')
        }
      })
    }

    hideBadge()
    const interval = setInterval(hideBadge, 300)
    const timeout = setTimeout(() => clearInterval(interval), 5000)

    const observer = new MutationObserver(hideBadge)
    observer.observe(document.body, { childList: true, subtree: true })

    return () => {
      clearInterval(interval)
      clearTimeout(timeout)
      observer.disconnect()
    }
  }, [])

  return null
}
