/**
 * Shared client-side story and writer-contest status cache,
 * invalidated whenever an author or administrator updates publication state, chapters, or contest entries.
 */

const clientStoryCache = new Map<string, { work: any; loreBible?: any; timestamp: number }>()
export const CLIENT_STORY_CACHE_TTL_MS = 300_000 // 5 minutes in-memory client cache

export function getCachedClientStory(idOrSlug: string) {
  const cleanId = (idOrSlug || '').trim().toLowerCase()
  if (!cleanId) return null
  const cached = clientStoryCache.get(cleanId)
  if (!cached) return null
  if (Date.now() - cached.timestamp >= CLIENT_STORY_CACHE_TTL_MS) {
    clientStoryCache.delete(cleanId)
    return null
  }
  return cached
}

export function setCachedClientStory(
  keys: Array<string | null | undefined>,
  payload: { work: any; loreBible?: any }
) {
  const entry = {
    work: payload.work,
    loreBible: payload.loreBible || null,
    timestamp: Date.now(),
  }
  for (const rawKey of keys) {
    const k = (rawKey || '').trim().toLowerCase()
    if (k) clientStoryCache.set(k, entry)
  }
}

export const WRITER_CONTEST_STATUS_CACHE_TTL_MS = 60_000 // 60 seconds in-memory client cache
let writerContestStatusCache: { userId: string; data: any; timestamp: number } | null = null
let inFlightContestStatusFetch: { userId: string; promise: Promise<any> } | null = null

export function getCachedWriterContestStatus(userId: string) {
  const cleanUserId = (userId || '').trim()
  if (!cleanUserId || !writerContestStatusCache) return null
  if (writerContestStatusCache.userId !== cleanUserId) {
    writerContestStatusCache = null
    return null
  }
  if (Date.now() - writerContestStatusCache.timestamp >= WRITER_CONTEST_STATUS_CACHE_TTL_MS) {
    writerContestStatusCache = null
    return null
  }
  return writerContestStatusCache.data
}

export function setCachedWriterContestStatus(userId: string, data: any) {
  const cleanUserId = (userId || '').trim()
  if (!cleanUserId) return
  writerContestStatusCache = { userId: cleanUserId, data, timestamp: Date.now() }
}

export function clearWriterContestStatusCache() {
  writerContestStatusCache = null
  inFlightContestStatusFetch = null
}

/**
 * Returns cached writer contest eligibility/entry status or deduplicates concurrent fetches
 * across Home, /write, and /writing-contests for 60 seconds.
 */
export async function getOrFetchWriterContestStatus<T>(
  userId: string,
  fetcher: () => Promise<T>,
  options: { forceRefresh?: boolean } = {}
): Promise<T> {
  const cleanUserId = (userId || '').trim()
  if (!options.forceRefresh) {
    const cached = getCachedWriterContestStatus(cleanUserId)
    if (cached) return cached as T
    if (inFlightContestStatusFetch && inFlightContestStatusFetch.userId === cleanUserId) {
      return inFlightContestStatusFetch.promise as Promise<T>
    }
  } else {
    clearWriterContestStatusCache()
  }

  const promise = fetcher()
    .then((res) => {
      if (cleanUserId && res) {
        setCachedWriterContestStatus(cleanUserId, res)
      }
      return res
    })
    .finally(() => {
      if (inFlightContestStatusFetch?.userId === cleanUserId) {
        inFlightContestStatusFetch = null
      }
    })

  if (cleanUserId) {
    inFlightContestStatusFetch = { userId: cleanUserId, promise }
  }
  return promise
}

export function clearClientStoryCache(idOrSlug?: string) {
  clearWriterContestStatusCache()
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('hatchpen:story-updated'))
  }
  if (!idOrSlug) {
    clientStoryCache.clear()
    return
  }
  const clean = idOrSlug.trim().toLowerCase()
  for (const [key, entry] of clientStoryCache.entries()) {
    const entryId = entry.work?.id ? String(entry.work.id).toLowerCase() : null
    const entrySlug = entry.work?.slug ? String(entry.work.slug).toLowerCase() : null
    if (key === clean || entryId === clean || entrySlug === clean) {
      clientStoryCache.delete(key)
    }
  }
}
