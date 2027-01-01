import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { executeSaveWriterWorkMetadata } from '../src/server/writer.ts'

test('Writer Manuscript Editing: executeSaveWriterWorkMetadata updates all metadata fields', async () => {
  const existingWork = {
    id: 'work-uuid-1234-5678-9012-345678901234',
    author_id: 'author-123',
    title: 'Original Title',
    slug: 'original-title-abcde',
    description: 'Original synopsis',
    cover_image_path: '/original-cover.webp',
    language: 'English',
    status: 'ongoing',
    visibility: 'draft',
    publication_status: 'draft',
    content_rating: 'general',
    content_warning_required: false,
    category_id: 'cat-1',
  }

  const updatedRecords = {
    works: [],
    deletedWorkGenres: [],
    insertedWorkGenres: [],
    deletedWorkTags: [],
    insertedWorkTags: [],
    insertedTags: [],
  }

  const mockAdmin = {
    from: (table) => {
      return {
        select: (cols) => {
          return {
            eq: (field, val) => ({
              maybeSingle: async () => {
                if (table === 'works') {
                  return { data: { ...existingWork }, error: null }
                }
                if (table === 'categories') {
                  return { data: { id: 'cat-sci-fi', name: 'Novels', slug: 'novels' }, error: null }
                }
                return { data: null, error: null }
              },
            }),
            ilike: (field, val) => ({
              maybeSingle: async () => {
                if (table === 'categories') {
                  return { data: { id: 'cat-novels', name: 'Novels' }, error: null }
                }
                if (table === 'genres') {
                  return { data: { id: 'genre-sci-fi', name: 'Science Fiction' }, error: null }
                }
                return { data: null, error: null }
              },
            }),
            or: (filterStr) => ({
              maybeSingle: async () => {
                if (table === 'tags') {
                  if (filterStr.includes('cyberpunk')) {
                    return { data: { id: 'tag-cyberpunk', name: 'Cyberpunk', slug: 'cyberpunk' }, error: null }
                  }
                  return { data: null, error: null }
                }
                return { data: null, error: null }
              },
            }),
          }
        },
        delete: () => ({
          eq: (field, val) => {
            if (table === 'work_genres') updatedRecords.deletedWorkGenres.push({ field, val })
            if (table === 'work_tags') updatedRecords.deletedWorkTags.push({ field, val })
            return Promise.resolve({ error: null })
          },
        }),
        insert: (payload) => {
          if (table === 'work_genres') updatedRecords.insertedWorkGenres.push(payload)
          if (table === 'work_tags') updatedRecords.insertedWorkTags.push(payload)
          if (table === 'tags') {
            updatedRecords.insertedTags.push(payload)
            return {
              select: () => ({
                maybeSingle: async () => ({ data: { id: 'tag-new-' + payload.slug, ...payload }, error: null }),
              }),
            }
          }
          return Promise.resolve({ error: null })
        },
        update: (payload) => ({
          eq: (field, val) => ({
            select: () => ({
              single: async () => {
                const merged = { ...existingWork, ...payload }
                updatedRecords.works.push(merged)
                return { data: merged, error: null }
              },
            }),
          }),
        }),
      }
    },
  }

  const result = await executeSaveWriterWorkMetadata(
    {
      workId: existingWork.id,
      title: 'New Futuristic Saga',
      subtitle: 'A thrilling chronicle of deep space',
      description: 'An updated epic synopsis of intergalactic survival.',
      categoryName: 'Novels',
      genreName: 'Science Fiction',
      cover: 'https://res.cloudinary.com/demo/image/upload/sample.webp',
      tags: ['Cyberpunk', 'Space-Opera'],
      language: 'English',
      status: 'Completed',
      visibility: 'Public',
      publicationStatus: 'Published',
      isMature: true,
    },
    mockAdmin
  )

  // 1. Verify result properties
  assert.strictEqual(result.success, true)
  assert.strictEqual(result.title, 'New Futuristic Saga')
  assert.strictEqual(result.subtitle, 'A thrilling chronicle of deep space')
  assert.strictEqual(result.description, 'An updated epic synopsis of intergalactic survival.')
  assert.strictEqual(result.status, 'Completed')
  assert.strictEqual(result.visibility, 'Public')
  assert.strictEqual(result.isMature, true)
  assert.strictEqual(result.cover, 'https://res.cloudinary.com/demo/image/upload/sample.webp')

  // 2. Verify work_genres junction was refreshed
  assert.ok(updatedRecords.deletedWorkGenres.length > 0, 'work_genres must be cleared before re-assigning')
  assert.ok(
    updatedRecords.insertedWorkGenres.some((g) => g.genre_id === 'genre-sci-fi'),
    'work_genres must have the new genre assigned'
  )

  // 3. Verify work_tags junction and missing tag insertion
  assert.ok(updatedRecords.deletedWorkTags.length > 0, 'work_tags must be cleared before re-assigning')
  assert.ok(
    updatedRecords.insertedTags.some((t) => t.slug === 'space-opera'),
    'New tag Space-Opera must be inserted into tags table'
  )
})

test('Writer Manuscript Editing: Validates required fields fail-closed', async () => {
  await assert.rejects(
    async () => {
      await executeSaveWriterWorkMetadata({
        workId: '',
        title: 'Valid Title',
      })
    },
    { message: /Work ID is required/ }
  )

  await assert.rejects(
    async () => {
      await executeSaveWriterWorkMetadata({
        workId: 'work-123',
        title: '   ',
      })
    },
    { message: /Manuscript title is required/ }
  )
})

test('Writer Manuscript Editing UI Invariants: write.manage and write.new', async () => {
  const manageFile = fs.readFileSync(
    path.resolve(process.cwd(), 'src/routes/write.manage.$workId.tsx'),
    'utf-8'
  )
  const newWorkFile = fs.readFileSync(
    path.resolve(process.cwd(), 'src/routes/write.new.tsx'),
    'utf-8'
  )
  const writerServerFile = fs.readFileSync(
    path.resolve(process.cwd(), 'src/server/writer.ts'),
    'utf-8'
  )

  // 1. Verify write.manage contains Edit Details button
  assert.ok(
    manageFile.includes('openEditStoryModal'),
    'write.manage must implement openEditStoryModal trigger'
  )
  assert.ok(
    manageFile.includes('Edit Details'),
    'write.manage must display Edit Details action button'
  )

  // 2. Verify write.manage contains comprehensive Edit Manuscript Details Modal
  assert.ok(
    manageFile.includes('Edit Manuscript Details'),
    'write.manage must feature Edit Manuscript Details modal title'
  )
  assert.ok(
    manageFile.includes('handleSaveStoryDetails'),
    'write.manage must handle form submission via handleSaveStoryDetails'
  )
  assert.ok(
    manageFile.includes('updateWriterWorkMetadataServerFn'),
    'write.manage must submit updates through updateWriterWorkMetadataServerFn'
  )

  // 3. Verify all manuscript creation fields are present in the edit modal:
  assert.ok(manageFile.includes('editTitle'), 'Modal must have editable title')
  assert.ok(manageFile.includes('editSubtitle'), 'Modal must have editable subtitle')
  assert.ok(manageFile.includes('editDescription'), 'Modal must have editable synopsis / description')
  assert.ok(manageFile.includes('editCategory'), 'Modal must have editable category')
  assert.ok(manageFile.includes('editGenre'), 'Modal must have editable primary genre')
  assert.ok(manageFile.includes('editTags'), 'Modal must have editable thematic tags')
  assert.ok(manageFile.includes('editCover'), 'Modal must have editable cover artwork')
  assert.ok(manageFile.includes('editLanguage'), 'Modal must have editable manuscript language')
  assert.ok(manageFile.includes('editStatus'), 'Modal must have editable serialization status')
  assert.ok(manageFile.includes('editVisibility'), 'Modal must have editable catalog visibility')
  assert.ok(manageFile.includes('editIsMature'), 'Modal must have editable mature rating flag')

  // 4. Verify hero card showcases category, genre, mature flag, and synopsis
  assert.ok(
    manageFile.includes('work.genre'),
    'Hero card must display work.genre pill'
  )
  assert.ok(
    manageFile.includes('18+ Mature'),
    'Hero card must display 18+ Mature badge when isMature is true'
  )
  assert.ok(
    manageFile.includes('work.synopsis || work.description'),
    'Hero card must display manuscript synopsis preview'
  )

  // 5. Verify write.new passes isMature to createWriterWorkServerFn
  assert.ok(
    newWorkFile.includes('isMature'),
    'write.new must include isMature in createWriterWorkServerFn payload'
  )

  // 6. Verify getWriterWorkDetailsServerFn in writer.ts queries work_genres and work_tags
  assert.ok(
    writerServerFile.includes('work_genres(genres(id, name, slug))'),
    'getWriterWorkDetailsServerFn must fetch work_genres from database'
  )
  assert.ok(
    writerServerFile.includes('work_tags(tags(id, name, slug))'),
    'getWriterWorkDetailsServerFn must fetch work_tags from database'
  )
})

test('Mobile Cover Removal & Bind Manuscript CTA Layout Invariants', () => {
  const uploadCode = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/CloudinaryImageUpload.tsx'),
    'utf-8'
  )
  const newWorkCode = fs.readFileSync(
    path.resolve(process.cwd(), 'src/routes/write.new.tsx'),
    'utf-8'
  )
  const manageCode = fs.readFileSync(
    path.resolve(process.cwd(), 'src/routes/write.manage.$workId.tsx'),
    'utf-8'
  )

  // 1. Desktop hover overlay must be hidden on mobile so touch buttons never get blocked
  assert.ok(
    uploadCode.includes('hidden sm:flex absolute inset-0'),
    'CloudinaryImageUpload hover overlay must be desktop-only (hidden sm:flex)'
  )
  assert.ok(
    uploadCode.includes('e.stopPropagation()'),
    'Mobile Remove button must stop propagation cleanly'
  )

  // 2. Cover Artwork <aside> must only stick on desktop (lg:sticky lg:top-20) so mobile layout never overlaps
  assert.ok(
    newWorkCode.includes('lg:sticky lg:top-20'),
    'write.new Cover Artwork aside must only use sticky positioning on lg+ screens'
  )
  assert.ok(
    !newWorkCode.includes('xl:col-span-4 sticky top-20'),
    'write.new Cover Artwork aside must NOT apply sticky top-20 on mobile viewports'
  )

  // 3. Default cover on write.new must not be removable; removing custom cover restores defaultBookCover and flushes pending upload; write.manage still clears editCover
  assert.ok(
    newWorkCode.includes('allowRemove={!isDefaultCover}') &&
      newWorkCode.includes('setCover(defaultBookCover)') &&
      newWorkCode.includes('deferUpload={true}') &&
      newWorkCode.includes('useBlocker') &&
      newWorkCode.includes('flushDraftState') &&
      !newWorkCode.includes('Cover Image URL'),
    'write.new must protect default cover from removal, defer Cloudinary upload until save, guard back navigation, and omit external Cover Image URL input'
  )
  assert.ok(
    manageCode.includes('setEditCover(defaultBookCover)') &&
      manageCode.includes('allowRemove={!(!editCover'),
    'write.manage onImageRemoved must restore defaultBookCover cleanly and hide Remove on default cover'
  )

  // 4. Bind Manuscript & Begin Chapter 1 button wraps cleanly on mobile without single-line truncation & Cancel Link is block w-full
  assert.ok(
    newWorkCode.includes('block w-full sm:w-auto shrink-0'),
    'Cancel Link wrapper must fill width cleanly on mobile'
  )
  assert.ok(
    newWorkCode.includes('whitespace-normal sm:whitespace-nowrap') &&
      newWorkCode.includes('<span>Bind Manuscript &amp; Begin Chapter 1</span>'),
    'Bind Manuscript button must allow clean mobile wrapping without truncation'
  )
})

test('Manuscript Snapshot Store: Reset preserves last-saved DB state without extra fetches and clones tags safely', async () => {
  const {
    useManuscriptSnapshotStore,
    buildManuscriptSnapshot,
    areManuscriptSnapshotsEqual,
  } = await import('../src/lib/writer/manuscriptSnapshotStore.ts')

  const draftSnap = buildManuscriptSnapshot(
    {
      id: 'work_draft_1',
      title: 'Midnight Ink',
      subtitle: 'Draft subtitle',
      synopsis: 'Long enough draft synopsis for story testing.',
      category: 'Fiction',
      genre: 'Mystery',
      cover: 'https://res.cloudinary.com/demo/image/upload/v1/cover1.webp',
      tags: ['Noir', 'Rain'],
      language: 'English',
      status: 'Ongoing',
      visibility: 'Draft',
      isMature: false,
    },
    '/default-cover.webp'
  )

  const pubSnap = buildManuscriptSnapshot(
    {
      id: 'work_pub_1',
      title: 'Solaris Echoes',
      synopsis: 'Published sci-fi synopsis.',
      category: 'Fiction',
      genre: 'Sci-Fi',
      tags: ['Space'],
      status: 'Completed',
      visibility: 'Public',
      isMature: true,
    },
    '/default-cover.webp'
  )

  useManuscriptSnapshotStore.getState().setWorkSnapshot('work_draft_1', draftSnap)
  useManuscriptSnapshotStore.getState().setWorkSnapshot('work_pub_1', pubSnap)

  // Cloning safety: mutating returned snapshot tags must not mutate store snapshot
  const fetchedDraft = useManuscriptSnapshotStore.getState().getWorkSnapshot('work_draft_1')
  assert.ok(fetchedDraft)
  fetchedDraft.tags.push('UnsavedTag')

  const cleanRefetch = useManuscriptSnapshotStore.getState().getWorkSnapshot('work_draft_1')
  assert.deepEqual(cleanRefetch?.tags, ['Noir', 'Rain'])

  // Published story stays isolated and uses default cover fallback cleanly
  const fetchedPub = useManuscriptSnapshotStore.getState().getWorkSnapshot('work_pub_1')
  assert.equal(fetchedPub?.title, 'Solaris Echoes')
  assert.equal(fetchedPub?.cover, '/default-cover.webp')
  assert.equal(fetchedPub?.visibility, 'Public')
  assert.equal(fetchedPub?.isMature, true)

  // Patching cover/status updates snapshot cleanly after secondary modal saves
  useManuscriptSnapshotStore.getState().patchWorkSnapshot('work_pub_1', {
    cover: 'https://res.cloudinary.com/demo/image/upload/v1/new-cover.webp',
    visibility: 'Unlisted',
  })
  const patchedPub = useManuscriptSnapshotStore.getState().getWorkSnapshot('work_pub_1')
  assert.equal(patchedPub?.cover, 'https://res.cloudinary.com/demo/image/upload/v1/new-cover.webp')
  assert.equal(patchedPub?.visibility, 'Unlisted')
  assert.equal(patchedPub?.title, 'Solaris Echoes')

  assert.equal(
    areManuscriptSnapshotsEqual(
      {
        title: patchedPub.title,
        subtitle: patchedPub.subtitle,
        description: patchedPub.description,
        category: patchedPub.category,
        genre: patchedPub.genre,
        cover: patchedPub.cover,
        tags: [...patchedPub.tags],
        language: patchedPub.language,
        status: patchedPub.status,
        visibility: patchedPub.visibility,
        isMature: patchedPub.isMature,
      },
      patchedPub
    ),
    true
  )
  assert.equal(
    areManuscriptSnapshotsEqual(
      {
        title: patchedPub.title,
        subtitle: patchedPub.subtitle,
        description: patchedPub.description,
        category: patchedPub.category,
        genre: patchedPub.genre,
        cover: 'blob:http://localhost:3000/temp',
        tags: [...patchedPub.tags],
        language: patchedPub.language,
        status: patchedPub.status,
        visibility: patchedPub.visibility,
        isMature: patchedPub.isMature,
      },
      patchedPub
    ),
    false
  )

  const newWorkSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/routes/write.new.tsx'), 'utf-8')
  const manageWorkSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/routes/write.manage.$workId.tsx'),
    'utf-8'
  )
  assert.ok(newWorkSrc.includes('Reset') && newWorkSrc.includes('flushDraftState'))
  assert.ok(
    manageWorkSrc.includes('handleResetEditDetails') &&
      manageWorkSrc.includes('useManuscriptSnapshotStore')
  )
})
