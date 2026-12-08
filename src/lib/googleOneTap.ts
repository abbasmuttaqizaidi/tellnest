import { sanitizeInternalReturnUrl } from './authSession.ts'

export interface OneTapRouteContext {
  returnUrl: string | null
  signupSource: 'reader_gate' | 'standard'
  preserveCompanyContext: boolean
  funnelSource: string
}

/**
 * Returns true on active transition/onboarding routes where Google One Tap
 * must never mount or interfere with callback/profile setup.
 */
export function isExcludedOneTapRoute(pathname?: string | null): boolean {
  const clean = (pathname || '/').split('?')[0].split('#')[0] || '/'
  return (
    clean === '/sso-callback' ||
    clean.startsWith('/sso-callback/') ||
    clean === '/onboarding' ||
    clean.startsWith('/onboarding/')
  )
}

/**
 * Resolves return URL and signup source context for the active route so
 * /sso-callback routes One Tap users identically to standard OAuth.
 */
export function resolveOneTapRouteContext(
  pathname?: string | null,
  searchStr?: string | null
): OneTapRouteContext {
  const cleanPath = (pathname || '/').split('?')[0].split('#')[0] || '/'
  const normalizedSearch = searchStr
    ? searchStr.startsWith('?')
      ? searchStr
      : `?${searchStr}`
    : ''

  if (cleanPath.startsWith('/company/')) {
    const slugMatch = cleanPath.match(/^\/company\/([^/]+)/)
    const companyTarget = slugMatch?.[1] ? `/company/${slugMatch[1]}` : null
    return {
      returnUrl: sanitizeInternalReturnUrl(companyTarget) || companyTarget,
      signupSource: 'standard',
      preserveCompanyContext: true,
      funnelSource: 'company_studio',
    }
  }

  if (cleanPath.startsWith('/read/')) {
    const fullPath = `${cleanPath}${normalizedSearch}`
    return {
      returnUrl: sanitizeInternalReturnUrl(fullPath) || cleanPath,
      signupSource: 'reader_gate',
      preserveCompanyContext: false,
      funnelSource: 'reader_gate',
    }
  }

  if (cleanPath === '/login' || cleanPath.startsWith('/login/')) {
    const params = new URLSearchParams(normalizedSearch)
    const explicitReturn = sanitizeInternalReturnUrl(
      params.get('redirect_url') || params.get('returnUrl')
    )
    return {
      returnUrl: explicitReturn,
      signupSource: explicitReturn?.startsWith('/read/') ? 'reader_gate' : 'standard',
      preserveCompanyContext: false,
      funnelSource: 'login_page',
    }
  }

  const fullPath = `${cleanPath}${normalizedSearch}`
  return {
    returnUrl: cleanPath === '/' ? null : sanitizeInternalReturnUrl(fullPath),
    signupSource: 'standard',
    preserveCompanyContext: false,
    funnelSource: cleanPath === '/' ? 'home_one_tap' : 'global_one_tap',
  }
}
