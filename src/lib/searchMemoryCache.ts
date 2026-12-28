import type { GlobalSearchResponse } from '../server/search'

interface CacheEntry {
  data: GlobalSearchResponse
  expiresAt: number
}

export const SEARCH_PAGE_SIZE = 20

const MAX_CACHE_ENTRIES = 120
const DEFAULT_TTL_MS = 20_000

/**
 * Pure in-memory RAM cache (never uses localStorage, sessionStorage, or IndexedDB).
 * Clears automatically when the tab or process restarts.
 */
const memoryStore = new Map<string, CacheEntry>()

export function makeSearchCacheKey(params: {
  type: 'stories' | 'author' | 'genre'
  query: string
  genreSlugs?: string[]
  page?: number
  limit?: number
}): string {
  const normQuery = (params.query || '').trim().toLowerCase()
  const normGenres = (params.genreSlugs || []).slice().sort().join(',')
  return `${params.type}|${normGenres}|${normQuery}|p${params.page || 1}|l${params.limit || 24}`
}

export function getSearchMemoryCache(key: string): GlobalSearchResponse | null {
  const entry = memoryStore.get(key)
  if (!entry) return null
  if (Date.now() > entry.expiresAt) {
    memoryStore.delete(key)
    return null
  }
  return entry.data
}

export function setSearchMemoryCache(
  key: string,
  data: GlobalSearchResponse,
  ttlMs: number = DEFAULT_TTL_MS
): void {
  if (memoryStore.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = memoryStore.keys().next().value
    if (oldestKey !== undefined) {
      memoryStore.delete(oldestKey)
    }
  }
  memoryStore.set(key, {
    data,
    expiresAt: Date.now() + ttlMs,
  })
}
