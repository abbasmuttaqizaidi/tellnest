export interface StoryHealthInput {
  cover?: string | null
  hasCustomCover?: boolean
  synopsis?: string | null
  description?: string | null
  fullDescription?: string | null
  category?: string | null
  genre?: string | null
  tags?: Array<string | null | undefined> | null
}

export interface StoryHealthCheck {
  key: 'cover' | 'synopsis' | 'category' | 'genre' | 'tags'
  label: string
  missingLabel: string
  completed: boolean
}

export interface StoryHealthResult {
  completedCount: number
  totalCount: number
  percentage: number
  isComplete: boolean
  checks: StoryHealthCheck[]
  missingLabels: string[]
}

/**
 * Detects reliably whether the user added a custom cover photo vs relying on the placeholder default cover.
 */
export function hasRealBookCover(
  cover?: string | null,
  hasCustomCover?: boolean,
  defaultCoverAsset?: string
): boolean {
  if (typeof hasCustomCover === 'boolean') {
    if (!hasCustomCover && (!cover || cover === defaultCoverAsset || String(cover).includes('default-book-cover'))) {
      return false
    }
    if (hasCustomCover && Boolean(cover?.trim()) && !String(cover).includes('default-book-cover')) {
      return true
    }
  }
  const clean = typeof cover === 'string' ? cover.trim() : ''
  if (!clean) return false
  if (defaultCoverAsset && clean === defaultCoverAsset) return false
  if (clean.includes('default-book-cover')) return false
  return true
}

/**
 * Evaluates current Story Health across Cover Photo, Synopsis/Overview, Category, Genre, and Thematic Tags.
 */
export function evaluateStoryHealth(
  story: StoryHealthInput | null | undefined,
  options?: { defaultCoverAsset?: string }
): StoryHealthResult {
  const hasCover = hasRealBookCover(
    story?.cover,
    story?.hasCustomCover,
    options?.defaultCoverAsset
  )
  const rawSynopsis = story?.synopsis ?? story?.description ?? story?.fullDescription ?? ''
  const hasSynopsis = Boolean(String(rawSynopsis).trim())
  const hasCategory = Boolean(String(story?.category ?? '').trim())
  const hasGenre = Boolean(String(story?.genre ?? '').trim())
  const hasTags =
    Array.isArray(story?.tags) &&
    story.tags.some((t) => Boolean(String(t ?? '').trim()))

  const checks: StoryHealthCheck[] = [
    { key: 'cover', label: 'Cover Photo', missingLabel: 'Add Cover', completed: hasCover },
    { key: 'synopsis', label: 'Synopsis', missingLabel: 'Add Synopsis', completed: hasSynopsis },
    { key: 'category', label: 'Category', missingLabel: 'Add Category', completed: hasCategory },
    { key: 'genre', label: 'Genre', missingLabel: 'Add Genre', completed: hasGenre },
    { key: 'tags', label: 'Thematic Tags', missingLabel: 'Add Tags', completed: hasTags },
  ]

  const completedCount = checks.filter((c) => c.completed).length
  const totalCount = checks.length
  const percentage = Math.round((completedCount / totalCount) * 100)
  const missingLabels = checks.filter((c) => !c.completed).map((c) => c.label)

  return {
    completedCount,
    totalCount,
    percentage,
    isComplete: completedCount === totalCount,
    checks,
    missingLabels,
  }
}
