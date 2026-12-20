import { defineHandler } from 'nitro'
import { verifyCronRequest } from './cronAuth.ts'
import { executeFridayDigestDispatch } from './fridayDigest.ts'

/**
 * Scheduled Weekly Email Digest Endpoint for HatchPen
 *
 * Route: POST /api/cron/friday-digest
 * Cadence: Every Friday at 5:00 PM IST (CRON_TZ=Asia/Kolkata 0 17 * * 5 / UTC: 30 11 * * 5) via Upstash QStash.
 *
 * Security:
 * - Primary: Upstash QStash signature (`upstash-signature` header) verified fail-closed via `@upstash/qstash`.
 * - Fallback: `Authorization: Bearer <CRON_SECRET>` or `x-cron-secret` header (only when `upstash-signature` is absent).
 */
export async function handleFridayDigestRequest(
  req: Request,
  overrides?: {
    dispatch?: typeof executeFridayDigestDispatch
  }
): Promise<Response> {
  if (req.method !== 'POST') {
    return new Response(
      JSON.stringify({
        error: 'Method Not Allowed',
        message: 'Friday digest dispatch must be triggered via POST.',
      }),
      {
        status: 405,
        headers: { 'Content-Type': 'application/json' },
      }
    )
  }

  const rawBody = await req.text()
  const auth = await verifyCronRequest(req, rawBody, {
    destinationUrlEnvKey: 'QSTASH_FRIDAY_DIGEST_URL',
    allowGlobalDestinationFallback: false,
  })

  if (!auth.authorized) {
    console.warn('[cron-friday-digest] Unauthorized request rejected:', auth.message)
    return new Response(
      JSON.stringify({
        error: auth.error,
        message: auth.message,
      }),
      {
        status: auth.status,
        headers: { 'Content-Type': 'application/json' },
      }
    )
  }

  let parsedBody: Record<string, any> = {}
  if (rawBody.trim()) {
    try {
      parsedBody = JSON.parse(rawBody)
    } catch {
      parsedBody = {}
    }
  }

  const urlObj = new URL(req.url, 'https://hatchpen.com')
  const force =
    auth.authMethod === 'shared-secret' &&
    (urlObj.searchParams.get('force') === 'true' || parsedBody?.force === true)
  const dryRun =
    urlObj.searchParams.get('dryRun') === 'true' || parsedBody?.dryRun === true

  try {
    console.log(`[cron-friday-digest] Running Friday Reading Dispatch (auth: ${auth.authMethod})...`)
    const dispatchFn = overrides?.dispatch || executeFridayDigestDispatch
    const result = await dispatchFn({ force, dryRun })

    return new Response(
      JSON.stringify({
        ...result,
        authMethod: auth.authMethod,
        triggeredAt: new Date().toISOString(),
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    )
  } catch (err: any) {
    console.error('[cron-friday-digest] Error sending Friday Reading Dispatch:', err)
    return new Response(
      JSON.stringify({
        error: 'Friday Digest Failed',
        message: err?.message || 'Internal error sending Friday Reading Dispatch.',
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    )
  }
}

export default defineHandler({
  fetch: async (req: Request) => handleFridayDigestRequest(req),
})
