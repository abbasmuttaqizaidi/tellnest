import { test, describe } from 'node:test'
import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'

describe('In-Memory PDF Story Import & BYOK Architecture', () => {
  const serverFnPath = path.resolve(process.cwd(), 'src/server/storyPdfImport.ts')
  const modalPath = path.resolve(process.cwd(), 'src/components/studio/PdfStoryImportModal.tsx')
  const writeIndexPath = path.resolve(process.cwd(), 'src/routes/write.index.tsx')
  const writeNewPath = path.resolve(process.cwd(), 'src/routes/write.new.tsx')
  const settingsPath = path.resolve(process.cwd(), 'src/routes/settings.tsx')

  test('storyPdfImport.ts enforces BYOK API key in DB preferences and in-memory payload validation', () => {
    const content = fs.readFileSync(serverFnPath, 'utf8')

    // Validation checks
    assert.match(content, /export const getUserGeminiApiKeyStatusServerFn/, 'Must export getUserGeminiApiKeyStatusServerFn')
    assert.match(content, /export const saveUserGeminiApiKeyServerFn/, 'Must export saveUserGeminiApiKeyServerFn')
    assert.match(content, /export const removeUserGeminiApiKeyServerFn/, 'Must export removeUserGeminiApiKeyServerFn')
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

  test('PdfStoryImportModal.tsx adheres strictly to theme styling, removes colorful icons and Zap, and uses DB key', () => {
    const content = fs.readFileSync(modalPath, 'utf8')

    // Must check DB key status
    assert.match(content, /getUserGeminiApiKeyStatusServerFn/, 'Must check DB key status')
    assert.match(content, /disabled=\{isExtracting \|\| !file \|\| !isKeyConfigured/, 'Must disable extract when key not configured')

    // In-memory reading
    assert.match(content, /new FileReader\(\)/, 'Must read PDF using browser FileReader')
    assert.match(content, /readAsDataURL\(file\)/, 'Must convert file to in-memory data URL')
    assert.match(content, /Zero-Storage Guarantee/, 'Must display zero-storage guarantee notice to author')

    // Deduplication caching
    assert.match(content, /const CACHE_STORAGE_KEY = ['"]hatchpen_cached_pdf_imports['"]/, 'Must store duplicate cache in sessionStorage')
    assert.match(content, /Duplicate Manuscript Detected/, 'Must render duplicate manuscript detected warning')
    assert.match(content, /Use Cached Story \(0 Tokens\)/, 'Must provide zero token cache recovery button')

    // Quota and speed transparency with NO icon near title
    assert.match(content, /Google Free Tier Quota & Speed/, 'Must display quota title')
    assert.doesNotMatch(content, /<Zap[^>]*>\s*<span>Google Free Tier Quota & Speed/, 'Must NOT have Zap icon near quota title')
    assert.match(content, /15 RPM/, 'Must display 15 RPM limit')
    assert.match(content, /1,000,000 TPM/, 'Must display 1M TPM limit')
  })

  test('settings.tsx provides AI & Studio Tools section to configure Gemini API Key in DB', () => {
    const settingsContent = fs.readFileSync(settingsPath, 'utf8')

    assert.match(settingsContent, /'ai-tools'/, 'Settings must include ai-tools section')
    assert.match(settingsContent, /saveUserGeminiApiKeyServerFn/, 'Settings must save key via server function')
    assert.match(settingsContent, /removeUserGeminiApiKeyServerFn/, 'Settings must remove key via server function')
    assert.match(settingsContent, /Google Gemini API Key \(BYOK\)/, 'Settings must render Gemini API key card')
  })

  test('write.index.tsx and write.new.tsx conditionally enable PDF Import when key is configured', () => {
    const indexContent = fs.readFileSync(writeIndexPath, 'utf8')
    assert.match(indexContent, /isGeminiConfigured/, 'write.index.tsx must track isGeminiConfigured state')
    assert.match(indexContent, /disabled=\{!isGeminiConfigured\}/, 'write.index.tsx must disable import button when key not configured')
    assert.match(indexContent, /<PdfStoryImportModal/, 'write.index.tsx must mount PdfStoryImportModal')

    const newContent = fs.readFileSync(writeNewPath, 'utf8')
    assert.match(newContent, /isGeminiConfigured/, 'write.new.tsx must track isGeminiConfigured state')
    assert.match(newContent, /disabled=\{!isGeminiConfigured\}/, 'write.new.tsx must disable import button when key not configured')
    assert.match(newContent, /<PdfStoryImportModal/, 'write.new.tsx must mount PdfStoryImportModal')
  })
})
