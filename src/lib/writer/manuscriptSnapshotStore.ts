import { create } from 'zustand'

export interface ManuscriptMetadataSnapshot {
  workId: string
  title: string
  subtitle: string
  description: string
  category: string
  genre: string
  cover: string
  tags: string[]
  language: string
  status: 'Ongoing' | 'Completed'
  visibility: 'Public' | 'Unlisted' | 'Draft'
  isMature: boolean
  updatedAt: string
}

function normalizeStatus(status: unknown): 'Ongoing' | 'Completed' {
  return String(status || '').toLowerCase() === 'completed' ? 'Completed' : 'Ongoing'
}

function normalizeVisibility(visibility: unknown): 'Public' | 'Unlisted' | 'Draft' {
  const v = String(visibility || '').toLowerCase()
  if (v === 'public') return 'Public'
  if (v === 'unlisted') return 'Unlisted'
  return 'Draft'
}

function cloneSnapshot(snapshot: ManuscriptMetadataSnapshot): ManuscriptMetadataSnapshot {
  return {
    ...snapshot,
    tags: Array.isArray(snapshot.tags) ? [...snapshot.tags] : [],
  }
}

/**
 * Normalizes a persisted DB work record into a canonical, isolated snapshot.
 */
export function buildManuscriptSnapshot(
  work: any,
  defaultCoverUrl = ''
): ManuscriptMetadataSnapshot {
  const rawCover = typeof work?.cover === 'string' ? work.cover.trim() : ''
  const rawSynopsis = work?.synopsis ?? work?.description ?? work?.fullDescription ?? ''
  return {
    workId: String(work?.id || ''),
    title: String(work?.title || ''),
    subtitle: String(work?.subtitle || ''),
    description: String(rawSynopsis),
    category: String(work?.category || ''),
    genre: String(work?.genre || ''),
    cover: rawCover || defaultCoverUrl,
    tags: Array.isArray(work?.tags)
      ? work.tags.map((t: any) => String(t ?? '').trim()).filter(Boolean)
      : [],
    language: String(work?.language || 'English'),
    status: normalizeStatus(work?.status),
    visibility: normalizeVisibility(work?.visibility),
    isMature: Boolean(work?.isMature),
    updatedAt: String(work?.updatedAt || new Date().toISOString()),
  }
}

/**
 * Compares current edit form values against the last saved DB snapshot.
 */
export function areManuscriptSnapshotsEqual(
  a: Omit<ManuscriptMetadataSnapshot, 'workId' | 'updatedAt'> & { pendingFile?: File | null },
  b: Omit<ManuscriptMetadataSnapshot, 'workId' | 'updatedAt'>
): boolean {
  if (a.pendingFile) return false
  if (a.title !== b.title) return false
  if (a.subtitle !== b.subtitle) return false
  if (a.description !== b.description) return false
  if (a.category !== b.category) return false
  if (a.genre !== b.genre) return false
  if (a.cover !== b.cover) return false
  if (a.language !== b.language) return false
  if (a.status !== b.status) return false
  if (a.visibility !== b.visibility) return false
  if (a.isMature !== b.isMature) return false
  if (a.tags.length !== b.tags.length) return false
  for (let i = 0; i < a.tags.length; i++) {
    if (a.tags[i] !== b.tags[i]) return false
  }
  return true
}

interface ManuscriptSnapshotStoreState {
  snapshotsByWorkId: Record<string, ManuscriptMetadataSnapshot>
  setWorkSnapshot: (workId: string, snapshot: ManuscriptMetadataSnapshot) => void
  patchWorkSnapshot: (
    workId: string,
    partial: Partial<Omit<ManuscriptMetadataSnapshot, 'workId'>>
  ) => void
  getWorkSnapshot: (workId: string) => ManuscriptMetadataSnapshot | null
  clearWorkSnapshot: (workId: string) => void
}

export const useManuscriptSnapshotStore = create<ManuscriptSnapshotStoreState>((set, get) => ({
  snapshotsByWorkId: {},

  setWorkSnapshot: (workId, snapshot) => {
    const cleanId = String(workId || '').trim()
    if (!cleanId) return
    const next = cloneSnapshot({ ...snapshot, workId: cleanId })
    set((state) => ({
      snapshotsByWorkId: {
        ...state.snapshotsByWorkId,
        [cleanId]: next,
      },
    }))
  },

  patchWorkSnapshot: (workId, partial) => {
    const cleanId = String(workId || '').trim()
    if (!cleanId) return
    set((state) => {
      const existing = state.snapshotsByWorkId[cleanId]
      if (!existing) return state
      const merged: ManuscriptMetadataSnapshot = cloneSnapshot({
        ...existing,
        ...partial,
        workId: cleanId,
        tags: partial.tags !== undefined ? [...partial.tags] : [...existing.tags],
        updatedAt: new Date().toISOString(),
      })
      return {
        snapshotsByWorkId: {
          ...state.snapshotsByWorkId,
          [cleanId]: merged,
        },
      }
    })
  },

  getWorkSnapshot: (workId) => {
    const cleanId = String(workId || '').trim()
    if (!cleanId) return null
    const found = get().snapshotsByWorkId[cleanId]
    return found ? cloneSnapshot(found) : null
  },

  clearWorkSnapshot: (workId) => {
    const cleanId = String(workId || '').trim()
    if (!cleanId) return
    set((state) => {
      if (!(cleanId in state.snapshotsByWorkId)) return state
      const next = { ...state.snapshotsByWorkId }
      delete next[cleanId]
      return { snapshotsByWorkId: next }
    })
  },
}))
