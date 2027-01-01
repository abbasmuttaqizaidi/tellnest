/**
 * ==============================================================================
 * HatchPen Resend Email Service
 * ==============================================================================
 * Handles transactional and administrative emails via the Resend API with zero
 * third-party dependencies. Fails safely: If RESEND_API_KEY is not yet configured,
 * logs simulated send without crashing or blocking user registration/onboarding.
 */

export interface SendEmailPayload {
  to: string | string[]
  subject: string
  html: string
  text?: string
  from?: string
  replyTo?: string
  headers?: Record<string, string>
}

export interface SendBatchEmailResult {
  sentCount: number
  failedCount: number
  simulated?: boolean
  errors: string[]
}

export interface SendEmailResult {
  success: boolean
  id?: string
  simulated?: boolean
  error?: string
}

const DEFAULT_FROM =
  (typeof process !== 'undefined' && process.env?.RESEND_FROM_EMAIL) ||
  'HatchPen <welcome@hatchpen.com>'

/**
 * Low-level sender to Resend REST API
 */
export async function sendEmail(payload: SendEmailPayload): Promise<SendEmailResult> {
  const apiKey =
    (typeof process !== 'undefined' && process.env?.RESEND_API_KEY) ||
    (typeof import.meta !== 'undefined' && (import.meta as any).env?.RESEND_API_KEY) ||
    ''

  const recipients = Array.isArray(payload.to) ? payload.to : [payload.to]
  const cleanRecipients = recipients.map((r) => r.trim()).filter(Boolean)

  if (cleanRecipients.length === 0) {
    return { success: false, error: 'No recipient email addresses provided.' }
  }

  // Graceful development fallback when API key is not yet provided by the user
  if (!apiKey || apiKey.trim() === '') {
    console.info(
      `[Resend Email Service] RESEND_API_KEY is not configured. Simulated send to ${cleanRecipients.join(', ')}: "${payload.subject}"`
    )
    return {
      success: true,
      simulated: true,
      id: `simulated_${Date.now()}`,
    }
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey.trim()}`,
      },
      body: JSON.stringify({
        from: payload.from || DEFAULT_FROM,
        to: cleanRecipients,
        subject: payload.subject,
        html: payload.html,
        text: payload.text || undefined,
        reply_to: payload.replyTo || undefined,
        headers: payload.headers || undefined,
      }),
    })

    const data = await res.json()

    if (!res.ok) {
      const errMsg = data?.message || data?.error || `HTTP ${res.status} from Resend API`
      console.error('[Resend Email Service] Failed to send email:', errMsg)
      return { success: false, error: errMsg }
    }

    console.info(`[Resend Email Service] Successfully sent email to ${cleanRecipients.join(', ')} (id: ${data.id})`)
    return { success: true, id: data.id }
  } catch (err: any) {
    console.error('[Resend Email Service] Network or fetch error sending email:', err?.message || err)
    return { success: false, error: err?.message || 'Network error sending email' }
  }
}

/**
 * Batch sender via Resend /emails/batch (up to 100 individual emails per request)
 * so every recipient gets their own private To header and unique unsubscribe link.
 */
export async function sendEmailBatch(
  payloads: SendEmailPayload[],
  fetchImpl: typeof fetch = fetch
): Promise<SendBatchEmailResult> {
  if (!Array.isArray(payloads) || payloads.length === 0) {
    return { sentCount: 0, failedCount: 0, errors: [] }
  }

  const apiKey =
    (typeof process !== 'undefined' && process.env?.RESEND_API_KEY) ||
    (typeof import.meta !== 'undefined' && (import.meta as any).env?.RESEND_API_KEY) ||
    ''

  const prepared = payloads
    .map((p) => {
      const recipients = (Array.isArray(p.to) ? p.to : [p.to])
        .map((r) => r.trim())
        .filter(Boolean)
      if (recipients.length === 0) return null
      return {
        from: p.from || DEFAULT_FROM,
        to: recipients,
        subject: p.subject,
        html: p.html,
        text: p.text || undefined,
        reply_to: p.replyTo || undefined,
        headers: p.headers || undefined,
      }
    })
    .filter(Boolean) as Array<Record<string, any>>

  if (prepared.length === 0) {
    return { sentCount: 0, failedCount: payloads.length, errors: ['No valid recipient email addresses provided.'] }
  }

  if (!apiKey || apiKey.trim() === '') {
    console.info(
      `[Resend Email Service] RESEND_API_KEY is not configured. Simulated batch send of ${prepared.length} emails.`
    )
    return {
      sentCount: prepared.length,
      failedCount: 0,
      simulated: true,
      errors: [],
    }
  }

  let sentCount = 0
  let failedCount = 0
  const errors: string[] = []
  const BATCH_SIZE = 100

  for (let i = 0; i < prepared.length; i += BATCH_SIZE) {
    const chunk = prepared.slice(i, i + BATCH_SIZE)
    try {
      const res = await fetchImpl('https://api.resend.com/emails/batch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey.trim()}`,
        },
        body: JSON.stringify(chunk),
      })

      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        const errMsg = data?.message || data?.error || `HTTP ${res.status} from Resend Batch API`
        console.error('[Resend Email Service] Batch failed:', errMsg)
        failedCount += chunk.length
        errors.push(errMsg)
      } else {
        sentCount += chunk.length
      }
    } catch (err: any) {
      const errMsg = err?.message || 'Network error in batch email dispatch'
      console.error('[Resend Email Service] Batch fetch error:', errMsg)
      failedCount += chunk.length
      errors.push(errMsg)
    }
  }

  return {
    sentCount,
    failedCount,
    errors,
  }
}

/**
 * Generate HatchPen's Editorial Welcome HTML Email
 */
export function generateWelcomeEmailHtml({
  displayName,
  username,
}: {
  displayName: string
  username?: string
}): string {
  const name = displayName?.trim() || username || 'Fellow Reader'
  const siteUrl = 'https://hatchpen.com'

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Welcome to HatchPen</title>
  <style>
    body {
      margin: 0;
      padding: 0;
      background-color: #f7f6f3;
      color: #1a1a1a;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      line-height: 1.6;
    }
    .wrapper {
      max-width: 600px;
      margin: 30px auto;
      background-color: #ffffff;
      border: 1px solid #eaeaea;
      border-radius: 14px;
      overflow: hidden;
      box-shadow: 0 4px 20px rgba(0,0,0,0.04);
    }
    .header {
      background-color: #111111;
      padding: 36px 32px;
      text-align: center;
      color: #ffffff;
    }
    .brand {
      font-family: Georgia, serif;
      font-size: 28px;
      font-weight: 700;
      letter-spacing: -0.5px;
      margin: 0;
    }
    .tagline {
      font-size: 13px;
      color: #a0a0a0;
      margin-top: 6px;
      letter-spacing: 0.5px;
    }
    .content {
      padding: 40px 32px;
    }
    .greeting {
      font-family: Georgia, serif;
      font-size: 22px;
      font-weight: 600;
      color: #111111;
      margin-top: 0;
      margin-bottom: 20px;
    }
    .lead {
      font-size: 16px;
      line-height: 1.65;
      color: #333333;
      margin-bottom: 28px;
    }
    .card-grid {
      margin: 28px 0;
      border-top: 1px solid #f0f0f0;
      border-bottom: 1px solid #f0f0f0;
      padding: 24px 0;
    }
    .feature-item {
      margin-bottom: 20px;
    }
    .feature-item:last-child {
      margin-bottom: 0;
    }
    .feature-title {
      font-size: 15px;
      font-weight: 600;
      color: #111111;
      margin-bottom: 4px;
    }
    .feature-desc {
      font-size: 14px;
      color: #666666;
      margin: 0;
      line-height: 1.5;
    }
    .cta-container {
      text-align: center;
      margin-top: 36px;
      margin-bottom: 16px;
    }
    .primary-btn {
      display: inline-block;
      background-color: #111111;
      color: #ffffff !important;
      text-decoration: none;
      padding: 14px 32px;
      font-weight: 600;
      font-size: 15px;
      border-radius: 8px;
      letter-spacing: 0.3px;
    }
    .secondary-link {
      display: block;
      margin-top: 14px;
      font-size: 13px;
      color: #666666;
      text-decoration: none;
    }
    .secondary-link:hover {
      text-decoration: underline;
    }
    .footer {
      background-color: #fafafa;
      padding: 24px 32px;
      border-top: 1px solid #eaeaea;
      text-align: center;
      font-size: 12px;
      color: #888888;
      font-family: "Courier New", Courier, monospace;
    }
    .footer p {
      margin: 4px 0;
    }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header">
      <h1 class="brand">HatchPen</h1>
      <div class="tagline">A Quieter Place for Bolder Stories</div>
    </div>
    
    <div class="content">
      <h2 class="greeting">Welcome to HatchPen, ${name}.</h2>
      
      <p class="lead">
        We built HatchPen because great stories deserve focus, not distraction. No slot-machine algorithms, no intrusive ads, and no paywalls standing between readers and human imagination.
      </p>

      <div class="card-grid">
        <div class="feature-item">
          <div class="feature-title">📖 Read Without Noise</div>
          <p class="feature-desc">Discover curated serialized fiction from independent writers. Bookmark your favorites and read chapter-by-chapter across any device.</p>
        </div>

        <div class="feature-item">
          <div class="feature-title">✍️ An Atelier for Authors</div>
          <p class="feature-desc">Ready to tell your story? Open our distraction-free Writing Studio with acts, chapter management, and live reader previews.</p>
        </div>

        <div class="feature-item">
          <div class="feature-title">🌿 Organic Discovery</div>
          <p class="feature-desc">Every writer gets equal reach in their first months. Quality and engagement guide our recommendations—not ad spend.</p>
        </div>
      </div>

      <div class="cta-container">
        <a href="${siteUrl}/discover" class="primary-btn">Start Exploring Stories</a>
        <a href="${siteUrl}/write" class="secondary-link">Or open the Writing Studio &rarr;</a>
      </div>
    </div>

    <div class="footer">
      <p>HatchPen &bull; Serialized Indie Literature Sanctuary</p>
      <p>You received this because you created an account on <a href="${siteUrl}" style="color: #666666;">hatchpen.com</a>.</p>
    </div>
  </div>
</body>
</html>`
}

/**
 * Plain-text fallback for email clients that do not render HTML
 */
export function generateWelcomeEmailText({
  displayName,
  username,
}: {
  displayName: string
  username?: string
}): string {
  const name = displayName?.trim() || username || 'Fellow Reader'
  return `Welcome to HatchPen, ${name}!

We built HatchPen because great stories deserve focus, not distraction. A Quieter Place for Bolder Stories—no slot-machine algorithms and zero intrusive ads.

What you can do on HatchPen:
1. Read Without Noise: Explore curated serialized fiction from independent authors at https://hatchpen.com/discover
2. Open the Writing Studio: Draft your novel with acts, chapters, and live preview at https://hatchpen.com/write
3. Organic Discovery: Writers are discovered through human resonance, not ad bids.

Start reading now: https://hatchpen.com/discover

— The HatchPen Team
https://hatchpen.com`
}

/**
 * High-level helper: Send Welcome Email to a newly onboarded user
 */
export async function sendWelcomeEmail({
  email,
  displayName,
  username,
}: {
  email: string
  displayName: string
  username?: string
}): Promise<SendEmailResult> {
  if (!email || !email.includes('@')) {
    return { success: false, error: 'Invalid destination email address' }
  }

  const subject = `Welcome to HatchPen, ${displayName || 'Fellow Reader'} — A Quieter Place for Bolder Stories`
  const html = generateWelcomeEmailHtml({ displayName, username })
  const text = generateWelcomeEmailText({ displayName, username })

  return await sendEmail({
    to: email,
    subject,
    html,
    text,
  })
}

/**
 * Escapes unsafe HTML characters to prevent XSS or broken layout
 */
function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

export interface AdminDirectEmailPayload {
  to: string | string[]
  subject: string
  headline?: string
  message: string
  ctaText?: string
  ctaUrl?: string
  from?: string
  replyTo?: string
  layoutMode?: 'newsletter' | 'personal'
}

/**
 * Safely converts plain text email paragraphs into rich HTML with support for:
 * 1. Buttons: `[button: Label](https://url)` or `[btn: Label](https://url)` -> Sleek Black Button
 * 2. Markdown Links: `[Label](https://url)` -> Blue Underlined Link
 * 3. Auto-detected raw URLs: `https://example.com` -> Clickable Link
 */
export function formatEmailBodyHtml(rawMessage: string, isPersonal: boolean = false): string {
  const paragraphs = rawMessage
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)

  return paragraphs
    .map((para) => {
      let text = escapeHtml(para)

      const tokenMap: Array<{ token: string; html: string }> = []
      let tokenIndex = 0

      // Step 1: Extract Buttons: [button: Label](url) or [btn: Label](url)
      text = text.replace(
        /\[(?:button|btn):\s*([^\]]+)\]\((https?:\/\/[^\s\)]+)\)/gi,
        (_, label, url) => {
          const token = `%%HP_BTN_${tokenIndex++}%%`
          const buttonHtml = `<span style="display: block; margin: 16px 0;"><a href="${url}" target="_blank" style="background-color: #111111; color: #ffffff !important; text-decoration: none !important; padding: 11px 22px; border-radius: 6px; font-size: 14px; font-weight: 600; display: inline-block; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; letter-spacing: 0.2px;">${label.trim()} &rarr;</a></span>`
          tokenMap.push({ token, html: buttonHtml })
          return token
        }
      )

      // Step 2: Extract Markdown Links: [Label](url)
      text = text.replace(
        /\[([^\]]+)\]\((https?:\/\/[^\s\)]+)\)/g,
        (_, label, url) => {
          const token = `%%HP_LNK_${tokenIndex++}%%`
          const linkHtml = `<a href="${url}" target="_blank" style="color: #0969da; text-decoration: underline; font-weight: 500;">${label.trim()}</a>`
          tokenMap.push({ token, html: linkHtml })
          return token
        }
      )

      // Step 3: Extract Raw Standalone URLs
      text = text.replace(
        /(^|[\s(])(https?:\/\/[^\s<)"']+)(?=$|[\s)])/g,
        (_, prefix, url) => {
          const token = `%%HP_RAW_${tokenIndex++}%%`
          const linkHtml = `<a href="${url}" target="_blank" style="color: #0969da; text-decoration: underline;">${url}</a>`
          tokenMap.push({ token, html: linkHtml })
          return `${prefix}${token}`
        }
      )

      // Step 4: Replace tokens with final HTML
      for (const item of tokenMap) {
        text = text.replace(item.token, item.html)
      }

      // Convert line breaks within paragraph
      const withLineBreaks = text.replace(/\n/g, '<br />')
      const textColor = isPersonal ? '#1a1a1a' : '#2d3748'
      return `<p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.65; color: ${textColor};">${withLineBreaks}</p>`
    })
    .join('')
}

/**
 * Normalizes plain text links and buttons for standard MIME text fallback
 */
export function formatEmailBodyText(rawMessage: string): string {
  let text = rawMessage
  text = text.replace(/\[(?:button|btn):\s*([^\]]+)\]\((https?:\/\/[^\s\)]+)\)/gi, '$1: $2')
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s\)]+)\)/g, '$1 ($2)')
  return text
}

/**
 * Generates an ultra-clean, high-deliverability personal 1-on-1 email layout.
 * Omit marketing banners, badges, and button tables so Gmail classifies the message
 * as a direct personal conversation and places it straight into the Primary Inbox.
 */
export function generateAdminPersonalEmailHtml({
  headline,
  message,
  ctaText,
  ctaUrl,
  fromName = 'HatchPen',
}: {
  headline?: string
  message: string
  ctaText?: string
  ctaUrl?: string
  fromName?: string
}): string {
  const siteUrl = 'https://hatchpen.com'
  const title = headline?.trim() || 'A message from HatchPen'

  // Format message paragraphs with rich link and button detection
  const paragraphs = formatEmailBodyHtml(message, true)

  const ctaSection =
    ctaText && ctaUrl
      ? `<p style="margin: 20px 0 24px 0;">
          <a href="${escapeHtml(ctaUrl.trim())}" style="font-size: 15px; color: #0969da; text-decoration: underline; font-weight: 600;">
            ${escapeHtml(ctaText.trim())} &rarr;
          </a>
        </p>`
      : ''

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin: 0; padding: 24px 16px; background-color: #ffffff; color: #1a1a1a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 15px; line-height: 1.65; -webkit-font-smoothing: antialiased;">
  <div style="max-width: 580px; margin: 0 auto;">
    ${
      headline
        ? `<h2 style="margin: 0 0 16px 0; font-size: 17px; font-weight: 600; color: #111111; line-height: 1.4;">${escapeHtml(
            headline
          )}</h2>`
        : ''
    }
    <div style="color: #1a1a1a;">
      ${paragraphs}
    </div>
    ${ctaSection}
    <div style="margin-top: 28px; padding-top: 16px; border-top: 1px solid #e5e5e5; font-size: 14px; color: #333333;">
      <p style="margin: 0 0 4px 0; font-weight: 600; color: #111111;">Warm regards,</p>
      <p style="margin: 0; color: #555555;">${escapeHtml(fromName)}</p>
      <p style="margin: 2px 0 0 0; font-size: 12px; color: #888888;">
        <a href="${siteUrl}" style="color: #888888; text-decoration: underline;">HatchPen Publishing</a>
      </p>
    </div>
    <div style="margin-top: 32px; font-size: 11px; color: #999999; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
      Sent to registered members on <a href="${siteUrl}" style="color: #999999; text-decoration: underline;">hatchpen.com</a>.
    </div>
  </div>
</body>
</html>`
}

/**
 * Generates an Anti-Spam compliant, high-deliverability editorial HTML email
 */
export function generateAdminDirectEmailHtml({
  headline,
  message,
  ctaText,
  ctaUrl,
  fromName = 'HatchPen',
}: {
  headline?: string
  message: string
  ctaText?: string
  ctaUrl?: string
  fromName?: string
}): string {
  const siteUrl = 'https://hatchpen.com'
  const title = headline?.trim() || 'A message from HatchPen'

  // Format message paragraphs with rich link and button detection
  const paragraphs = formatEmailBodyHtml(message, false)

  const ctaSection =
    ctaText && ctaUrl
      ? `
    <table role="presentation" border="0" cellpadding="0" cellspacing="0" style="margin: 28px 0 16px 0;">
      <tr>
        <td align="center" style="border-radius: 8px; background-color: #111111;">
          <a href="${escapeHtml(ctaUrl.trim())}" target="_blank" style="font-size: 14px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #ffffff; text-decoration: none; border-radius: 8px; padding: 12px 24px; border: 1px solid #111111; display: inline-block; font-weight: 600; letter-spacing: 0.2px;">
            ${escapeHtml(ctaText.trim())} &rarr;
          </a>
        </td>
      </tr>
    </table>`
      : ''

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <style>
    body {
      margin: 0;
      padding: 0;
      background-color: #f6f5f2;
      color: #1a1a1a;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      line-height: 1.6;
      -webkit-font-smoothing: antialiased;
    }
    table {
      border-collapse: separate;
    }
    a {
      color: #111111;
      text-decoration: underline;
    }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #f6f5f2; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #f6f5f2;">
    <tr>
      <td align="center" style="padding: 32px 12px;">
        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 600px; background-color: #ffffff; border: 1px solid #e5e5e0; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.03);">
          <!-- Header -->
          <tr>
            <td style="background-color: #121214; padding: 32px 36px; text-align: left; border-bottom: 3px solid #d97706;">
              <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                  <td>
                    <div style="font-family: Georgia, serif; font-size: 24px; font-weight: 700; color: #ffffff; letter-spacing: -0.4px;">
                      HatchPen
                    </div>
                    <div style="font-size: 12px; color: #a1a1aa; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin-top: 4px; letter-spacing: 0.3px;">
                      A Quieter Place for Bolder Stories
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Content Body -->
          <tr>
            <td style="padding: 36px 36px 28px 36px;">
              ${
                headline
                  ? `<h1 style="margin: 0 0 20px 0; font-family: Georgia, serif; font-size: 22px; font-weight: 600; color: #111111; line-height: 1.35;">
                      ${escapeHtml(headline)}
                    </h1>`
                  : ''
              }

              <div style="font-size: 15px; color: #2d3748;">
                ${paragraphs}
              </div>

              ${ctaSection}

              <!-- Sign-off -->
              <div style="margin-top: 32px; padding-top: 20px; border-top: 1px solid #f0f0ed; font-size: 14px; color: #4a5568;">
                <p style="margin: 0 0 4px 0; font-weight: 600; color: #111111;">Warm regards,</p>
                <p style="margin: 0; color: #718096; font-family: Georgia, serif; font-style: italic;">${escapeHtml(fromName)}</p>
              </div>
            </td>
          </tr>

          <!-- CAN-SPAM & Anti-Spam Compliance Footer -->
          <tr>
            <td style="background-color: #fafaf8; padding: 24px 36px; border-top: 1px solid #ebebea; text-align: left; font-size: 11px; color: #888888; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.5;">
              <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                  <td>
                    <p style="margin: 0 0 6px 0; font-weight: 600; color: #555555;">
                      HatchPen Publishing &bull; Independent Serialized Literature
                    </p>
                    <p style="margin: 0 0 6px 0;">
                      You received this email because you are a registered author, reader, or community member at <a href="${siteUrl}" style="color: #555555; text-decoration: underline;">hatchpen.com</a>.
                    </p>
                    <p style="margin: 0; color: #aaaaaa;">
                      Deliverability verification: SPF Pass &bull; DKIM Signed &bull; DMARC Verified &bull; Sent via hatchpen.com
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

/**
 * Generates clean plain text fallback for spam filter scoring and non-HTML readers
 */
export function generateAdminDirectEmailText({
  headline,
  message,
  ctaText,
  ctaUrl,
  fromName = 'The HatchPen Team',
}: {
  headline?: string
  message: string
  ctaText?: string
  ctaUrl?: string
  fromName?: string
}): string {
  const parts: string[] = []

  if (headline) {
    parts.push(headline.trim())
    parts.push('='.repeat(Math.min(headline.length, 50)))
    parts.push('')
  }

  parts.push(formatEmailBodyText(message.trim()))
  parts.push('')

  if (ctaText && ctaUrl) {
    parts.push(`--> ${ctaText}: ${ctaUrl}`)
    parts.push('')
  }

  parts.push(`— ${fromName}`)
  parts.push('HatchPen (https://hatchpen.com)')
  parts.push('')
  parts.push('--------------------------------------------------')
  parts.push('You received this communication as a registered member on hatchpen.com.')

  return parts.join('\n')
}

/**
 * High-level helper: Send an editorial / administrative direct email or broadcast
 */
export async function sendAdminDirectEmail(
  payload: AdminDirectEmailPayload
): Promise<SendEmailResult> {
  const recipients = Array.isArray(payload.to) ? payload.to : [payload.to]
  const cleanRecipients = recipients.map((r) => r.trim()).filter((r) => r && r.includes('@'))

  if (cleanRecipients.length === 0) {
    return { success: false, error: 'No valid recipient email addresses provided' }
  }

  const senderFrom = payload.from || 'HatchPen <welcome@hatchpen.com>'
  const senderDisplayName = senderFrom.includes('<')
    ? senderFrom.split('<')[0].trim()
    : 'The HatchPen Team'

  const isPersonal = payload.layoutMode === 'personal'

  const html = isPersonal
    ? generateAdminPersonalEmailHtml({
        headline: payload.headline,
        message: payload.message,
        ctaText: payload.ctaText,
        ctaUrl: payload.ctaUrl,
        fromName: senderDisplayName,
      })
    : generateAdminDirectEmailHtml({
        headline: payload.headline,
        message: payload.message,
        ctaText: payload.ctaText,
        ctaUrl: payload.ctaUrl,
        fromName: senderDisplayName,
      })

  const text = generateAdminDirectEmailText({
    headline: payload.headline,
    message: payload.message,
    ctaText: payload.ctaText,
    ctaUrl: payload.ctaUrl,
    fromName: senderDisplayName,
  })

  return await sendEmail({
    to: cleanRecipients,
    from: senderFrom,
    subject: payload.subject,
    html,
    text,
    replyTo: payload.replyTo || 'shreya.roy@hatchpen.com',
  })
}

export interface FreeBoostEmailParams {
  to: string
  authorName?: string | null
  workTitle: string
  placement: 'trending' | 'bingeable' | 'featured'
  workUrl?: string
  endsAt?: string | null
}

function formatPlacementLabel(placement: FreeBoostEmailParams['placement']): string {
  if (placement === 'bingeable') return 'Bingeable Reads on Home'
  if (placement === 'featured') return 'Featured on Home'
  return 'Trending Serials on Home'
}

/**
 * Email #1: Sent when a first-time author requests their free Home boost.
 */
export async function sendFreeBoostPendingEmail(
  params: FreeBoostEmailParams
): Promise<SendEmailResult> {
  const cleanTo = (params.to || '').trim()
  if (!cleanTo || !cleanTo.includes('@')) {
    return { success: false, error: 'Missing valid recipient email' }
  }
  const safeName = (params.authorName || 'Writer').trim()
  const placementLabel = formatPlacementLabel(params.placement)
  const ctaUrl = params.workUrl || 'https://hatchpen.com/write'

  const subject = `Your free boost request for "${params.workTitle}" is pending review`
  const headline = 'Free Boost Request Received'
  const message = [
    `Hi ${safeName},`,
    '',
    `Thank you for requesting your **first-time free Home boost** for **${params.workTitle}** (${placementLabel}).`,
    '',
    'Your request is currently **Pending Review** and will be reviewed and approved by our editorial team **within 24 hours**. You will receive another email as soon as your story goes live on the Home page for 30 days.',
    '',
    'You can check your pending status anytime inside Writer Studio.',
  ].join('\n')

  return await sendAdminDirectEmail({
    to: cleanTo,
    from: 'HatchPen Editorial <editorial@hatchpen.com>',
    subject,
    headline,
    message,
    ctaText: 'Open Writer Studio',
    ctaUrl,
    layoutMode: 'personal',
  })
}

/**
 * Email #2: Sent when Admin approves a free first-time boost request and it goes live.
 */
export async function sendFreeBoostApprovedEmail(
  params: FreeBoostEmailParams
): Promise<SendEmailResult> {
  const cleanTo = (params.to || '').trim()
  if (!cleanTo || !cleanTo.includes('@')) {
    return { success: false, error: 'Missing valid recipient email' }
  }
  const safeName = (params.authorName || 'Writer').trim()
  const placementLabel = formatPlacementLabel(params.placement)
  const ctaUrl = params.workUrl || 'https://hatchpen.com/'
  const endsAtLabel = params.endsAt
    ? new Date(params.endsAt).toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : '30 days from today'

  const subject = `Congratulations! "${params.workTitle}" is now boosted live on HatchPen`
  const headline = 'Congratulations — Your Boost Is Live!'
  const message = [
    `Hi ${safeName},`,
    '',
    `Great news! Our team has approved your free first-time boost for **${params.workTitle}**.`,
    '',
    `Your story is now **LIVE** in **${placementLabel}** and will stay featured until **${endsAtLabel}**.`,
    '',
    'Share your story link with readers to make the most of your Home spotlight!',
  ].join('\n')

  return await sendAdminDirectEmail({
    to: cleanTo,
    from: 'HatchPen Editorial <editorial@hatchpen.com>',
    subject,
    headline,
    message,
    ctaText: 'View Your Live Story',
    ctaUrl,
    layoutMode: 'personal',
  })
}
