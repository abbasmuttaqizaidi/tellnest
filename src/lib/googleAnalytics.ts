export const DEFAULT_GA_MEASUREMENT_ID = 'G-VXTF1YFZ8Q'

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
  }
}

export function isLocalAnalyticsHost(hostname?: string | null): boolean {
  const host = String(hostname || '').trim().toLowerCase()
  if (!host) return true
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]' ||
    host.endsWith('.local')
  )
}

export function shouldTrackWithGoogleAnalytics(
  hostname: string | null | undefined,
  pathname: string | null | undefined,
  measurementId: string | null | undefined
): boolean {
  const cleanId = String(measurementId || '').trim()
  if (!cleanId || !/^G-[A-Z0-9]+$/i.test(cleanId)) return false
  if (isLocalAnalyticsHost(hostname)) return false
  if (String(pathname || '').startsWith('/secret-adminpanel')) return false
  return true
}

export function getResolvedGaMeasurementId(): string {
  const envId =
    typeof import.meta !== 'undefined' ? (import.meta as any).env?.VITE_GA_MEASUREMENT_ID : undefined
  const clean = String(envId || DEFAULT_GA_MEASUREMENT_ID).trim()
  return clean || DEFAULT_GA_MEASUREMENT_ID
}

export function ensureGoogleAnalyticsScript(measurementId: string): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false
  const cleanId = String(measurementId || '').trim()
  if (!cleanId) return false

  window.dataLayer = window.dataLayer || []
  if (typeof window.gtag !== 'function') {
    window.gtag = function gtag() {
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer!.push(arguments)
    }
    window.gtag('js', new Date())
    window.gtag('config', cleanId, { send_page_view: false })
  }

  const scriptId = 'hatchpen-ga4-script'
  if (!document.getElementById(scriptId)) {
    const script = document.createElement('script')
    script.id = scriptId
    script.async = true
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(cleanId)}`
    document.head.appendChild(script)
  }

  return true
}

export function trackGoogleAnalyticsEvent(eventName: string, params?: Record<string, unknown>) {
  if (typeof window === 'undefined' || typeof window.gtag !== 'function') return
  window.gtag('event', eventName, params || {})
}
