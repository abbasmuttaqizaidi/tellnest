import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  executeWriterWorkPublication,
  executeSaveWriterChapter,
  executeGetWriterWorkDetails,
} from '../src/server/writer.ts'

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
  assert.equal(updatedWorkPayload.chapter_count, 0, 'Works published chapter_count must reset to 0 on unpublish')
  assert.equal(updatedWorkPayload.last_activity_type, 'work_metadata_updated')
  assert.ok(updatedChapterPayload, 'Chapters must be updated when work is concealed')
  assert.equal(updatedChapterPayload.status, 'draft', 'All chapters must revert to draft when story is unpublished')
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

test('Story Unpublish & Archive: Reverts all chapters to draft on archived status while preserving published chapters when unlisted', async () => {
  let updatedChapterPayload = null
  const mockAdmin = {
    from: (table) => {
      if (table === 'chapters') {
        return {
          select: () => ({
            eq: () => ({
              eq: async () => ({ data: [{ id: 'ch-1' }], error: null }),
            }),
          }),
          update: (payload) => {
            updatedChapterPayload = payload
            return {
              eq: () => ({
                eq: async () => ({ error: null }),
                then: (resolve) => resolve({ error: null }),
              }),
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
        update: (payload) => ({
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
        }),
      }
    },
  }

  // 1. Archiving unpublishes the story -> chapters must revert to draft
  await executeWriterWorkPublication(
    { workId: 'work-123', publicationStatus: 'archived', visibility: 'draft' },
    mockAdmin
  )
  assert.equal(updatedChapterPayload.status, 'draft')
  assert.equal(updatedChapterPayload.is_indexable, false)

  // 2. Setting visibility to unlisted on a published story keeps chapters published, only disables indexing
  updatedChapterPayload = null
  await executeWriterWorkPublication(
    { workId: 'work-123', publicationStatus: 'published', visibility: 'unlisted' },
    mockAdmin
  )
  assert.equal(updatedChapterPayload.status, undefined)
  assert.equal(updatedChapterPayload.is_indexable, false)
})

test('Reader Owner Preview Guard: Blocks non-owners and guests from reading unpublished story chapters via /read fallback', async () => {
  const workRow = {
    id: 'work-unpub-1',
    title: 'Secret Draft',
    slug: 'secret-draft',
    description: 'Draft synopsis',
    visibility: 'draft',
    publication_status: 'draft',
    status: 'ongoing',
    author: { id: 'prof-1', clerk_user_id: 'user_author_123', display_name: 'Author', username: 'author1' },
    category: { id: 'cat-1', name: 'Novels', slug: 'novels' },
    work_genres: [],
    work_tags: [],
  }
  const mockAdmin = {
    from: (table) => {
      if (table === 'works') {
        return {
          select: () => ({
            eq: () => ({ maybeSingle: async () => ({ data: workRow, error: null }) }),
            or: () => ({ maybeSingle: async () => ({ data: workRow, error: null }) }),
          }),
        }
      }
      if (table === 'acts' || table === 'chapters') {
        return {
          select: () => ({
            eq: () => ({
              order: async () => ({
                data: table === 'chapters' ? [{ id: 'ch-1', chapter_number: 1, title: 'Ch 1', status: 'draft', content: 'Draft text' }] : [],
                error: null,
              }),
            }),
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

  // Guest caller -> blocked (null)
  const guestRes = await executeGetWriterWorkDetails(
    { workId: 'secret-draft', requireOwnerPreview: true },
    { createAdminClient: () => mockAdmin, getAuthState: async () => ({ userId: null }) }
  )
  assert.equal(guestRes, null)

  // Different signed-in user -> blocked (null)
  const otherUserRes = await executeGetWriterWorkDetails(
    { workId: 'secret-draft', requireOwnerPreview: true },
    { createAdminClient: () => mockAdmin, getAuthState: async () => ({ userId: 'user_other_999' }) }
  )
  assert.equal(otherUserRes, null)

  // Actual author -> allowed
  const authorRes = await executeGetWriterWorkDetails(
    { workId: 'secret-draft', requireOwnerPreview: true },
    { createAdminClient: () => mockAdmin, getAuthState: async () => ({ userId: 'user_author_123' }) }
  )
  assert.equal(authorRes?.id, 'work-unpub-1')

  const readerSrc = fs.readFileSync(path.resolve('src/routes/read.$workId.$chapterId.tsx'), 'utf8')
  assert.ok(readerSrc.includes('requireOwnerPreview: true'), '/read route must pass requireOwnerPreview: true on unpublished fallback')
})

test('Writer Publication: publishAllChapters publishes story and all chapters together (or rejects if 0 chapters exist)', async () => {
  let updatedWorkPayload = null
  const chapterUpdates = []

  const createMockAdmin = (chaptersList) => ({
    from: (table) => {
      if (table === 'chapters') {
        return {
          select: () => ({
            eq: async () => ({ data: chaptersList, error: null }),
          }),
          update: (payload) => {
            chapterUpdates.push(payload)
            return {
              eq: () => ({
                eq: async () => ({ error: null }),
                then: (resolve) => resolve({ error: null }),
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
                    status: 'ongoing',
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
  })

  await assert.rejects(
    async () => {
      await executeWriterWorkPublication(
        {
          workId: 'work-123',
          publicationStatus: 'published',
          visibility: 'public',
          publishAllChapters: true,
        },
        createMockAdmin([])
      )
    },
    { message: /Cannot publish manuscript without at least 1 chapter/ }
  )

  const res = await executeWriterWorkPublication(
    {
      workId: 'work-123',
      publicationStatus: 'published',
      visibility: 'public',
      publishAllChapters: true,
    },
    createMockAdmin([{ id: 'ch-1' }, { id: 'ch-2' }, { id: 'ch-3' }])
  )
  assert.equal(res.success, true)
  assert.equal(res.publicationStatus, 'published')
  assert.equal(updatedWorkPayload.chapter_count, 3)
  assert.ok(chapterUpdates.some((u) => u.status === 'published' && u.is_indexable === true))
})

test('Visibility & Publication De-duplication: Audience Visibility is disabled when Draft/Archived and server normalizes unpublished visibility to draft', async () => {
  const manageSrc = fs.readFileSync(path.resolve('src/routes/write.manage.$workId.tsx'), 'utf8')
  assert.ok(
    manageSrc.includes("disabled={modalPubStatus !== 'Published'}") &&
      !manageSrc.includes('<span>Private Draft</span>') &&
      manageSrc.includes("onClick={() => openPubModal('Published')}") &&
      !manageSrc.includes('<span>Visibility Settings</span>') &&
      manageSrc.includes('if (isContestLocked)') &&
      manageSrc.includes('Visibility is locked for contest participants'),
    'Publication modal must disable Audience Visibility when Draft/Archived, omit redundant Private Draft and 3-dots Visibility Settings, and preserve contest lock guard inside openPubModal'
  )

  let capturedWorkUpdate = null
  const mockAdmin = {
    from: (table) => {
      if (table === 'chapters') {
        return {
          update: () => ({ eq: async () => ({ error: null }) }),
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
          capturedWorkUpdate = payload
          return {
            eq: () => ({
              select: () => ({
                single: async () => ({
                  data: {
                    id: 'work-123',
                    publication_status: payload.publication_status,
                    visibility: payload.visibility,
                    status: 'ongoing',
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

  const res = await executeWriterWorkPublication(
    { workId: 'work-123', publicationStatus: 'archived', visibility: 'public' },
    mockAdmin
  )
  assert.equal(res.publicationStatus, 'archived')
  assert.equal(res.visibility, 'draft')
  assert.equal(capturedWorkUpdate.visibility, 'draft')
})
