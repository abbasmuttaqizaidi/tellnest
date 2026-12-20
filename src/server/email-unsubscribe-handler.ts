import { defineHandler } from 'nitro'
import { executeUnsubscribeWeeklyDigest } from './fridayDigest.ts'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function renderHtmlPage(params: {
  title: string
  heading: string
  message: string
  isSuccess: boolean
}): string {
  const siteUrl = (process.env.PUBLIC_SITE_URL || 'https://hatchpen.com').replace(/\/+$/, '')
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(params.title)} — HatchPen</title>
</head>
<body style="margin: 0; padding: 32px 16px; background-color: #f7f6f2; color: #141414; font-family: Georgia, 'Times New Roman', serif;">
  <div style="max-width: 480px; margin: 48px auto; background: #ffffff; border: 1px solid #e5e5e0; border-radius: 12px; padding: 32px; text-align: center;">
    <p style="margin: 0 0 12px 0; font-size: 13px; letter-spacing: 0.14em; font-weight: bold; text-transform: uppercase; color: #777777;">
      HATCHPEN
    </p>
    <h1 style="margin: 0 0 12px 0; font-size: 24px; color: #111111;">
      ${escapeHtml(params.heading)}
    </h1>
    <p style="margin: 0 0 24px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 14px; line-height: 1.6; color: #555555;">
      ${escapeHtml(params.message)}
    </p>
    <div style="display: flex; justify-content: center; gap: 12px; flex-wrap: wrap;">
      <a href="${siteUrl}/settings" style="display: inline-block; padding: 10px 18px; border-radius: 8px; background: #141414; color: #ffffff; text-decoration: none; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 13px; font-weight: 600;">
        Email Preferences
      </a>
      <a href="${siteUrl}" style="display: inline-block; padding: 10px 18px; border-radius: 8px; border: 1px solid #d6d3cb; color: #141414; text-decoration: none; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 13px; font-weight: 600;">
        Back to HatchPen
      </a>
    </div>
  </div>
</body>
</html>`
}

export async function handleEmailUnsubscribeRequest(
  req: Request,
  overrides?: {
    unsubscribeFn?: typeof executeUnsubscribeWeeklyDigest
  }
): Promise<Response> {
  const url = new URL(req.url, 'https://hatchpen.com')
  let token = url.searchParams.get('token') || ''

  if (!token && req.method === 'POST') {
    const contentType = req.headers.get('content-type') || ''
    const rawBody = await req.text().catch(() => '')
    if (contentType.includes('application/json')) {
      try {
        const parsed = JSON.parse(rawBody)
        if (typeof parsed?.token === 'string') token = parsed.token
      } catch {}
    } else if (contentType.includes('application/x-www-form-urlencoded')) {
      const form = new URLSearchParams(rawBody)
      token = form.get('token') || ''
    }
  }

  const unsubscribeFn = overrides?.unsubscribeFn || executeUnsubscribeWeeklyDigest
  const result = await unsubscribeFn({ token })

  if (req.method === 'POST') {
    return new Response(JSON.stringify(result), {
      status: result.success ? 200 : 400,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  if (!result.success) {
    return new Response(
      renderHtmlPage({
        title: 'Unsubscribe Error',
        heading: 'Invalid Unsubscribe Link',
        message:
          result.error ||
          'We could not verify this unsubscribe link. You can update your email preferences anytime from your HatchPen settings.',
        isSuccess: false,
      }),
      {
        status: 400,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      }
    )
  }

  return new Response(
    renderHtmlPage({
      title: 'Unsubscribed',
      heading: 'Unsubscribed from Friday Digest',
      message: `We’ve opted ${result.email} out of HatchPen’s weekly Friday Reading Dispatch. You can re-enable email digests anytime in your account settings.`,
      isSuccess: true,
    }),
    {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    }
  )
}

export default defineHandler({
  fetch: async (req: Request) => handleEmailUnsubscribeRequest(req),
})
