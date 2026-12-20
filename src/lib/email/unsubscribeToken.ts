import crypto from 'node:crypto'

export interface UnsubscribeTokenPayload {
  clerkUserId: string
  email: string
  scope: 'weekly_digest'
  iat: number
}

function getUnsubscribeSecret(): string {
  const env = typeof process !== 'undefined' ? process.env : undefined
  return (
    env?.EMAIL_UNSUBSCRIBE_SECRET?.trim() ||
    env?.CRON_SECRET?.trim() ||
    env?.ADMIN_SECRET_KEY?.trim() ||
    env?.ADMIN_PASSWORD?.trim() ||
    'hatchpen-weekly-digest-unsubscribe-secret'
  )
}

function signData(encodedPayload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(encodedPayload).digest('base64url')
}

/**
 * Generates an HMAC-SHA256 signed token authorizing one-click weekly digest opt-out.
 */
export function createUnsubscribeToken(input: {
  clerkUserId: string
  email: string
}): string {
  const payload: UnsubscribeTokenPayload = {
    clerkUserId: input.clerkUserId.trim(),
    email: input.email.trim().toLowerCase(),
    scope: 'weekly_digest',
    iat: Date.now(),
  }
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  const signature = signData(encodedPayload, getUnsubscribeSecret())
  return `${encodedPayload}.${signature}`
}

/**
 * Verifies an unsubscribe token in constant time and returns its decoded payload, or null if tampered.
 */
export function verifyUnsubscribeToken(token: string | null | undefined): UnsubscribeTokenPayload | null {
  if (!token || typeof token !== 'string') return null
  const parts = token.trim().split('.')
  if (parts.length !== 2) return null

  const [encodedPayload, providedSig] = parts
  if (!encodedPayload || !providedSig) return null

  const expectedSig = signData(encodedPayload, getUnsubscribeSecret())
  const providedBuf = Buffer.from(providedSig)
  const expectedBuf = Buffer.from(expectedSig)

  if (providedBuf.length !== expectedBuf.length) return null
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as Partial<UnsubscribeTokenPayload>
    if (
      parsed.scope !== 'weekly_digest' ||
      typeof parsed.clerkUserId !== 'string' ||
      !parsed.clerkUserId.trim() ||
      typeof parsed.email !== 'string' ||
      !parsed.email.includes('@')
    ) {
      return null
    }
    return {
      clerkUserId: parsed.clerkUserId.trim(),
      email: parsed.email.trim().toLowerCase(),
      scope: 'weekly_digest',
      iat: typeof parsed.iat === 'number' ? parsed.iat : 0,
    }
  } catch {
    return null
  }
}

export function buildUnsubscribeUrl(baseUrl: string, token: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '')
  return `${cleanBase}/api/email/unsubscribe?token=${encodeURIComponent(token)}`
}
