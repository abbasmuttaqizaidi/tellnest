/**
 * Shared client-side story cache used by `/works/$workId` and invalidated
 * whenever an author or administrator updates publication state, chapters, or metadata.
 */

const clientStoryCache = new Map<string, { work: any; loreBible?: any; timestamp: number }>()
export const CLIENT_STORY_CACHE_TTL_MS = 120_000 // 2 minutes in-memory client cache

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

export function clearClientStoryCache(idOrSlug?: string) {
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
