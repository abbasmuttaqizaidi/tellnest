import { test, describe } from 'node:test'
import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'

describe('In-Memory PDF Story Import & BYOK Architecture', () => {
  const serverFnPath = path.resolve(process.cwd(), 'src/server/storyPdfImport.ts')
  const modalPath = path.resolve(process.cwd(), 'src/components/studio/PdfStoryImportModal.tsx')
  const writeIndexPath = path.resolve(process.cwd(), 'src/routes/write.index.tsx')
  const writeNewPath = path.resolve(process.cwd(), 'src/routes/write.new.tsx')

  test('storyPdfImport.ts enforces BYOK API key and in-memory payload validation', () => {
    const content = fs.readFileSync(serverFnPath, 'utf8')

    // Validation checks
    assert.match(content, /if\s*\(!params\.apiKey/, 'Must require non-empty Gemini API key')
    assert.match(content, /if\s*\(!params\.pdfBase64/, 'Must require PDF data')
    assert.match(content, /params\.pdfBase64\.length > 35 \* 1024 \* 1024/, 'Must enforce max payload size limit')
    assert.match(content, /replace\(\/\^data:application\\\/pdf;base64,\/,\s*''\)/, 'Must clean base64 data URI prefix')

    // Gemini API call invariants
    assert.match(content, /discoverSupportedGeminiTargets/, 'Must dynamically resolve active model via ModelService.ListModels')
    assert.match(content, /generativelanguage\.googleapis\.com/, 'Must call Google Generative Language API endpoint')
    assert.match(content, /mimeType:\s*['"]application\/pdf['"]/, 'Must provide inlineData with application/pdf')
    assert.match(content, /responseMimeType:\s*['"]application\/json['"]/, 'Must enforce strict JSON schema from Gemini')
    assert.match(content, /temperature:\s*0\.2/, 'Must use deterministic low temperature for parsing')
  })

  test('storyPdfImport.ts implements direct atomic database manuscript binding with defensive taxonomy sanitization', () => {
    const content = fs.readFileSync(serverFnPath, 'utf8')

    assert.match(content, /export const importParsedStoryServerFn/, 'Must export importParsedStoryServerFn')
    assert.match(content, /executeCreateWriterWork/, 'Must use executeCreateWriterWork to establish work folio')
    assert.match(content, /admin\.from\(['"]chapters['"]\)\.insert/, 'Must insert extracted chapters')
    assert.match(content, /status:\s*['"]draft['"]/, 'Imported chapters must default to private draft')
    assert.match(content, /chapters_count:\s*data\.chapters\.length/, 'Must synchronize total chapters count')

    // Defensive genre & category taxonomy checks
    assert.match(content, /admin\s*\.from\(['"]genres['"]\)/, 'Must query genres table for active verification')
    assert.match(content, /admin\s*\.from\(['"]categories['"]\)/, 'Must query categories table for active verification')
  })

  test('PdfStoryImportModal.tsx implements client-side BYOK key persistence, session caching, and quota transparency', () => {
    const content = fs.readFileSync(modalPath, 'utf8')

    // Storage key check
    assert.match(content, /const STORAGE_KEY = ['"]hatchpen_gemini_api_key['"]/, 'Must store key in browser localStorage')
    assert.match(content, /localStorage\.getItem\(STORAGE_KEY\)/, 'Must read key from localStorage on mount')
    assert.match(content, /localStorage\.setItem\(STORAGE_KEY/, 'Must save key to localStorage')
    assert.match(content, /https:\/\/aistudio\.google\.com\/app\/apikey/, 'Must provide direct link to Google AI Studio')

    // In-memory reading
    assert.match(content, /new FileReader\(\)/, 'Must read PDF using browser FileReader')
    assert.match(content, /readAsDataURL\(file\)/, 'Must convert file to in-memory data URL')
    assert.match(content, /Zero-Storage Guarantee/, 'Must display zero-storage guarantee notice to author')

    // Deduplication caching
    assert.match(content, /const CACHE_STORAGE_KEY = ['"]hatchpen_cached_pdf_imports['"]/, 'Must store duplicate cache in sessionStorage')
    assert.match(content, /Duplicate Manuscript Detected/, 'Must render duplicate manuscript detected warning')
    assert.match(content, /Use Cached Story \(0 Tokens\)/, 'Must provide zero token cache recovery button')

    // Quota and speed transparency
    assert.match(content, /Google Free Tier Quota & Speed/, 'Must display quota card')
    assert.match(content, /15 RPM/, 'Must display 15 RPM limit')
    assert.match(content, /1,000,000 TPM/, 'Must display 1M TPM limit')
  })

  test('write.index.tsx and write.new.tsx expose PDF Import triggers', () => {
    const indexContent = fs.readFileSync(writeIndexPath, 'utf8')
    assert.match(indexContent, /setIsPdfImportOpen\(true\)/, 'write.index.tsx must have trigger for PDF import')
    assert.match(indexContent, /Import PDF/, 'write.index.tsx must show Import PDF button')
    assert.match(indexContent, /<PdfStoryImportModal/, 'write.index.tsx must mount PdfStoryImportModal')

    const newContent = fs.readFileSync(writeNewPath, 'utf8')
    assert.match(newContent, /setIsPdfImportOpen\(true\)/, 'write.new.tsx must have trigger for PDF import')
    assert.match(newContent, /Import from PDF/, 'write.new.tsx must show Import from PDF button')
    assert.match(newContent, /<PdfStoryImportModal/, 'write.new.tsx must mount PdfStoryImportModal')
  })
})
