export interface DigestStoryItem {
  id: string
  slug?: string | null
  title: string
  authorName: string
  genre?: string | null
  chaptersCount?: number | null
  synopsis?: string | null
  cover?: string | null
}

export interface FridayDigestSections {
  newVoices: DigestStoryItem[]
  trending: DigestStoryItem[]
  bingeable: DigestStoryItem[]
}

export const FRIDAY_DIGEST_SUBJECT = 'We saved something for your weekend'
export const FRIDAY_DIGEST_SENDER_NAME = 'Ashmita Gosh'
export const FRIDAY_DIGEST_SENDER_EMAIL = 'ashmita.gosh@hatchpen.com'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function truncateText(text: string | null | undefined, maxLength = 110): string {
  const clean = String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!clean) return ''
  if (clean.length <= maxLength) return clean
  return `${clean.slice(0, maxLength - 1).trimEnd()}…`
}

function resolveStoryUrl(siteUrl: string, story: DigestStoryItem): string {
  const handle = story.slug?.trim() || story.id
  return `${siteUrl.replace(/\/+$/, '')}/works/${encodeURIComponent(handle)}`
}

function resolveOptimizedCoverUrl(siteUrl: string, rawCover?: string | null): string | null {
  const cover = (rawCover || '').trim()
  if (!cover || cover.includes('default-book-cover')) return null

  // Resolve relative public path to absolute URL if needed
  const absoluteCover = cover.startsWith('/') ? `${siteUrl}${cover}` : cover
  if (!absoluteCover.startsWith('https://')) return null

  // Inject compact thumbnail transforms on Cloudinary upload URLs for fast email loading
  if (
    absoluteCover.includes('res.cloudinary.com/') &&
    absoluteCover.includes('/image/upload/') &&
    !absoluteCover.includes('/image/upload/w_') &&
    !absoluteCover.includes('/image/upload/c_')
  ) {
    return absoluteCover.replace('/image/upload/', '/image/upload/w_120,h_176,c_fill,f_jpg,q_auto/')
  }

  return absoluteCover
}

function resolveCoverHtml(siteUrl: string, story: DigestStoryItem): string {
  const coverSrc = resolveOptimizedCoverUrl(siteUrl, story.cover)
  if (coverSrc) {
    return `<img src="${escapeHtml(coverSrc)}" alt="${escapeHtml(story.title)}" width="52" height="76" style="display: block; width: 52px; height: 76px; object-fit: cover; border-radius: 6px; border: 1px solid #e6e4de; background-color: #f3f1eb;" />`
  }

  const monogram = escapeHtml((story.title.trim()[0] || 'H').toUpperCase())
  return `<div style="width: 52px; height: 76px; border-radius: 6px; border: 1px solid #e2dfd7; background-color: #f4f2ec; color: #141414; font-family: Georgia, 'Times New Roman', serif; font-size: 20px; font-weight: bold; line-height: 76px; text-align: center;">${monogram}</div>`
}

function renderStorySectionHtml(
  title: string,
  stories: DigestStoryItem[],
  siteUrl: string
): string {
  if (!stories || stories.length === 0) return ''

  const rowsHtml = stories
    .map((story) => {
      const url = resolveStoryUrl(siteUrl, story)
      const metaParts = [
        `by ${escapeHtml(story.authorName || 'HatchPen Author')}`,
        story.genre ? escapeHtml(story.genre) : null,
        typeof story.chaptersCount === 'number' && story.chaptersCount > 0
          ? `${story.chaptersCount} ${story.chaptersCount === 1 ? 'chapter' : 'chapters'}`
          : null,
      ].filter(Boolean)

      const blurb = truncateText(story.synopsis, 105)

      return `
        <tr>
          <td style="padding: 10px 0; border-bottom: 1px solid #f0eee8;">
            <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
              <tr>
                <td width="64" valign="top" style="padding-right: 12px;">
                  <a href="${url}" style="text-decoration: none;">
                    ${resolveCoverHtml(siteUrl, story)}
                  </a>
                </td>
                <td valign="top">
                  <p style="margin: 0 0 2px 0; font-size: 15px; font-weight: 600; line-height: 1.35;">
                    <a href="${url}" style="color: #111111; text-decoration: none;">${escapeHtml(story.title)}</a>
                  </p>
                  <p style="margin: 0 0 4px 0; font-size: 12px; color: #666666; line-height: 1.4;">
                    ${metaParts.join(' &middot; ')}
                  </p>
                  ${
                    blurb
                      ? `<p style="margin: 0; font-size: 13px; color: #444444; line-height: 1.45;">${escapeHtml(blurb)}</p>`
                      : ''
                  }
                </td>
              </tr>
            </table>
          </td>
        </tr>
      `
    })
    .join('')

  return `
    <div style="margin: 24px 0 4px 0;">
      <p style="margin: 0 0 8px 0; font-size: 15px; font-weight: 700; color: #111111; border-bottom: 1px solid #e6e4de; padding-bottom: 6px;">
        ${escapeHtml(title)}
      </p>
      <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
        ${rowsHtml}
      </table>
    </div>
  `
}

function renderStorySectionText(
  title: string,
  stories: DigestStoryItem[],
  siteUrl: string
): string {
  if (!stories || stories.length === 0) return ''

  const lines = [title, '-'.repeat(title.length)]
  stories.forEach((story, index) => {
    const url = resolveStoryUrl(siteUrl, story)
    const ch =
      typeof story.chaptersCount === 'number' && story.chaptersCount > 0
        ? ` (${story.chaptersCount} ${story.chaptersCount === 1 ? 'ch' : 'chs'})`
        : ''
    const genre = story.genre ? ` · ${story.genre}` : ''
    lines.push(`${index + 1}. ${story.title} — by ${story.authorName || 'HatchPen Author'}${genre}${ch}`)
    const blurb = truncateText(story.synopsis, 105)
    if (blurb) lines.push(`   ${blurb}`)
    lines.push(`   ${url}`)
  })
  lines.push('')
  return lines.join('\n')
}

/**
 * Generates Ashmita Gosh's Friday reading email with story cover images and clean editorial layout.
 */
export function buildFridayDigestEmail(params: {
  recipientName?: string | null
  unsubscribeUrl: string
  dateLabel?: string
  sections: FridayDigestSections
  siteUrl?: string
}): { subject: string; html: string; text: string } {
  const siteUrl = (params.siteUrl || 'https://hatchpen.com').replace(/\/+$/, '')
  const cleanName = params.recipientName?.trim() || 'Reader'
  const greetingName = escapeHtml(cleanName)
  const subject = FRIDAY_DIGEST_SUBJECT

  const newVoicesHtml = renderStorySectionHtml('New Voices', params.sections.newVoices, siteUrl)
  const trendingHtml = renderStorySectionHtml('Trending', params.sections.trending, siteUrl)
  const bingeableHtml = renderStorySectionHtml('Bingeable', params.sections.bingeable, siteUrl)

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin: 0; padding: 24px 16px; background-color: #ffffff; color: #1a1a1a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 15px; line-height: 1.6; -webkit-font-smoothing: antialiased;">
  <div style="max-width: 580px; margin: 0 auto;">
    <p style="margin: 0 0 12px 0;">Hi ${greetingName},</p>
    <p style="margin: 0 0 14px 0; color: #222222;">
      We put together a few stories across New Voices, Trending, and Bingeable for your weekend reading on HatchPen:
    </p>

    ${newVoicesHtml}
    ${trendingHtml}
    ${bingeableHtml}

    <p style="margin: 22px 0 24px 0;">
      <a href="${siteUrl}/discover" style="color: #0969da; font-weight: 600; text-decoration: underline;">
        Open HatchPen to start reading &rarr;
      </a>
    </p>

    <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid #e5e5e5; font-size: 14px; color: #333333;">
      <p style="margin: 0 0 4px 0; font-weight: 600; color: #111111;">Warm regards,</p>
      <p style="margin: 0; color: #333333;">${FRIDAY_DIGEST_SENDER_NAME}</p>
      <p style="margin: 2px 0 0 0; font-size: 12px; color: #777777;">
        <a href="${siteUrl}" style="color: #777777; text-decoration: underline;">hatchpen.com</a>
      </p>
    </div>

    <div style="margin-top: 24px; font-size: 11px; color: #888888; line-height: 1.5;">
      You are receiving this weekend reading note as a registered member on hatchpen.com.
      <a href="${escapeHtml(params.unsubscribeUrl)}" style="color: #666666; text-decoration: underline;">Unsubscribe</a>
      &middot;
      <a href="${siteUrl}/settings" style="color: #666666; text-decoration: underline;">Email settings</a>
    </div>
  </div>
</body>
</html>`

  const text = [
    `Hi ${cleanName},`,
    '',
    'We put together a few stories across New Voices, Trending, and Bingeable for your weekend reading on HatchPen:',
    '',
    renderStorySectionText('New Voices', params.sections.newVoices, siteUrl),
    renderStorySectionText('Trending', params.sections.trending, siteUrl),
    renderStorySectionText('Bingeable', params.sections.bingeable, siteUrl),
    `Start reading: ${siteUrl}/discover`,
    '',
    'Warm regards,',
    FRIDAY_DIGEST_SENDER_NAME,
    FRIDAY_DIGEST_SENDER_EMAIL,
    'https://hatchpen.com',
    '',
    `Unsubscribe: ${params.unsubscribeUrl}`,
    `Email settings: ${siteUrl}/settings`,
  ]
    .filter(Boolean)
    .join('\n')

  return { subject, html, text }
}
