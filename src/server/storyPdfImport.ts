import { createServerFn } from '@tanstack/react-start'
import { createAdminClient } from '../lib/supabase/server'
import { executeCreateWriterWork } from './writer'
import { getCleanChapterSnippet } from '../lib/lore/loreParser'

export interface ParseStoryPdfPayload {
  pdfBase64: string
  apiKey?: string
  clerkUserId?: string
}

export interface UserGeminiKeyStatusResult {
  isConfigured: boolean
  maskedKey: string | null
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

interface GeminiEndpointTarget {
  apiVersion: 'v1' | 'v1beta'
  model: string
}

/**
 * Dynamically discovers the active Gemini models enabled for this API key across both v1 (GA) and v1beta (Preview).
 * Automatically queries ModelService.ListModels on both versions to eliminate 404 errors.
 */
async function discoverSupportedGeminiTargets(apiKey: string): Promise<GeminiEndpointTarget[]> {
  const discovered: GeminiEndpointTarget[] = []

  // Check both v1 (stable GA) and v1beta (preview)
  for (const apiVer of ['v1', 'v1beta'] as const) {
    try {
      const listUrl = `https://generativelanguage.googleapis.com/${apiVer}/models?key=${encodeURIComponent(apiKey)}`
      const res = await fetch(listUrl)
      if (res.ok) {
        const data = await res.json()
        const models: Array<{ name: string; supportedGenerationMethods?: string[] }> = data?.models || []

        const genModels = models
          .filter(
            (m) =>
              Array.isArray(m.supportedGenerationMethods) &&
              m.supportedGenerationMethods.includes('generateContent')
          )
          .map((m) => m.name.replace(/^models\//, ''))

        for (const m of genModels) {
          discovered.push({ apiVersion: apiVer, model: m })
        }
      }
    } catch (err) {
      console.warn(`[storyPdfImport] Failed to list models for ${apiVer}:`, err)
    }
  }

  // If models were discovered directly from Google API for this key, prioritize them
  if (discovered.length > 0) {
    return discovered.sort((a, b) => {
      const score = (t: GeminiEndpointTarget) => {
        const m = t.model.toLowerCase()
        if (m.includes('2.5-flash')) return 100
        if (m.includes('2.0-flash')) return 90
        if (m.includes('1.5-flash')) return 80
        if (m.includes('flash')) return 70
        if (m.includes('pro')) return 60
        return 50
      }
      return score(b) - score(a)
    })
  }

  // Resilient fallback defaults across both v1 and v1beta
  return [
    { apiVersion: 'v1', model: 'gemini-1.5-flash' },
    { apiVersion: 'v1', model: 'gemini-1.5-pro' },
    { apiVersion: 'v1', model: 'gemini-2.0-flash' },
    { apiVersion: 'v1beta', model: 'gemini-2.0-flash' },
    { apiVersion: 'v1beta', model: 'gemini-1.5-flash-latest' },
    { apiVersion: 'v1beta', model: 'gemini-2.5-flash' },
    { apiVersion: 'v1beta', model: 'gemini-1.5-flash' },
    { apiVersion: 'v1beta', model: 'gemini-1.5-pro' },
  ]
}

/**
 * Server Function: Checks if the authenticated user has configured their Gemini API Key in the database.
 */
export const getUserGeminiApiKeyStatusServerFn = createServerFn({ method: 'POST' })
  .validator((params: { clerkUserId: string }) => {
    if (!params.clerkUserId?.trim()) {
      throw new Error('Valid Clerk user ID is required.')
    }
    return { clerkUserId: params.clerkUserId.trim() }
  })
  .handler(async ({ data }): Promise<UserGeminiKeyStatusResult> => {
    const admin = createAdminClient()
    const { data: profile } = await admin
      .from('profiles')
      .select('preferences')
      .eq('clerk_user_id', data.clerkUserId)
      .maybeSingle()

    const pJson = (profile?.preferences && typeof profile.preferences === 'object') ? (profile.preferences as any) : {}
    const rawKey = pJson.geminiApiKey || pJson.gemini_api_key
    if (typeof rawKey === 'string' && rawKey.trim().length > 0) {
      const trimmed = rawKey.trim()
      const masked = trimmed.length > 8
        ? `${trimmed.slice(0, 6)}••••••••${trimmed.slice(-4)}`
        : '••••••••••••'
      return { isConfigured: true, maskedKey: masked }
    }
    return { isConfigured: false, maskedKey: null }
  })

/**
 * Server Function: Saves the user's Gemini API Key securely in database user preferences.
 */
export const saveUserGeminiApiKeyServerFn = createServerFn({ method: 'POST' })
  .validator((params: { clerkUserId: string; apiKey: string }) => {
    if (!params.clerkUserId?.trim()) {
      throw new Error('Valid Clerk user ID is required.')
    }
    const cleanKey = params.apiKey?.trim()
    if (!cleanKey || cleanKey.length < 8) {
      throw new Error('Please enter a valid Gemini API key.')
    }
    return { clerkUserId: params.clerkUserId.trim(), apiKey: cleanKey }
  })
  .handler(async ({ data }) => {
    const admin = createAdminClient()
    const { data: profile } = await admin
      .from('profiles')
      .select('id, preferences')
      .eq('clerk_user_id', data.clerkUserId)
      .maybeSingle()

    const currentPrefs = (profile?.preferences && typeof profile.preferences === 'object') ? (profile.preferences as any) : {}
    const updatedPrefs = { ...currentPrefs, geminiApiKey: data.apiKey }

    const { error } = await admin
      .from('profiles')
      .update({
        preferences: updatedPrefs,
        updated_at: new Date().toISOString(),
      })
      .eq('clerk_user_id', data.clerkUserId)

    if (error) {
      throw new Error(`Failed to save Gemini API key: ${error.message}`)
    }
    return { success: true }
  })

/**
 * Server Function: Disconnects / removes the user's Gemini API Key from the database.
 */
export const removeUserGeminiApiKeyServerFn = createServerFn({ method: 'POST' })
  .validator((params: { clerkUserId: string }) => {
    if (!params.clerkUserId?.trim()) {
      throw new Error('Valid Clerk user ID is required.')
    }
    return { clerkUserId: params.clerkUserId.trim() }
  })
  .handler(async ({ data }) => {
    const admin = createAdminClient()
    const { data: profile } = await admin
      .from('profiles')
      .select('id, preferences')
      .eq('clerk_user_id', data.clerkUserId)
      .maybeSingle()

    const currentPrefs = (profile?.preferences && typeof profile.preferences === 'object') ? (profile.preferences as any) : {}
    delete currentPrefs.geminiApiKey
    delete currentPrefs.gemini_api_key

    const { error } = await admin
      .from('profiles')
      .update({
        preferences: currentPrefs,
        updated_at: new Date().toISOString(),
      })
      .eq('clerk_user_id', data.clerkUserId)

    if (error) {
      throw new Error(`Failed to remove Gemini API key: ${error.message}`)
    }
    return { success: true }
  })

/**
 * Server Function: Parses an in-memory PDF using the user's Gemini API Key stored in DB or provided directly.
 * Zero files are written to disk or storage buckets. The buffer is processed purely in RAM.
 */
export const parseStoryPdfServerFn = createServerFn({ method: 'POST' })
  .validator((params: ParseStoryPdfPayload) => {
    if (!params.pdfBase64 || typeof params.pdfBase64 !== 'string') {
      throw new Error('PDF file data is required.')
    }

    // Limit to ~25MB base64 payload to prevent memory exhaustion
    if (params.pdfBase64.length > 35 * 1024 * 1024) {
      throw new Error('PDF file exceeds the 25MB maximum size limit.')
    }

    if ((!params.apiKey || !params.apiKey.trim()) && (!params.clerkUserId || !params.clerkUserId.trim())) {
      throw new Error('A valid Gemini API key or authenticated user ID is required.')
    }

    return {
      apiKey: params.apiKey?.trim() || '',
      clerkUserId: params.clerkUserId?.trim() || '',
      pdfBase64: params.pdfBase64.replace(/^data:application\/pdf;base64,/, '').trim(),
    }
  })
  .handler(async ({ data }): Promise<ParseStoryPdfResult> => {
    const { apiKey, clerkUserId, pdfBase64 } = data

    // Resolve API key: either provided directly or retrieved from database profile preferences
    let resolvedApiKey = apiKey
    if (!resolvedApiKey && clerkUserId) {
      const admin = createAdminClient()
      const { data: profile } = await admin
        .from('profiles')
        .select('preferences')
        .eq('clerk_user_id', clerkUserId)
        .maybeSingle()

      const pJson = (profile?.preferences && typeof profile.preferences === 'object') ? (profile.preferences as any) : {}
      resolvedApiKey = pJson.geminiApiKey || pJson.gemini_api_key || ''
    }

    if (!resolvedApiKey) {
      throw new Error(
        'Google Gemini API key is not configured. Please add your free key in Settings > AI & Studio Tools.'
      )
    }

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

    const targets = await discoverSupportedGeminiTargets(resolvedApiKey)

    // Strictly prioritize Flash models: on Google AI Studio Free Tier, Flash models have
    // 1,000,000 TPM and 15 RPM, whereas Pro models have only 32,000 TPM and 2 RPM (easily hitting 429 on PDFs).
    const flashTargets = targets.filter((t) => t.model.toLowerCase().includes('flash'))
    const candidateTargets = flashTargets.length > 0 ? flashTargets : targets

    let response: Response | null = null
    let lastErrorDetails = ''
    let lastStatus = 0

    for (const target of candidateTargets) {
      const endpoint = `https://generativelanguage.googleapis.com/${target.apiVersion}/models/${encodeURIComponent(
        target.model
      )}:generateContent?key=${encodeURIComponent(resolvedApiKey)}`

      // Try up to 2 attempts per model with a 2.5s backoff if 429 occurs
      for (let attemptCount = 0; attemptCount < 2; attemptCount++) {
        try {
          const attempt = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(requestBody),
          })

          if (attempt.ok) {
            response = attempt
            break
          }

          lastStatus = attempt.status
          try {
            const errJson = await attempt.json()
            lastErrorDetails = errJson?.error?.message || attempt.statusText
          } catch {
            lastErrorDetails = attempt.statusText
          }

          // If 404 (model or version not found), don't retry this model, move to next
          if (attempt.status === 404) {
            console.warn(`[storyPdfImport] Target ${target.apiVersion}/${target.model} returned 404, attempting next...`)
            break
          }

          // If 429 (rate limit), wait 2.5s and retry once, then try next model
          if (attempt.status === 429) {
            console.warn(`[storyPdfImport] Target ${target.apiVersion}/${target.model} hit 429 rate limit (attempt ${attemptCount + 1}).`)
            if (attemptCount === 0) {
              await new Promise((resolve) => setTimeout(resolve, 2500))
              continue
            }
            break
          }

          // If 400 (bad key), stop immediately
          if (attempt.status === 400) {
            response = attempt
            break
          }
        } catch (networkErr: any) {
          throw new Error(
            `Failed to communicate with Google Gemini API: ${networkErr?.message || 'Network error'}`
          )
        }
      }

      if (response && response.ok) {
        break
      }
    }

    if (!response || !response.ok) {
      if (lastStatus === 400 && lastErrorDetails.toLowerCase().includes('api_key')) {
        throw new Error('Invalid Gemini API Key. Please verify your key at aistudio.google.com.')
      }
      if (lastStatus === 429) {
        throw new Error(
          'Gemini Free Tier rate limit reached. Google AI Studio allows 15 requests/minute on the free tier. Please wait ~30 seconds and click "Extract Story" again.'
        )
      }
      throw new Error(`Gemini API error (${lastStatus || 500}): ${lastErrorDetails || 'Failed to generate story content'}`)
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

    // 1. Defensively resolve active genre & category to prevent taxonomy validation failures
    let validatedGenreName = data.genreName?.trim() || 'Literary Fiction'
    const { data: activeGenre } = await admin
      .from('genres')
      .select('name')
      .ilike('name', validatedGenreName)
      .eq('is_active', true)
      .maybeSingle()

    if (!activeGenre) {
      const { data: fallbackGenre } = await admin
        .from('genres')
        .select('name')
        .eq('is_active', true)
        .order('name', { ascending: true })
        .limit(1)
        .maybeSingle()
      validatedGenreName = fallbackGenre?.name || 'Literary Fiction'
    } else {
      validatedGenreName = activeGenre.name
    }

    let validatedCategoryName = data.categoryName?.trim() || 'Novels'
    const { data: activeCat } = await admin
      .from('categories')
      .select('name')
      .ilike('name', validatedCategoryName)
      .maybeSingle()

    if (!activeCat) {
      const { data: fallbackCat } = await admin
        .from('categories')
        .select('name')
        .limit(1)
        .maybeSingle()
      validatedCategoryName = fallbackCat?.name || 'Novels'
    } else {
      validatedCategoryName = activeCat.name
    }

    // 2. Create Manuscript using existing business logic
    const createdWork = await executeCreateWriterWork(
      {
        clerkUserId: data.clerkUserId,
        title: data.title.trim(),
        description: data.synopsis?.trim() || '',
        categoryName: validatedCategoryName,
        genreName: validatedGenreName,
        visibility: 'Draft',
        status: 'Ongoing',
        tags: ['Imported', 'Manuscript'],
      },
      { admin }
    )

    const workUuid = createdWork.workId || (createdWork as any).id

    // 2. Remove initial placeholder chapter created by executeCreateWriterWork so only extracted chapters exist
    await admin.from('chapters').delete().eq('work_id', workUuid)

    // 3. Insert all extracted chapters sequentially into PostgreSQL
    let totalWordCount = 0
    for (let i = 0; i < data.chapters.length; i++) {
      const ch = data.chapters[i]
      const chapterNumber = i + 1
      const uniqueSuffix = Math.random().toString(36).substring(2, 6)
      const slug = `ch-${chapterNumber}-${uniqueSuffix}`
      const cleanContent = (ch.content || '').replace(/\\+[ \t]*(?=\r?\n|$)/g, '')
      const wordCount = cleanContent.trim().split(/\s+/).filter(Boolean).length
      totalWordCount += wordCount
      const readingTime = Math.max(1, Math.ceil(wordCount / 220))

      const { error: chErr } = await admin.from('chapters').insert({
        work_id: workUuid,
        chapter_number: chapterNumber,
        title: ch.title?.trim() || `Chapter ${chapterNumber}`,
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

    // 4. Update work table with true chapter_count (singular) and total word count
    await admin
      .from('works')
      .update({
        chapter_count: data.chapters.length,
        word_count: totalWordCount,
        reading_time_minutes: Math.max(1, Math.ceil(totalWordCount / 220)),
        updated_at: new Date().toISOString(),
      })
      .eq('id', workUuid)

    return {
      success: true,
      workId: createdWork.workId || (createdWork as any).id,
      slug: createdWork.slug,
      chaptersCount: data.chapters.length,
    }
  })
