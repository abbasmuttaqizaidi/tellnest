'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter, useRouterState } from '@tanstack/react-router'
import { GoogleOneTap, useClerk, useUser } from '@clerk/react'
import { useApp } from '../context/AppContext'
import {
  hasActiveClientSession,
  isOAuthInFlightActive,
  markClientSessionActive,
} from '../lib/authSession'
import { clearCompanySignupContext } from '../lib/companyAuthContext'
import {
  getFunnelAttribution,
  saveFunnelAttribution,
  setPendingAuthMethod,
} from '../lib/analytics/funnelAttribution'
import {
  isExcludedOneTapRoute,
  resolveOneTapRouteContext,
} from '../lib/googleOneTap'

const READ_ROUTE_SETTLE_MS = 250

export function GoogleOneTapPrompt() {
  const clerk = useClerk()
  const router = useRouter()
  const { isLoaded: isUserLoaded, isSignedIn } = useUser()
  const { isAuthModalOpen, isPublicWriteModalOpen } = useApp()
  const { pathname, searchStr } = useRouterState({
    select: (s) => ({
      pathname: s.location.pathname || '/',
      searchStr: s.location.searchStr || '',
    }),
  })

  const wasSignedOutRef = useRef(false)
  const isReadRoute = pathname.startsWith('/read/')
  const [isReadRouteReady, setIsReadRouteReady] = useState(!isReadRoute)

  // Give /read/* routes a short settle window so auto-opening AuthModal suppresses One Tap cleanly
  useEffect(() => {
    if (!isReadRoute || isAuthModalOpen || isPublicWriteModalOpen) {
      setIsReadRouteReady(!isReadRoute)
      return
    }
    const timer = setTimeout(() => setIsReadRouteReady(true), READ_ROUTE_SETTLE_MS)
    return () => clearTimeout(timer)
  }, [isReadRoute, pathname, isAuthModalOpen, isPublicWriteModalOpen])

  const isClientClerkLoaded = Boolean(clerk?.loaded) && isUserLoaded

  // Handle One Tap sign-in without racing Clerk's own navigation to /sso-callback
  useEffect(() => {
    if (!isClientClerkLoaded) return
    if (!isSignedIn) {
      wasSignedOutRef.current = true
      return
    }
    if (wasSignedOutRef.current) {
      wasSignedOutRef.current = false
      try {
        sessionStorage.removeItem('hatchpen_just_logged_out')
        window.dispatchEvent(new CustomEvent('hatchpen:logged-in'))
      } catch {}
      markClientSessionActive()

      // Defer router.invalidate() briefly so Clerk's push to /sso-callback completes uninterrupted.
      // /sso-callback, /onboarding, and /login each run their own authoritative destination redirect.
      const settleTimer = setTimeout(() => {
        if (typeof window === 'undefined') return
        const current = window.location.pathname
        if (
          current === '/sso-callback' ||
          current.startsWith('/onboarding') ||
          current === '/login' ||
          current.startsWith('/login/')
        ) {
          return
        }
        router.invalidate()
      }, 250)

      return () => clearTimeout(settleTimer)
    }
  }, [isClientClerkLoaded, isSignedIn, router])

  const hasSessionOrInFlight = hasActiveClientSession() || isOAuthInFlightActive()
  const isExcludedRoute = isExcludedOneTapRoute(pathname)

  const isEligible =
    typeof window !== 'undefined' &&
    isClientClerkLoaded &&
    !isSignedIn &&
    !hasSessionOrInFlight &&
    !isExcludedRoute &&
    !isAuthModalOpen &&
    !isPublicWriteModalOpen &&
    isReadRouteReady

  useEffect(() => {
    if (!isEligible || typeof window === 'undefined') return

    const ctx = resolveOneTapRouteContext(pathname, searchStr)

    try {
      if (!ctx.preserveCompanyContext) {
        clearCompanySignupContext()
      }

      sessionStorage.setItem('hatchpen_signup_source', ctx.signupSource)
      localStorage.setItem('hatchpen_signup_source', ctx.signupSource)

      if (ctx.returnUrl) {
        sessionStorage.setItem('hatchpen_auth_return_url', ctx.returnUrl)
      } else {
        sessionStorage.removeItem('hatchpen_auth_return_url')
      }

      setPendingAuthMethod('google')
      if (!getFunnelAttribution()) {
        saveFunnelAttribution({
          targetPath: ctx.returnUrl || '/',
          signupSource: ctx.funnelSource,
          signupMethod: 'google',
        })
      }
    } catch {}
  }, [isEligible, pathname, searchStr])

  if (!isEligible) {
    return null
  }

  return (
    <GoogleOneTap
      signInForceRedirectUrl="/sso-callback"
      signUpForceRedirectUrl="/sso-callback"
      signInFallbackRedirectUrl="/sso-callback"
      signUpFallbackRedirectUrl="/sso-callback"
      cancelOnTapOutside={false}
      itpSupport
      fedCmSupport
    />
  )
}

export default GoogleOneTapPrompt
