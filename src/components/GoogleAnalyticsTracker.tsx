'use client'

import { useCallback, useEffect, useRef } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { useApp } from '../context/AppContext'
import {
  ensureGoogleAnalyticsScript,
  getResolvedGaMeasurementId,
  sanitizeAnalyticsPath,
  sanitizeAnalyticsUrl,
  shouldTrackWithGoogleAnalytics,
  trackAnalyticsEvent,
  type SignUpParams,
} from '../lib/googleAnalytics'
import {
  clearPendingAuthMethod,
  getFunnelAttribution,
  getPendingAuthContext,
  hasTrackedSignupForUser,
  isNewlyRegisteredUser,
  markPostSignupResumePending,
  markSignupTrackedForUser,
  resolveSignupMethod,
} from '../lib/analytics/funnelAttribution'

export function GoogleAnalyticsTracker({ measurementId }: { measurementId?: string }) {
  const { pathname, searchStr } = useRouterState({
    select: (s) => ({
      pathname: s.location.pathname || '/',
      searchStr: s.location.searchStr || '',
    }),
  })
  const { user, isSignedIn, isUserLoaded } = useApp()
  const lastTrackedPathRef = useRef<string | null>(null)
  const resolvedId = (measurementId || getResolvedGaMeasurementId()).trim()

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!shouldTrackWithGoogleAnalytics(window.location.hostname, pathname, resolvedId)) {
      return
    }

    ensureGoogleAnalyticsScript(resolvedId)

    const safePagePath = sanitizeAnalyticsPath(pathname, searchStr)
    if (lastTrackedPathRef.current === safePagePath) return
    lastTrackedPathRef.current = safePagePath

    trackAnalyticsEvent(
      'page_view',
      {
        page_path: safePagePath,
        page_location: sanitizeAnalyticsUrl(window.location.href),
        page_title: typeof document !== 'undefined' ? document.title : undefined,
        send_to: resolvedId,
      },
      { measurementId: resolvedId }
    )
  }, [pathname, searchStr, resolvedId])

  const evaluateAndTrackSignUp = useCallback(
    (serverIsNewUser = false) => {
      if (typeof window === 'undefined') return
      if (!isUserLoaded || !isSignedIn || !user?.id) return
      if (hasTrackedSignupForUser(user.id)) return

      const pending = getPendingAuthContext()
      const isNew = isNewlyRegisteredUser(user, {
        serverIsNewUser,
        hasPendingAuthFlow: pending.isActive,
      })

      if (!isNew) {
        // Clear pending auth markers if user is clearly an established returning account
        const createdMs = user.createdAt ? new Date(user.createdAt).getTime() : 0
        if (createdMs > 0 && Date.now() - createdMs > 10 * 60 * 1000) {
          clearPendingAuthMethod()
        }
        return
      }

      markSignupTrackedForUser(user.id)

      const method = resolveSignupMethod(user, pending.method)
      const attribution = getFunnelAttribution()
      const fallbackSource =
        window.sessionStorage?.getItem('hatchpen_signup_source') ||
        window.localStorage?.getItem('hatchpen_signup_source') ||
        'standard'

      const params: SignUpParams = {
        method,
        signup_source: attribution?.signupSource || fallbackSource,
        is_logged_in: true,
        ...(attribution?.storyId ? { story_id: attribution.storyId } : {}),
        ...(attribution?.storyTitle ? { story_title: attribution.storyTitle } : {}),
        ...(attribution?.storySlug ? { story_slug: attribution.storySlug } : {}),
        ...(attribution?.genre ? { genre: attribution.genre } : {}),
        ...(attribution?.contentType ? { content_type: attribution.contentType } : {}),
        ...(attribution?.language ? { language: attribution.language } : {}),
        ...(attribution?.authorId ? { author_id: attribution.authorId } : {}),
        ...(attribution?.chapterId ? { chapter_id: attribution.chapterId } : {}),
        ...(typeof attribution?.chapterNumber === 'number'
          ? { chapter_number: attribution.chapterNumber }
          : {}),
        ...(attribution?.chapterTitle ? { chapter_title: attribution.chapterTitle } : {}),
        ...(typeof attribution?.isFreeChapter === 'boolean'
          ? { is_free_chapter: attribution.isFreeChapter }
          : {}),
      }

      trackAnalyticsEvent('sign_up', params, {
        dedupeKey: `sign_up:${user.id}`,
        dedupeWindowMs: 60_000,
        measurementId: resolvedId,
      })

      if (attribution && (attribution.chapterId || attribution.targetPath?.startsWith('/read/'))) {
        markPostSignupResumePending(method)
        window.dispatchEvent(new CustomEvent('hatchpen:post-signup-resume-ready'))
      }

      clearPendingAuthMethod()
    },
    [isUserLoaded, isSignedIn, user, resolvedId]
  )

  useEffect(() => {
    evaluateAndTrackSignUp(false)
  }, [evaluateAndTrackSignUp])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const handleServerRegistered = (e: Event) => {
      const detailUserId = (e as CustomEvent<{ userId?: string }>)?.detail?.userId
      if (detailUserId && user?.id && detailUserId === user.id) {
        evaluateAndTrackSignUp(true)
      }
    }
    window.addEventListener('hatchpen:user-registered', handleServerRegistered)
    return () => {
      window.removeEventListener('hatchpen:user-registered', handleServerRegistered)
    }
  }, [evaluateAndTrackSignUp, user?.id])

  return null
}

export default GoogleAnalyticsTracker
