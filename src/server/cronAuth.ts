import { Receiver } from '@upstash/qstash'

export interface CronAuthSuccess {
  authorized: true
  authMethod: 'qstash-signature' | 'shared-secret'
}

export interface CronAuthFailure {
  authorized: false
  status: 401 | 500
  error: string
  message: string
}

export type CronAuthResult = CronAuthSuccess | CronAuthFailure

/**
 * Verifies scheduled cron webhooks identically to cron-trending-handler:
 * 1. If `upstash-signature` is present -> verify cryptographically via Upstash QStash Receiver (fail-closed, NO fallback).
 * 2. Otherwise -> fall back to `CRON_SECRET` via `Authorization: Bearer <secret>` or `x-cron-secret`.
 */
export async function verifyCronRequest(
  req: Request,
  rawBody: string,
  options?: { destinationUrlEnvKey?: string; allowGlobalDestinationFallback?: boolean }
): Promise<CronAuthResult> {
  const upstashSignature = req.headers.get('upstash-signature')
  const authHeader = req.headers.get('authorization')
  const cronSecretHeader = req.headers.get('x-cron-secret')

  if (upstashSignature) {
    const currentSigningKey = process.env.QSTASH_CURRENT_SIGNING_KEY
    const nextSigningKey = process.env.QSTASH_NEXT_SIGNING_KEY || currentSigningKey || ''

    if (!currentSigningKey) {
      return {
        authorized: false,
        status: 500,
        error: 'Server Misconfiguration',
        message: 'QStash signature header is present, but QSTASH_CURRENT_SIGNING_KEY is not configured on the server.',
      }
    }

    try {
      const receiver = new Receiver({
        currentSigningKey,
        nextSigningKey,
      })

      const explicitUrl = options?.destinationUrlEnvKey
        ? process.env[options.destinationUrlEnvKey]
        : undefined
      let destinationUrl =
        explicitUrl ||
        (options?.allowGlobalDestinationFallback !== false
          ? process.env.QSTASH_DESTINATION_URL
          : undefined)

      if (!destinationUrl) {
        const proto = req.headers.get('x-forwarded-proto') || (req.url.startsWith('https') ? 'https' : 'http')
        const host = req.headers.get('x-forwarded-host') || req.headers.get('host')
        if (host) {
          try {
            const urlObj = new URL(req.url)
            destinationUrl = `${proto}://${host}${urlObj.pathname}${urlObj.search}`
          } catch {
            destinationUrl = req.url
          }
        } else {
          destinationUrl = req.url
        }
      }

      const verified = await receiver.verify({
        signature: upstashSignature,
        body: rawBody,
        url: destinationUrl,
      })

      if (!verified) {
        throw new Error('QStash signature verification returned false.')
      }

      return { authorized: true, authMethod: 'qstash-signature' }
    } catch {
      return {
        authorized: false,
        status: 401,
        error: 'Unauthorized',
        message: 'Invalid or forged QStash signature. Request rejected fail-closed.',
      }
    }
  }

  const expectedCronSecret = process.env.CRON_SECRET
  if (expectedCronSecret && expectedCronSecret.trim().length > 0) {
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null
    const secretToken = cronSecretHeader?.trim() || bearerToken

    if (secretToken && secretToken === expectedCronSecret.trim()) {
      return { authorized: true, authMethod: 'shared-secret' }
    }
  }

  return {
    authorized: false,
    status: 401,
    error: 'Unauthorized',
    message: 'Missing valid authorization credentials. Must provide valid Upstash signature or Bearer CRON_SECRET.',
  }
}
