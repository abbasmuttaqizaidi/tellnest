import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { evaluateStoryHealth, hasRealBookCover } from '../src/lib/storyHealth.ts'
import {
  executeCreateWriterWork,
  executeGetWriterWorkDetails,
  executeGetWriterWorks,
  executeSaveWriterWorkMetadata,
} from '../src/server/writer.ts'

test('Story Health Evaluator: detects custom cover vs default placeholder, synopsis, category, genre, and tags', () => {
  assert.equal(hasRealBookCover(null, false), false)
  assert.equal(hasRealBookCover('/default-book-cover.webp', false), false)
  assert.equal(hasRealBookCover('data:image/webp;base64,abc', false, 'data:image/webp;base64,abc'), false)
  assert.equal(hasRealBookCover('https://res.cloudinary.com/demo/image/upload/v1/cover.webp', true), true)

  const emptyHealth = evaluateStoryHealth({
    cover: '/default-book-cover.webp',
    hasCustomCover: false,
    synopsis: '',
    category: '',
    genre: '',
    tags: [],
  })
  assert.equal(emptyHealth.completedCount, 0)
  assert.equal(emptyHealth.totalCount, 5)
  assert.equal(emptyHealth.isComplete, false)
  assert.deepEqual(emptyHealth.missingLabels, [
    'Cover Photo',
    'Synopsis',
    'Category',
    'Genre',
    'Thematic Tags',
  ])

  const shortSynopsisHealth = evaluateStoryHealth({
    cover: 'https://res.cloudinary.com/demo/image/upload/cover.webp',
    hasCustomCover: true,
    synopsis: 'Too short blurb.',
    category: 'Novels',
    genre: 'Mystery',
    tags: ['Slow-Burn'],
  })
  assert.equal(shortSynopsisHealth.completedCount, 4)
  assert.equal(shortSynopsisHealth.isComplete, false)
  assert.equal(shortSynopsisHealth.synopsisWordCount, 3)
  assert.deepEqual(shortSynopsisHealth.missingLabels, ['Synopsis'])

  const completeHealth = evaluateStoryHealth({
    cover: 'https://res.cloudinary.com/demo/image/upload/cover.webp',
    hasCustomCover: true,
    synopsis:
      'An archival mystery set in coastal Cornwall where a young restorer uncovers a bundle of unposted letters hidden inside an abandoned stone lighthouse tower, forcing her to piece together a century-old maritime disappearance before fierce winter storms erase the last surviving records from the parish vault and silence the truth forever.',
    category: 'Novels',
    genre: 'Mystery',
    tags: ['Slow-Burn'],
  })
  assert.equal(completeHealth.completedCount, 5)
  assert.equal(completeHealth.isComplete, true)
  assert.ok(completeHealth.synopsisWordCount >= 50)
  assert.deepEqual(completeHealth.missingLabels, [])
})

test('Default Taxonomy Null Invariant: executeCreateWriterWork leaves category_id null, genres empty, and tags empty when omitted', async () => {
  let insertedWork = null
  let insertedGenres = 0
  let insertedTags = 0

  const mockAdmin = {
    from: (table) => {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: 'prof-1', clerk_user_id: 'user_abc' },
                error: null,
              }),
            }),
          }),
        }
      }
      if (table === 'works') {
        return {
          insert: (payload) => {
            insertedWork = payload
            return {
              select: () => ({
                single: async () => ({
                  data: { id: 'work-new-1', slug: payload.slug, title: payload.title },
                  error: null,
                }),
              }),
            }
          },
        }
      }
      if (table === 'work_genres') {
        return {
          insert: async () => {
            insertedGenres++
            return { error: null }
          },
        }
      }
      if (table === 'work_tags') {
        return {
          insert: async () => {
            insertedTags++
            return { error: null }
          },
        }
      }
      return {
        insert: () => ({
          select: () => ({
            single: async () => ({ data: { id: 'row-1' }, error: null }),
          }),
        }),
      }
    },
  }

  const res = await executeCreateWriterWork(
    {
      clerkUserId: 'user_abc',
      title: 'Untitled New Book',
      includeInitialAct: false,
    },
    {
      admin: mockAdmin,
      getAuthState: async () => ({ userId: 'user_abc' }),
    }
  )

  assert.equal(res.success, true)
  assert.equal(insertedWork.category_id, null)
  assert.equal(insertedWork.cover_image_path, null)
  assert.equal(insertedWork.description, null)
  assert.equal(insertedGenres, 0)
  assert.equal(insertedTags, 0)
})

test('Default Taxonomy Null Invariant: executeGetWriterWorkDetails & executeGetWriterWorks do not fabricate category, genre, or tags', async () => {
  const workRow = {
    id: 'work-1',
    title: 'Blank Slate',
    slug: 'blank-slate',
    description: null,
    cover_image_path: null,
    status: 'ongoing',
    visibility: 'draft',
    publication_status: 'draft',
    language: 'English',
    word_count: 0,
    chapter_count: 0,
    view_count: 0,
    impression_count: 0,
    save_count: 0,
    like_count: 0,
    category: null,
    work_genres: [],
    work_tags: [],
    author: { id: 'prof-1', clerk_user_id: 'user_abc', display_name: 'Author', username: 'author1' },
    chapters: [],
  }

  const mockAdmin = {
    from: (table) => {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { id: 'prof-1', clerk_user_id: 'user_abc' }, error: null }),
            }),
          }),
        }
      }
      if (table === 'works') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: workRow, error: null }),
              order: async () => ({ data: [workRow], error: null }),
            }),
            or: () => ({
              maybeSingle: async () => ({ data: workRow, error: null }),
            }),
          }),
        }
      }
      if (table === 'acts' || table === 'chapters') {
        return {
          select: () => ({
            eq: () => ({
              order: async () => ({ data: [], error: null }),
            }),
          }),
        }
      }
      return {
        select: () => ({
          eq: () => ({
            in: async () => ({ data: [], error: null }),
          }),
          in: () => ({
            eq: async () => ({ data: [], error: null }),
          }),
        }),
      }
    },
  }

  const listRes = await executeGetWriterWorks('user_abc', { createAdminClient: () => mockAdmin })
  assert.equal(listRes.works[0].category, '')
  assert.equal(listRes.works[0].genre, '')
  assert.deepEqual(listRes.works[0].tags, [])
  assert.equal(listRes.works[0].hasCustomCover, false)

  const detailRes = await executeGetWriterWorkDetails({ workId: 'blank-slate' }, { createAdminClient: () => mockAdmin })
  assert.equal(detailRes.category, '')
  assert.equal(detailRes.genre, '')
  assert.deepEqual(detailRes.tags, [])
  assert.equal(detailRes.hasCustomCover, false)
})

test('Story Health Metadata Update: executeSaveWriterWorkMetadata allows clearing category and genre back to null/empty', async () => {
  const existingWork = {
    id: '11111111-1111-4111-8111-111111111111',
    author_id: 'prof-1',
    title: 'My Story',
    slug: 'my-story',
    description: 'Synopsis',
    cover_image_path: null,
    language: 'English',
    status: 'ongoing',
    visibility: 'draft',
    publication_status: 'draft',
    content_rating: 'general',
    content_warning_required: false,
    category_id: 'cat-1',
  }

  let deletedWorkGenres = false
  let updatedWorkPayload = null

  const mockAdmin = {
    from: (table) => {
      if (table === 'works') {
        return {
          select: () => ({
            eq: () => ({ maybeSingle: async () => ({ data: existingWork, error: null }) }),
          }),
          update: (payload) => {
            updatedWorkPayload = payload
            return {
              eq: () => ({
                select: () => ({
                  single: async () => ({ data: { ...existingWork, ...payload }, error: null }),
                }),
              }),
            }
          },
        }
      }
      if (table === 'work_genres') {
        return {
          delete: () => ({
            eq: async () => {
              deletedWorkGenres = true
              return { error: null }
            },
          }),
        }
      }
      if (table === 'work_tags') {
        return {
          delete: () => ({
            eq: async () => ({ error: null }),
          }),
        }
      }
      return {
        select: () => ({
          eq: () => ({
            in: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
          }),
        }),
      }
    },
  }

  const res = await executeSaveWriterWorkMetadata(
    {
      workId: existingWork.id,
      title: 'My Story',
      categoryName: '',
      genreName: '',
      tags: [],
    },
    mockAdmin
  )

  assert.equal(res.success, true)
  assert.equal(updatedWorkPayload.category_id, null)
  assert.equal(deletedWorkGenres, true)
  assert.equal(res.category, '')
  assert.equal(res.genre, '')
  assert.deepEqual(res.tags, [])
})

test('Story Health UI Wiring: write.new defaults empty taxonomy/tags and write.manage renders Story Health checklist', () => {
  const newWorkSrc = fs.readFileSync(path.resolve('src/routes/write.new.tsx'), 'utf8')
  assert.ok(
    newWorkSrc.includes("const [category, setCategory] = useState('')") &&
      newWorkSrc.includes("const [genre, setGenre] = useState('')") &&
      newWorkSrc.includes('const [selectedTags, setSelectedTags] = useState<string[]>([])'),
    'write.new must initialize category, genre, and selectedTags as empty by default'
  )

  const manageSrc = fs.readFileSync(path.resolve('src/routes/write.manage.$workId.tsx'), 'utf8')
  assert.ok(
    manageSrc.includes('evaluateStoryHealth') &&
      manageSrc.includes('Story Health') &&
      manageSrc.includes('strokeDasharray={circumference}'),
    'write.manage must evaluate and render circular Story Health pill beside Promote button'
  )

  const writeIndexSrc = fs.readFileSync(path.resolve('src/routes/write.index.tsx'), 'utf8')
  assert.ok(
    writeIndexSrc.includes('evaluateStoryHealth') && writeIndexSrc.includes('Health {health.completedCount}/{health.totalCount}'),
    'write.index must display compact Story Health indicator on each story card'
  )
  assert.ok(
    writeIndexSrc.includes('getIncompleteHealthWorks') &&
      writeIndexSrc.includes('Reach 100% to appear in keyword search'),
    'write.index must display Studio-only incomplete Story Health banner when any work is below 100%'
  )

  const headerSrc = fs.readFileSync(path.resolve('src/components/Header.tsx'), 'utf8')
  assert.ok(
    headerSrc.includes('incompleteHealthCount') &&
      headerSrc.includes('incomplete Story Health'),
    'Header Studio button must show incomplete Story Health count badge when user has incomplete works'
  )
})

test('Mandatory Taxonomy Enforcement: write.new, write.manage, and RPC validators require Category and Primary Genre', () => {
  const newWorkSrc = fs.readFileSync(path.resolve('src/routes/write.new.tsx'), 'utf8')
  assert.ok(
    newWorkSrc.includes("if (!category.trim())") &&
      newWorkSrc.includes("if (!genre.trim())") &&
      newWorkSrc.includes("if (!description.trim())") &&
      newWorkSrc.includes("Select category (required)...") &&
      newWorkSrc.includes("Select genre (required)...") &&
      newWorkSrc.includes('disabled={!title.trim() || !category.trim() || !genre.trim() || !description.trim() || isSubmitting}'),
    'write.new must require category, primary genre, and synopsis before submitting'
  )

  const manageSrc = fs.readFileSync(path.resolve('src/routes/write.manage.$workId.tsx'), 'utf8')
  assert.ok(
    manageSrc.includes("if (!editCategory.trim())") &&
      manageSrc.includes("if (!editGenre.trim())") &&
      manageSrc.includes("Select category (required)...") &&
      manageSrc.includes("Select genre (required)...") &&
      manageSrc.includes('disabled={!editTitle.trim() || !editCategory.trim() || !editGenre.trim() || isSavingMetadata}'),
    'write.manage Edit Manuscript Details must require category and primary genre before saving'
  )

  const writerServerSrc = fs.readFileSync(path.resolve('src/server/writer.ts'), 'utf8')
  assert.ok(
    writerServerSrc.includes("if (!params.categoryName?.trim()) throw new Error('Category is required')") &&
      writerServerSrc.includes("if (!params.genreName?.trim()) throw new Error('Primary genre is required')"),
    'createWriterWorkServerFn and updateWriterWorkMetadataServerFn validators must enforce categoryName and genreName'
  )
})

test('Story Health Dropdown: conditional icon-only colors and click-to-scroll sections', () => {
  const manageSrc = fs.readFileSync(path.resolve('src/routes/write.manage.$workId.tsx'), 'utf8')
  assert.ok(
    manageSrc.includes('CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"') &&
      manageSrc.includes('Plus className="h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-amber-400"'),
    'Story Health dropdown must color only the status icon conditionally'
  )
  assert.ok(
    !manageSrc.includes('bg-emerald-500/5 text-emerald-700') &&
      !manageSrc.includes('bg-amber-500/10 hover:bg-amber-500/20 text-amber-800'),
    'Story Health dropdown rows must not tint the whole row background or text'
  )
  assert.ok(
    manageSrc.includes('openEditStoryModal(check.key)') &&
      manageSrc.includes('editSectionRefs.current.synopsis') &&
      manageSrc.includes('editSectionRefs.current.category') &&
      manageSrc.includes('editSectionRefs.current.genre') &&
      manageSrc.includes('editSectionRefs.current.tags') &&
      manageSrc.includes('editSectionRefs.current.cover') &&
      manageSrc.includes("target.scrollIntoView({ behavior: 'smooth', block: 'center' })"),
    'Clicking any Story Health dropdown item must open Edit Details modal and scroll to that exact section'
  )
})
