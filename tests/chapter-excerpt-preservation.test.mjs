import { test, describe } from 'node:test'
import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import { getCleanChapterSnippet } from '../src/lib/lore/loreParser.ts'

describe('Chapter Excerpt Preservation & TOC Card Snippet Invariants', () => {
  const adminPath = path.resolve(process.cwd(), 'src/server/admin.ts')
  const worksPath = path.resolve(process.cwd(), 'src/server/works.ts')
  const chaptersQueryPath = path.resolve(process.cwd(), 'src/lib/supabase/queries/chapters.ts')
  const editorPath = path.resolve(process.cwd(), 'src/routes/write.editor.$workId.$chapterId.tsx')

  test('getCleanChapterSnippet strictly respects 250 character boundation', () => {
    const longContent = 'A'.repeat(500) + ' ' + 'B'.repeat(500)
    const snippet250 = getCleanChapterSnippet(longContent, 250)
    assert.ok(snippet250.length <= 253, 'Snippet with trailing ellipsis must not exceed 253 chars')

    const realisticContent = `
      # Chapter Title
      
      At six seventeen, she was still sitting cross-legged on her bed, arguing with a man who apparently believed that leaving the house required a formal negotiation.
      
      [Mahira](lore:Character%7CLead): "I'm not coming."
      
      Kabir: "You've said that four times."
      
      She could hear voices behind him. Someone shouted about ice. Another person complained that the speaker wasn't connecting.
      There were things she didn't tell her parents, and there were things she told Kabir.
    `
    const snippet = getCleanChapterSnippet(realisticContent, 250)
    assert.ok(snippet.length <= 253, 'Snippet must be within 250 boundation')
    assert.ok(!snippet.includes('#'), 'Snippet must strip markdown headings')
    assert.ok(!snippet.includes('lore:'), 'Snippet must strip lore tags')
    assert.ok(snippet.startsWith('Chapter Title At six seventeen'), 'Snippet must retain clean flow')
  })

  test('admin.ts enforces 250-character excerpt in adminPostChapterServerFn and adminUpdateChapterServerFn', () => {
    const content = fs.readFileSync(adminPath, 'utf8')
    assert.match(
      content,
      /excerpt:\s*getCleanChapterSnippet\(cleanContent,\s*250\)/,
      'adminPostChapterServerFn must insert 250-character excerpt'
    )
    assert.match(
      content,
      /updateData\.excerpt\s*=\s*getCleanChapterSnippet\(cleanContent,\s*250\)|excerpt:\s*getCleanChapterSnippet\(cleanContent,\s*250\)/,
      'adminUpdateChapterServerFn must update 250-character excerpt'
    )
  })

  test('chapters.ts queries enforce 250-character excerpt in createChapter and updateChapter', () => {
    const content = fs.readFileSync(chaptersQueryPath, 'utf8')
    assert.match(
      content,
      /getCleanChapterSnippet\(payload\.content,\s*250\)/,
      'createChapter must auto-generate 250-character excerpt'
    )
    assert.match(
      content,
      /getCleanChapterSnippet\(mergedUpdates\.content,\s*250\)/,
      'updateChapter must auto-generate 250-character excerpt when content is updated'
    )
  })

  test('write.editor safely extracts activeChapterId from createWriterChapterServerFn response', () => {
    const content = fs.readFileSync(editorPath, 'utf8')
    assert.match(
      content,
      /activeChapterId\s*=\s*\(createRes as any\)\?\.chapter\?\.id\s*\|\|\s*\(createRes as any\)\?\.id/,
      'write.editor must safely extract chapter.id from createRes'
    )
  })

  test('works.ts implements resilient 250-character excerpt recovery in executeGetPublicWork', () => {
    const content = fs.readFileSync(worksPath, 'utf8')
    assert.match(
      content,
      /chaptersNeedingExcerpt\s*=\s*publishedChapters\.filter/,
      'executeGetPublicWork must detect chapters missing excerpts'
    )
    assert.match(
      content,
      /getCleanChapterSnippet\(row\.content,\s*250\)/,
      'executeGetPublicWork must compute 250-character excerpt for missing chapters'
    )
  })
})
