import { createServerFn } from '@tanstack/react-start'
import { createAdminClient } from '../lib/supabase/server'
import { executeCreateWriterWork } from './writer'
import { getCleanChapterSnippet } from '../lib/lore/loreParser'

export interface ParseStoryPdfPayload {
  pdfBase64: string
  apiKey: string
}

export interface ExtractedChapter {
  number: number
  title: string
  content: string
}

export interface ParseStoryPdfResult {
  title: string
  synopsis: string
  suggestedGenre: string
  suggestedCategory: string
  chapters: ExtractedChapter[]
}

export interface ImportParsedStoryPayload {
  clerkUserId: string
  title: string
  synopsis: string
  categoryName?: string
  genreName?: string
  chapters: Array<{
    title: string
    content: string
  }>
}

export interface ImportParsedStoryResult {
  success: boolean
  workId: string
  slug: string
  chaptersCount: number
}

/**
 * Server Function: Parses an in-memory PDF using the user's provided Gemini API Key (BYOK).
 * Zero files are written to disk or storage buckets. The buffer is processed purely in RAM.
 */
export const parseStoryPdfServerFn = createServerFn({ method: 'POST' })
  .validator((params: ParseStoryPdfPayload) => {
    if (!params.apiKey || typeof params.apiKey !== 'string' || !params.apiKey.trim()) {
      throw new Error('A valid Gemini API key is required.')
    }
    if (!params.pdfBase64 || typeof params.pdfBase64 !== 'string') {
      throw new Error('PDF file data is required.')
    }

    // Limit to ~25MB base64 payload to prevent memory exhaustion
    if (params.pdfBase64.length > 35 * 1024 * 1024) {
      throw new Error('PDF file exceeds the 25MB maximum size limit.')
    }

    return {
      apiKey: params.apiKey.trim(),
      pdfBase64: params.pdfBase64.replace(/^data:application\/pdf;base64,/, '').trim(),
    }
  })
  .handler(async ({ data }): Promise<ParseStoryPdfResult> => {
    const { apiKey, pdfBase64 } = data

    const geminiEndpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${encodeURIComponent(
      apiKey
    )}`

    const promptText = `You are an expert literary editor, archivist, and manuscript digitization engine.
The attached PDF is a literary manuscript, novel, short story collection, or scanned book.

Your task is to:
1. Extract or deduce the Story Title and a concise 2-3 sentence Synopsis (plot overview).
2. Suggest the best fitting Literary Category (e.g. "Novels", "Short Stories", "Essays") and Genre (e.g. "Literary Fiction", "Fantasy", "Sci-Fi", "Romance", "Mystery", "Thriller", "Horror", "Historical").
3. Divide the narrative prose into distinct Chapters.
   - Preserve all narrative prose, dialogues, italics, and scene breaks ("* * *").
   - Strictly strip running headers, running footers, page numbers, publishing notices, and ISBNs.
   - If the manuscript has no explicit chapter headings, partition the story naturally into logical narrative chapters (e.g. "Chapter 1", "Chapter 2").

Respond strictly in valid JSON matching this exact schema:
{
  "title": "Story Title",
  "synopsis": "A concise 2-3 sentence overview of the story plot.",
  "suggestedCategory": "Novels",
  "suggestedGenre": "Literary Fiction",
  "chapters": [
    {
      "number": 1,
      "title": "Chapter 1: Title or Chapter 1",
      "content": "Paragraph 1\\n\\nParagraph 2\\n\\n..."
    }
  ]
}`

    const requestBody = {
      contents: [
        {
          parts: [
            {
              inlineData: {
                mimeType: 'application/pdf',
                data: pdfBase64,
              },
            },
            {
              text: promptText,
            },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.2,
      },
    }

    let response: Response
    try {
      response = await fetch(geminiEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
      })
    } catch (networkErr: any) {
      throw new Error(`Failed to communicate with Google Gemini API: ${networkErr?.message || 'Network error'}`)
    }

    if (!response.ok) {
      let errorDetails = ''
      try {
        const errorJson = await response.json()
        errorDetails = errorJson?.error?.message || response.statusText
      } catch {
        errorDetails = response.statusText
      }

      if (response.status === 400 && errorDetails.toLowerCase().includes('api_key')) {
        throw new Error('Invalid Gemini API Key. Please verify your key at aistudio.google.com.')
      }
      if (response.status === 429) {
        throw new Error('Gemini API rate limit reached. Please wait a moment and try again.')
      }

      throw new Error(`Gemini API error (${response.status}): ${errorDetails}`)
    }

    const responseData = await response.json()
    const candidateText =
      responseData?.candidates?.[0]?.content?.parts?.[0]?.text || ''

    if (!candidateText.trim()) {
      throw new Error('Gemini returned an empty response. Ensure the PDF contains readable text or legible scanned pages.')
    }

    let parsedResult: any
    try {
      parsedResult = JSON.parse(candidateText)
    } catch {
      // Attempt markdown codeblock strip if model wrapped in ```json
      const cleaned = candidateText.replace(/^```json\s*/i, '').replace(/\s*```$/, '')
      try {
        parsedResult = JSON.parse(cleaned)
      } catch (jsonErr: any) {
        throw new Error(`Failed to parse extracted story JSON: ${jsonErr?.message}`)
      }
    }

    const rawTitle = typeof parsedResult?.title === 'string' && parsedResult.title.trim() ? parsedResult.title.trim() : 'Untitled Story'
    const rawSynopsis = typeof parsedResult?.synopsis === 'string' && parsedResult.synopsis.trim() ? parsedResult.synopsis.trim() : ''
    const rawGenre = typeof parsedResult?.suggestedGenre === 'string' && parsedResult.suggestedGenre.trim() ? parsedResult.suggestedGenre.trim() : 'Literary Fiction'
    const rawCategory = typeof parsedResult?.suggestedCategory === 'string' && parsedResult.suggestedCategory.trim() ? parsedResult.suggestedCategory.trim() : 'Novels'

    const rawChapters: any[] = Array.isArray(parsedResult?.chapters) && parsedResult.chapters.length > 0
      ? parsedResult.chapters
      : [
          {
            number: 1,
            title: 'Chapter 1',
            content: typeof parsedResult?.content === 'string' ? parsedResult.content : '',
          },
        ]

    const sanitizedChapters: ExtractedChapter[] = rawChapters.map((ch, idx) => ({
      number: typeof ch?.number === 'number' ? ch.number : idx + 1,
      title: typeof ch?.title === 'string' && ch.title.trim() ? ch.title.trim() : `Chapter ${idx + 1}`,
      content: typeof ch?.content === 'string' ? ch.content.trim() : '',
    }))

    return {
      title: rawTitle,
      synopsis: rawSynopsis,
      suggestedGenre: rawGenre,
      suggestedCategory: rawCategory,
      chapters: sanitizedChapters,
    }
  })

/**
 * Server Function: Saves the extracted story and its chapters directly to Supabase as an Author Manuscript.
 */
export const importParsedStoryServerFn = createServerFn({ method: 'POST' })
  .validator((params: ImportParsedStoryPayload) => {
    if (!params.clerkUserId?.trim()) throw new Error('Authentication required')
    if (!params.title?.trim()) throw new Error('Story title is required')
    if (!Array.isArray(params.chapters) || params.chapters.length === 0) {
      throw new Error('At least one chapter is required to import a story')
    }
    return params
  })
  .handler(async ({ data }): Promise<ImportParsedStoryResult> => {
    const admin = createAdminClient()

    // 1. Create Manuscript using existing business logic
    const createdWork = await executeCreateWriterWork(
      {
        clerkUserId: data.clerkUserId,
        title: data.title.trim(),
        description: data.synopsis?.trim() || '',
        categoryName: data.categoryName || 'Novels',
        genreName: data.genreName || 'Literary Fiction',
        visibility: 'Draft',
        status: 'Ongoing',
        tags: ['Imported', 'Manuscript'],
      },
      { admin }
    )

    const workUuid = createdWork.id

    // 2. Insert all extracted chapters sequentially into PostgreSQL
    for (let i = 0; i < data.chapters.length; i++) {
      const ch = data.chapters[i]
      const chapterNumber = i + 1
      const uniqueSuffix = Math.random().toString(36).substring(2, 6)
      const slug = `ch-${chapterNumber}-${uniqueSuffix}`
      const cleanContent = (ch.content || '').replace(/\\+[ \t]*(?=\r?\n|$)/g, '')
      const wordCount = cleanContent.trim().split(/\s+/).filter(Boolean).length
      const readingTime = Math.max(1, Math.ceil(wordCount / 220))

      const { error: chErr } = await admin.from('chapters').insert({
        work_id: workUuid,
        chapter_number: chapterNumber,
        title: ch.title.trim() || `Chapter ${chapterNumber}`,
        slug,
        content: cleanContent,
        excerpt: getCleanChapterSnippet(cleanContent, 250),
        word_count: wordCount,
        reading_time_minutes: readingTime,
        status: 'draft',
        is_indexable: false,
      })

      if (chErr) {
        console.error(`[importParsedStoryServerFn] Error creating chapter ${chapterNumber}:`, chErr.message)
      }
    }

    // 3. Update work chapter counts
    await admin
      .from('works')
      .update({
        chapters_count: data.chapters.length,
        updated_at: new Date().toISOString(),
      })
      .eq('id', workUuid)

    return {
      success: true,
      workId: createdWork.id,
      slug: createdWork.slug,
      chaptersCount: data.chapters.length,
    }
  })
