'use client'

import { useEffect, useRef } from 'react'
import { useRouterState } from '@tanstack/react-router'
import {
  ensureGoogleAnalyticsScript,
  getResolvedGaMeasurementId,
  shouldTrackWithGoogleAnalytics,
  trackGoogleAnalyticsEvent,
} from '../lib/googleAnalytics'

export function GoogleAnalyticsTracker({ measurementId }: { measurementId?: string }) {
  const { pathname, searchStr } = useRouterState({
    select: (s) => ({
      pathname: s.location.pathname || '/',
      searchStr: s.location.searchStr || '',
    }),
  })
  const lastTrackedPathRef = useRef<string | null>(null)
  const resolvedId = (measurementId || getResolvedGaMeasurementId()).trim()

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!shouldTrackWithGoogleAnalytics(window.location.hostname, pathname, resolvedId)) {
      return
    }

    ensureGoogleAnalyticsScript(resolvedId)

    const pagePath = `${pathname}${searchStr}`
    if (lastTrackedPathRef.current === pagePath) return
    lastTrackedPathRef.current = pagePath

    trackGoogleAnalyticsEvent('page_view', {
      page_path: pagePath,
      page_location: window.location.href,
      page_title: typeof document !== 'undefined' ? document.title : undefined,
      send_to: resolvedId,
    })
  }, [pathname, searchStr, resolvedId])

  return null
}

export default GoogleAnalyticsTracker
