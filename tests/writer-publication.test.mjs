import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { executeWriterWorkPublication, executeSaveWriterChapter } from '../src/server/writer.ts'

test('Writer Publication: Rejects request with missing workId', async () => {
  await assert.rejects(
    async () => {
      // @ts-ignore
      await executeWriterWorkPublication({
        workId: '',
        publicationStatus: 'published',
        visibility: 'public',
      })
    },
    { message: /Work ID is required/ }
  )
})

test('Writer Publication: Rejects request with missing publicationStatus', async () => {
  await assert.rejects(
    async () => {
      // @ts-ignore
      await executeWriterWorkPublication({
        workId: 'test-work-id',
        visibility: 'public',
      })
    },
    { message: /Publication status is required/ }
  )
})

test('Writer Publication: Rejects request with missing visibility', async () => {
  await assert.rejects(
    async () => {
      // @ts-ignore
      await executeWriterWorkPublication({
        workId: 'test-work-id',
        publicationStatus: 'published',
      })
    },
    { message: /Visibility is required/ }
  )
})

test('Writer Publication: Rejects publication when manuscript has 0 published chapters', async () => {
  const mockAdmin = {
    from: (table) => {
      if (table === 'chapters') {
        return {
          select: () => ({
            eq: () => ({
              eq: async () => ({
                data: [], // No published chapters
                error: null,
              }),
            }),
          }),
        }
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { id: 'work-123', published_at: null, visibility: 'draft', publication_status: 'draft' },
              error: null,
            }),
          }),
        }),
      }
    },
  }

  await assert.rejects(
    async () => {
      await executeWriterWorkPublication(
        {
          workId: 'work-123',
          publicationStatus: 'published',
          visibility: 'public',
        },
        mockAdmin
      )
    },
    { message: /Cannot publish manuscript without at least 1 published chapter/ }
  )
})

test('Writer Publication: Promotes visibility from draft to public when publicationStatus is published', async () => {
  let updatedWorkPayload = null
  let updatedChapterPayload = null
  const mockAdmin = {
    from: (table) => {
      if (table === 'chapters') {
        return {
          select: () => ({
            eq: () => ({
              eq: async () => ({
                data: [{ id: 'ch-1', status: 'published' }],
                error: null,
              }),
            }),
          }),
          update: (payload) => {
            updatedChapterPayload = payload
            return {
              eq: () => ({
                eq: async () => ({ error: null }),
              }),
            }
          },
        }
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { id: 'work-123', published_at: null, visibility: 'draft', publication_status: 'draft' },
              error: null,
            }),
          }),
        }),
        update: (payload) => {
          updatedWorkPayload = payload
          return {
            eq: () => ({
              select: () => ({
                single: async () => ({
                  data: {
                    id: 'work-123',
                    publication_status: payload.publication_status,
                    visibility: payload.visibility,
                    status: payload.status || 'ongoing',
                    published_at: payload.published_at,
                  },
                  error: null,
                }),
              }),
            }),
          }
        },
      }
    },
  }

  const result = await executeWriterWorkPublication(
    {
      workId: 'work-123',
      publicationStatus: 'published',
      visibility: 'draft',
    },
    mockAdmin
  )

  assert.equal(result.success, true)
  assert.equal(result.publicationStatus, 'published')
  assert.equal(result.visibility, 'public')
  assert.ok(updatedWorkPayload.published_at)
  assert.equal(updatedWorkPayload.is_indexable, true)
  assert.equal(updatedWorkPayload.last_activity_type, 'work_metadata_updated')
  assert.ok(updatedChapterPayload, 'Chapters must be synchronized on work publication')
  assert.equal(updatedChapterPayload.is_indexable, true, 'Published chapters must become indexable')
})

test('Writer Publication: Conceals work when publicationStatus is set to draft', async () => {
  let updatedWorkPayload = null
  let updatedChapterPayload = null
  const mockAdmin = {
    from: (table) => {
      if (table === 'chapters') {
        return {
          update: (payload) => {
            updatedChapterPayload = payload
            return {
              eq: async () => ({ error: null }),
            }
          },
        }
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { id: 'work-123', published_at: '2026-10-20T10:00:00Z', visibility: 'public', publication_status: 'published' },
              error: null,
            }),
          }),
        }),
        update: (payload) => {
          updatedWorkPayload = payload
          return {
            eq: () => ({
              select: () => ({
                single: async () => ({
                  data: {
                    id: 'work-123',
                    publication_status: payload.publication_status,
                    visibility: payload.visibility,
                    status: 'ongoing',
                    published_at: '2026-10-20T10:00:00Z',
                  },
                  error: null,
                }),
              }),
            }),
          }
        },
      }
    },
  }

  const result = await executeWriterWorkPublication(
    {
      workId: 'work-123',
      publicationStatus: 'draft',
      visibility: 'draft',
    },
    mockAdmin
  )

  assert.equal(result.success, true)
  assert.equal(result.publicationStatus, 'draft')
  assert.equal(result.visibility, 'draft')
  assert.equal(updatedWorkPayload.is_indexable, false)
  assert.equal(updatedWorkPayload.last_activity_type, 'work_metadata_updated')
  assert.ok(updatedChapterPayload, 'Chapters must be updated when work is concealed')
  assert.equal(updatedChapterPayload.is_indexable, false, 'Chapters must become non-indexable when work is concealed')
})

test('Writer Publication UX: Publish Story enables when chapters exist, chapter pills clearly indicate chapter-only status, and Story Draft reminder shows', () => {
  const manageSrc = fs.readFileSync(path.resolve('src/routes/write.manage.$workId.tsx'), 'utf8')
  const writeIndexSrc = fs.readFileSync(path.resolve('src/routes/write.index.tsx'), 'utf8')

  assert.ok(manageSrc.includes('ensureFirstChapterPublishedIfNeeded'), 'write.manage must auto-publish Chapter 1 cleanly when publishing a 1-chapter draft manuscript')
  assert.ok(manageSrc.includes('disabled={isUpdatingPub || chapters.length === 0}'), 'Hero Publish Story button must only disable when 0 chapters exist')
  assert.ok(manageSrc.includes('Publish Story Now') && manageSrc.includes('your whole story is still Draft'), 'write.manage must display prominent Story Draft banner when chapters are live but story is Draft')
  assert.ok(
    manageSrc.includes("id: 'published', label: 'Ch. Published'") &&
      manageSrc.includes("id: 'draft', label: 'Ch. Draft'"),
    'Chapter status options must explicitly state Ch. Draft / Ch. Published'
  )
  assert.ok(
    manageSrc.includes('<DropdownSelect') &&
      manageSrc.includes('options={chapterStatusOptions}') &&
      manageSrc.includes("opt.id === 'published' && !isStoryPublished"),
    'write.manage must use standard DropdownSelect and disable Ch. Published option when full story is not published'
  )
  assert.ok(
    manageSrc.includes('if (nextStatus === \'published\' && !isStoryPublished)'),
    'write.manage handleToggleStatus must block publishing an individual chapter while story is unpublished'
  )
  const editorSrc = fs.readFileSync(path.resolve('src/routes/write.editor.$workId.$chapterId.tsx'), 'utf8')
  assert.ok(
    editorSrc.includes('if (!isManuscriptPublished)') && editorSrc.includes('publishChapterId: String(activeChapterId)'),
    'write.editor must block standalone single-chapter publish when manuscript is unpublished and pass publishChapterId when publishing both'
  )
  assert.ok(writeIndexSrc.includes('Ch. Ready • Publish Story'), '/write cards must distinguish chapter-ready Draft stories clearly')

  const dropdownSrc = fs.readFileSync(path.resolve('src/design-system/DropdownSelect.tsx'), 'utf8')
  assert.ok(
    dropdownSrc.includes('createPortal') && dropdownSrc.includes("xs: 'px-2.5 py-1 text-xs rounded-md'"),
    'Standard DropdownSelect must support compact xs sizing and portal rendering for chapter cards'
  )
})

function buildChapterMockAdmin({ workPubStatus = 'draft', chapterStatus = 'draft', workVisibility = 'draft' } = {}) {
  const workUuid = '11111111-1111-4111-8111-111111111111'
  const chapterUuid = '22222222-2222-4222-8222-222222222222'
  let capturedChapterUpdate = null

  const admin = {
    from: (table) => {
      if (table === 'contest_entries') {
        return {
          select: () => ({
            eq: () => ({
              in: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
          }),
        }
      }
      if (table === 'works') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: workUuid,
                  slug: 'test-work',
                  title: 'Test Work',
                  publication_status: workPubStatus,
                  visibility: workVisibility,
                  is_indexable: workPubStatus === 'published' && workVisibility === 'public',
                },
                error: null,
              }),
            }),
          }),
          update: () => ({
            eq: () => ({
              select: () => ({
                single: async () => ({
                  data: {
                    id: workUuid,
                    slug: 'test-work',
                    publication_status: 'published',
                    visibility: 'public',
                    status: 'ongoing',
                    published_at: new Date().toISOString(),
                  },
                  error: null,
                }),
              }),
              then: (resolve) => resolve({ error: null }),
            }),
          }),
        }
      }
      if (table === 'chapters') {
        return {
          select: (cols) => {
            if (cols === 'word_count, reading_time_minutes, status') {
              return {
                eq: async () => ({
                  data: [{ word_count: 100, reading_time_minutes: 1, status: capturedChapterUpdate?.status || chapterStatus }],
                  error: null,
                }),
              }
            }
            return {
              eq: (col1, val1) => {
                // Single-column eq().maybeSingle() for existing chapter status check
                return {
                  maybeSingle: async () => ({
                    data: { id: chapterUuid, status: chapterStatus },
                    error: null,
                  }),
                  eq: (_col2, val2) => {
                    if (val2 === 'published') {
                      // Published chapter count check
                      return Promise.resolve({ data: [], error: null })
                    }
                    return {
                      maybeSingle: async () => ({
                        data: val1 === chapterUuid ? { id: chapterUuid, status: chapterStatus } : null,
                        error: null,
                      }),
                    }
                  },
                }
              },
            }
          },
          update: (payload) => {
            capturedChapterUpdate = payload
            return {
              eq: () => ({
                select: async () => ({ data: [{ id: chapterUuid }], error: null }),
                eq: async () => ({ data: [{ id: chapterUuid }], error: null }),
                then: (resolve) => resolve({ error: null }),
              }),
            }
          },
        }
      }
      return {
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
        }),
      }
    },
  }

  return {
    admin,
    workUuid,
    chapterUuid,
    getCapturedChapterUpdate: () => capturedChapterUpdate,
  }
}

test('Single Chapter Publish Guard: Rejects publishing a draft chapter when entire story is Draft or Archived', async () => {
  for (const workPubStatus of ['draft', 'archived']) {
    const { admin, workUuid, chapterUuid, getCapturedChapterUpdate } = buildChapterMockAdmin({
      workPubStatus,
      chapterStatus: 'draft',
    })

    await assert.rejects(
      async () => {
        await executeSaveWriterChapter(
          {
            workId: workUuid,
            chapterId: chapterUuid,
            title: 'Chapter 1',
            status: 'published',
          },
          admin
        )
      },
      { message: /Cannot publish an individual chapter while the entire story is not published/ }
    )
    assert.equal(getCapturedChapterUpdate(), null, `Chapter update must not run when story is ${workPubStatus}`)
  }
})

test('Single Chapter Publish Guard: Allows publishing a chapter when entire story is Published', async () => {
  const { admin, workUuid, chapterUuid, getCapturedChapterUpdate } = buildChapterMockAdmin({
    workPubStatus: 'published',
    workVisibility: 'public',
    chapterStatus: 'draft',
  })

  const res = await executeSaveWriterChapter(
    {
      workId: workUuid,
      chapterId: chapterUuid,
      title: 'Chapter 1',
      status: 'published',
    },
    admin
  )

  assert.equal(res.success, true)
  assert.equal(getCapturedChapterUpdate()?.status, 'published')
})

test('Writer Publication: Atomically publishes initial chapter when publishChapterId is supplied with full story publication', async () => {
  const { admin, workUuid, chapterUuid, getCapturedChapterUpdate } = buildChapterMockAdmin({
    workPubStatus: 'draft',
    chapterStatus: 'draft',
  })

  const res = await executeWriterWorkPublication(
    {
      workId: workUuid,
      publicationStatus: 'published',
      visibility: 'public',
      publishChapterId: chapterUuid,
    },
    admin
  )

  assert.equal(res.success, true)
  assert.equal(res.publicationStatus, 'published')
  assert.ok(
    getCapturedChapterUpdate()?.status === 'published' || getCapturedChapterUpdate()?.is_indexable === true,
    'Initial chapter must be published and synchronized when full story publishes'
  )
})
