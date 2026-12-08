'use client'

import { useEffect } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { GoogleOneTap, useClerk, useUser } from '@clerk/react'
import { useApp } from '../context/AppContext'
import {
  hasActiveClientSession,
  isOAuthInFlightActive,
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

export function GoogleOneTapPrompt() {
  const clerk = useClerk()
  const { isLoaded: isUserLoaded, isSignedIn } = useUser()
  const { isAuthModalOpen, isPublicWriteModalOpen } = useApp()
  const { pathname, searchStr } = useRouterState({
    select: (s) => ({
      pathname: s.location.pathname || '/',
      searchStr: s.location.searchStr || '',
    }),
  })

  const isClientClerkLoaded = Boolean(clerk?.loaded) && isUserLoaded
  const hasSessionOrInFlight = hasActiveClientSession() || isOAuthInFlightActive()
  const isExcludedRoute = isExcludedOneTapRoute(pathname)

  const isEligible =
    typeof window !== 'undefined' &&
    isClientClerkLoaded &&
    !isSignedIn &&
    !hasSessionOrInFlight &&
    !isExcludedRoute &&
    !isAuthModalOpen &&
    !isPublicWriteModalOpen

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
      cancelOnTapOutside
      itpSupport
      fedCmSupport
    />
  )
}

export default GoogleOneTapPrompt
