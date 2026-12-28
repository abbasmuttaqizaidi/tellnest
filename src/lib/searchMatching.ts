import { evaluateStoryHealth } from './storyHealth.ts'

export interface SearchableStoryLike {
  title?: string | null
  subtitle?: string | null
  synopsis?: string | null
  description?: string | null
  fullDescription?: string | null
  cover?: string | null
  hasCustomCover?: boolean
  category?: string | null
  categorySlug?: string | null
  genre?: string | null
  genreSlug?: string | null
  genres?: Array<string | { name?: string | null; slug?: string | null }> | null
  tags?: string[] | null
  viewCount?: string | number | null
  totalReads?: string | number | null
  author?: {
    name?: string | null
    handle?: string | null
    username?: string | null
  } | null
}

const SIGNATURE_BRAND_TITLES = ['season we fell', 'pleasure after dark', 'apartment 407']

/**
 * Normalizes text for accent-insensitive, hyphen-tolerant substring search.
 */
export function normalizeSearchText(value: string | null | undefined): string {
  if (!value) return ''
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2010-\u2015\u2212-]/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function cleanQueryString(query: string): string {
  return (query || '').replace(/["'“”]/g, '').trim()
}

function isBrandQueryText(lowerRawQuery: string): boolean {
  return (
    lowerRawQuery === 'hatchpen' ||
    lowerRawQuery === 'hatch pen' ||
    lowerRawQuery.startsWith('hatchpen') ||
    lowerRawQuery.startsWith('hatch pen')
  )
}

function buildQueryVariants(cleanQuery: string): string[] {
  const lower = cleanQuery.toLowerCase()
  const norm = normalizeSearchText(cleanQuery)
  const tagStripped = normalizeSearchText(cleanQuery.replace(/^#+/, ''))
  const variants = new Set<string>()

  if (norm) variants.add(norm)
  if (tagStripped && tagStripped.length >= 2) variants.add(tagStripped)
  if (lower.includes('parameter')) variants.add(normalizeSearchText(lower.replace(/parameter/g, 'perimeter')))
  if (lower.includes('perimeter')) variants.add(normalizeSearchText(lower.replace(/perimeter/g, 'parameter')))

  return Array.from(variants).filter((v) => v.length >= 2)
}

function extractGenreStrings(story: SearchableStoryLike): string[] {
  const out: string[] = []
  if (story.genre) out.push(story.genre)
  if (story.genreSlug) out.push(story.genreSlug)
  if (Array.isArray(story.genres)) {
    for (const g of story.genres) {
      if (typeof g === 'string') {
        if (g) out.push(g)
      } else if (g) {
        if (g.name) out.push(g.name)
        if (g.slug) out.push(g.slug)
      }
    }
  }
  return out
}

export function extractSearchWords(value: string | null | undefined): string[] {
  const norm = normalizeSearchText(value)
  if (!norm) return []
  return norm.match(/[\p{L}\p{M}\p{N}]+/gu) || []
}

/**
 * Matches an author profile query. Up to 3 characters: exact whole-word match only.
 */
export function matchesAuthorSearchQuery(
  author: { displayName?: string | null; name?: string | null; username?: string | null; handle?: string | null; bio?: string | null },
  query: string
): boolean {
  const clean = cleanQueryString(query)
  if (clean.length < 2) return false
  const normQuery = normalizeSearchText(clean)
  if (!normQuery) return false

  const fields = [author.displayName, author.name, author.username, author.handle, author.bio]
  if (clean.length <= 3) {
    const words = fields.flatMap((f) => extractSearchWords(f))
    return words.includes(normQuery)
  }
  return fields.some((f) => normalizeSearchText(f).includes(normQuery))
}

function matchesAnyVariant(
  fieldValues: Array<string | null | undefined>,
  variants: string[],
  exactWordOnly: boolean
): boolean {
  if (exactWordOnly) {
    const allWords = fieldValues.flatMap((f) => extractSearchWords(f))
    if (allWords.length === 0) return false
    return variants.some((v) => allWords.includes(v))
  }

  const normalizedFields = fieldValues.map((f) => normalizeSearchText(f)).filter(Boolean)
  if (normalizedFields.length === 0) return false
  return variants.some((v) => normalizedFields.some((field) => field.includes(v)))
}

/**
 * Scores how well a story matches a search query across broad fields:
 * title > author > tags/hashtags > genres > category > subtitle/synopsis/description.
 * Up to 3 characters: enforces exact whole-word matching (no noisy mid-word substrings).
 * 4+ characters: allows substring matching across broad fields.
 * Returns 0 when the story does not match.
 */
export function scoreStorySearchMatch(story: SearchableStoryLike, query: string): number {
  const clean = cleanQueryString(query)
  if (!clean) return 0

  const effectiveLength = clean.replace(/^#+/, '').trim().length
  if (effectiveLength < 2) return 0

  const exactWordOnly = effectiveLength <= 3
  const lowerRaw = clean.toLowerCase()
  const variants = buildQueryVariants(clean)
  if (variants.length === 0) return 0

  let score = 0
  const normTitle = normalizeSearchText(story.title)

  if (isBrandQueryText(lowerRaw) && SIGNATURE_BRAND_TITLES.some((sig) => normTitle.includes(sig) || sig.includes(normTitle))) {
    score += 120
  }

  if (matchesAnyVariant([story.title], variants, exactWordOnly)) {
    score += 100
    if (variants.some((v) => normTitle.startsWith(v))) {
      score += 20
    }
  }

  if (matchesAnyVariant([story.author?.name, story.author?.handle, story.author?.username], variants, exactWordOnly)) {
    score += 70
  }

  if (Array.isArray(story.tags) && story.tags.length > 0 && matchesAnyVariant(story.tags, variants, exactWordOnly)) {
    score += 60
  }

  const genreFields = extractGenreStrings(story)
  if (genreFields.length > 0 && matchesAnyVariant(genreFields, variants, exactWordOnly)) {
    score += 50
  }

  if (matchesAnyVariant([story.category, story.categorySlug], variants, exactWordOnly)) {
    score += 35
  }

  if (matchesAnyVariant([story.subtitle, story.synopsis, story.description, story.fullDescription], variants, exactWordOnly)) {
    score += 20
  }

  if (score > 0) return score

  // Multi-word fallback: all query tokens must appear somewhere across combined fields
  const primaryNorm = variants[0]
  const tokens = primaryNorm.split(' ').filter((t) => t.length >= 2)
  if (tokens.length > 1) {
    const combinedRaw = [
      story.title,
      story.subtitle,
      story.author?.name,
      story.author?.handle,
      story.author?.username,
      ...(Array.isArray(story.tags) ? story.tags : []),
      ...genreFields,
      story.category,
      story.categorySlug,
      story.synopsis,
      story.description,
      story.fullDescription,
    ]
      .filter(Boolean)
      .join(' ')

    const combinedNorm = normalizeSearchText(combinedRaw)
    const combinedWords = extractSearchWords(combinedRaw)
    const allMatch = tokens.every((token) =>
      token.length <= 3 ? combinedWords.includes(token) : combinedNorm.includes(token)
    )
    if (allMatch) {
      return 15
    }
  }

  return 0
}

export function isExactStoryTitleMatch(
  title: string | null | undefined,
  query: string
): boolean {
  const cleanTitle = String(title ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
  const cleanQuery = cleanQueryString(query).replace(/\s+/g, ' ').toLowerCase()
  if (!cleanTitle || !cleanQuery) return false
  return cleanTitle === cleanQuery
}

/**
 * Word-based search only surfaces stories with 100% Story Health,
 * UNLESS the user entered the story's exact full title.
 */
export function passesSearchHealthOrExactTitle(
  story: SearchableStoryLike,
  query: string
): boolean {
  if (isExactStoryTitleMatch(story.title, query)) {
    return true
  }

  const health = evaluateStoryHealth({
    cover: story.cover,
    hasCustomCover: story.hasCustomCover,
    synopsis: story.synopsis,
    description: story.description,
    fullDescription: story.fullDescription,
    category: story.category,
    genre: story.genre,
    tags: story.tags,
  })

  return health.isComplete
}

export function matchesBroadStoryQuery(story: SearchableStoryLike, query: string): boolean {
  return scoreStorySearchMatch(story, query) > 0
}

function parseNumericViews(value: string | number | null | undefined): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  if (!value) return 0
  const parsed = Number(String(value).replace(/[^0-9.]/g, ''))
  return Number.isFinite(parsed) ? parsed : 0
}

/**
 * Sorts stories by broad search relevance score first, then by view count descending.
 */
export function sortStoriesBySearchRelevance<T extends SearchableStoryLike>(stories: T[], query: string): T[] {
  return [...stories].sort((a, b) => {
    const scoreDiff = scoreStorySearchMatch(b, query) - scoreStorySearchMatch(a, query)
    if (scoreDiff !== 0) return scoreDiff
    const bViews = parseNumericViews(b.viewCount ?? b.totalReads)
    const aViews = parseNumericViews(a.viewCount ?? a.totalReads)
    return bViews - aViews
  })
}
