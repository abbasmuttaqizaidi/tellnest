import { normalizeCompanySlug } from '../server/companyAccess'

const COMPANY_SIGNUP_SLUG_KEY = 'hatchpen_company_signup_slug'
const COMPANY_SIGNUP_ORIGIN_KEY = 'hatchpen_company_signup_origin'
const COMPANY_SIGNUP_INTENT_KEY = 'hatchpen_company_signup_intent'
const COMPANY_SIGNUP_INTENT_COOKIE = 'hatchpen_studio_intent'

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]+)`))
  if (!match || !match[1]) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return match[1]
  }
}

export function extractCompanySlugFromPath(path?: string | null): string | null {
  if (!path) return null
  const match = String(path).trim().match(/^\/company\/([^/?#]+)(?:\/(?:login|signup|sign_up))?\/?(?:[?#].*)?$/i)
  if (!match || !match[1]) return null
  const normalized = normalizeCompanySlug(match[1])
  return normalized || null
}

export function setCompanySignupContext(
  companySlug: string,
  signupIntentToken: string | null | undefined,
  originPath?: string | null
) {
  if (typeof window === 'undefined') return
  const normalized = normalizeCompanySlug(companySlug)
  const token = String(signupIntentToken || '').trim()
  if (!normalized || !token) return
  const resolvedOrigin = originPath?.trim() || `/company/${normalized}/sign_up`

  try {
    sessionStorage.setItem(COMPANY_SIGNUP_SLUG_KEY, normalized)
    localStorage.setItem(COMPANY_SIGNUP_SLUG_KEY, normalized)
    sessionStorage.setItem(COMPANY_SIGNUP_ORIGIN_KEY, resolvedOrigin)
    localStorage.setItem(COMPANY_SIGNUP_ORIGIN_KEY, resolvedOrigin)
    sessionStorage.setItem(COMPANY_SIGNUP_INTENT_KEY, token)
    localStorage.setItem(COMPANY_SIGNUP_INTENT_KEY, token)
    if (typeof document !== 'undefined') {
      document.cookie = `${COMPANY_SIGNUP_INTENT_COOKIE}=${encodeURIComponent(
        token
      )}; path=/; max-age=2700; SameSite=Lax`
    }
  } catch {}
}

export function getCompanySignupContext(): {
  companySlug: string | null
  signupIntentToken: string | null
  originPath: string | null
} {
  if (typeof window === 'undefined') {
    return { companySlug: null, signupIntentToken: null, originPath: null }
  }
  try {
    const token =
      sessionStorage.getItem(COMPANY_SIGNUP_INTENT_KEY) ||
      localStorage.getItem(COMPANY_SIGNUP_INTENT_KEY) ||
      readCookie(COMPANY_SIGNUP_INTENT_COOKIE) ||
      null
    const slug =
      sessionStorage.getItem(COMPANY_SIGNUP_SLUG_KEY) ||
      localStorage.getItem(COMPANY_SIGNUP_SLUG_KEY) ||
      null
    const originPath =
      sessionStorage.getItem(COMPANY_SIGNUP_ORIGIN_KEY) ||
      localStorage.getItem(COMPANY_SIGNUP_ORIGIN_KEY) ||
      null
    return {
      companySlug: slug ? normalizeCompanySlug(slug) : null,
      signupIntentToken: token,
      originPath,
    }
  } catch {
    return { companySlug: null, signupIntentToken: null, originPath: null }
  }
}

export function clearCompanySignupContext() {
  if (typeof window === 'undefined') return
  try {
    sessionStorage.removeItem(COMPANY_SIGNUP_SLUG_KEY)
    localStorage.removeItem(COMPANY_SIGNUP_SLUG_KEY)
    sessionStorage.removeItem(COMPANY_SIGNUP_ORIGIN_KEY)
    localStorage.removeItem(COMPANY_SIGNUP_ORIGIN_KEY)
    sessionStorage.removeItem(COMPANY_SIGNUP_INTENT_KEY)
    localStorage.removeItem(COMPANY_SIGNUP_INTENT_KEY)
    if (typeof document !== 'undefined') {
      document.cookie = `${COMPANY_SIGNUP_INTENT_COOKIE}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`
    }
  } catch {}
}

export function buildCompanySubUserPayload(
  user: {
    id: string
    username?: string | null
    fullName?: string | null
    firstName?: string | null
    imageUrl?: string | null
    primaryEmailAddress?: { emailAddress?: string | null } | null
  },
  signupIntentToken: string,
  companySlug?: string | null,
  signupOriginPath?: string | null
) {
  const emailPrefix = user.primaryEmailAddress?.emailAddress?.split('@')[0]
  const fallbackUsername =
    user.username ||
    emailPrefix?.replace(/[^a-z0-9_]/gi, '')?.toLowerCase() ||
    `user_${user.id.slice(0, 8)}`
  return {
    signupIntentToken,
    companySlug: companySlug ? normalizeCompanySlug(companySlug) : undefined,
    signupOriginPath: signupOriginPath || null,
    username: fallbackUsername,
    displayName: user.fullName || user.firstName || user.username || 'HatchPen Author',
    avatarUrl: user.imageUrl || '/unisex-avatar.svg',
    email: user.primaryEmailAddress?.emailAddress || undefined,
  }
}
