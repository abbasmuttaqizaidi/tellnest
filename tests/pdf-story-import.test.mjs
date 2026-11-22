import { test, describe } from 'node:test'
import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'

describe('In-Memory PDF Manuscript Import & BYOK Architecture', () => {
  const serverFnPath = path.resolve(process.cwd(), 'src/server/storyPdfImport.ts')
  const modalPath = path.resolve(process.cwd(), 'src/components/studio/PdfStoryImportModal.tsx')
  const alertModalPath = path.resolve(process.cwd(), 'src/components/studio/ManuscriptExtractedAlertModal.tsx')
  const writeIndexPath = path.resolve(process.cwd(), 'src/routes/write.index.tsx')
  const writeNewPath = path.resolve(process.cwd(), 'src/routes/write.new.tsx')
  const writeManagePath = path.resolve(process.cwd(), 'src/routes/write.manage.$workId.tsx')
  const rootPath = path.resolve(process.cwd(), 'src/routes/__root.tsx')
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

  test('storyPdfImport.ts implements direct atomic database manuscript binding with clean chapter replacement (Instruction 7)', () => {
    const content = fs.readFileSync(serverFnPath, 'utf8')

    assert.match(content, /export const importParsedStoryServerFn/, 'Must export importParsedStoryServerFn')
    assert.match(content, /executeCreateWriterWork/, 'Must use executeCreateWriterWork to establish work folio')
    assert.match(content, /workUuid = createdWork\.workId/, 'Must use createdWork.workId returned by executeCreateWriterWork')
    assert.match(content, /from\(['"]chapters['"]\)\s*\.delete\(\)\s*\.eq\(['"]work_id['"]/, 'Must remove default placeholder chapter')
    assert.match(content, /admin\.from\(['"]chapters['"]\)\.insert/, 'Must insert all extracted chapters')
    assert.match(content, /status:\s*['"]draft['"]/, 'Imported chapters must default to private draft')
    assert.match(content, /chapter_count:\s*data\.chapters\.length/, 'Must synchronize true singular chapter_count in works table')

    // Defensive genre & category taxonomy checks
    assert.match(content, /admin\s*\.from\(['"]genres['"]\)/, 'Must query genres table for active verification')
    assert.match(content, /admin\s*\.from\(['"]categories['"]\)/, 'Must query categories table for active verification')
  })

  test('PdfStoryImportModal.tsx complies with live instructions 1, 2, 3, 4', () => {
    const content = fs.readFileSync(modalPath, 'utf8')

    // Instruction 1: Renamed to Import manuscript
    assert.match(content, /Import manuscript/, 'Header must show Import manuscript')

    // Instruction 2: Banner titled Google Gemini API Key (no (DB Saved)), lower components gated by isKeyConfigured
    assert.match(content, /Google Gemini API Key/, 'Banner must be titled Google Gemini API Key')
    assert.doesNotMatch(content, /Google Gemini API Key \(DB Saved\)/, 'Must remove (DB Saved) from title')
    assert.match(content, /isKeyConfigured && \(/, 'Must gate lower components when key is not configured')

    // Instruction 3: Header has no icon
    assert.doesNotMatch(content, /<Sparkles className="h-4 w-4" \/>\s*<\/span>\s*<div>\s*<h2/, 'Header must not have icon')

    // Instruction 4: Show only progress view during extraction
    assert.match(content, /isExtractingManuscript \? \(/, 'Must render progress view during extraction')
    assert.match(content, /Continue in Background/, 'Must provide background minimization option')

    // Deduplication caching & transparency
    assert.match(content, /Duplicate Manuscript Detected/, 'Must render duplicate manuscript detected warning')
    assert.match(content, /Google Free Tier Quota & Speed/, 'Must display quota title')
    assert.match(content, /Zero-Storage Guarantee/, 'Must display zero-storage guarantee notice')

    // Background scroll lock & Z-index isolation
    assert.match(content, /useScrollLock\(isOpen\)/, 'Must lock background scrolling when modal is open')
    assert.match(content, /z-\[100\]/, 'Must use z-[100] to sit above all search page elements')
    assert.match(content, /onClick=\{\(\) => onClose\(\)\}/, 'Must close modal upon clicking configure key in settings')
  })

  test('ManuscriptExtractedAlertModal.tsx satisfies instruction 6 (minimum text, no icon, non-closable backdrop, scroll lock, z-[100])', () => {
    const content = fs.readFileSync(alertModalPath, 'utf8')

    assert.match(content, /Manuscript Extracted/, 'Must display heading')
    assert.match(content, /Your manuscript data has been extracted\./, 'Must display minimal body text')
    assert.match(content, /View Story/, 'Must provide View Story button')
    assert.match(content, /useScrollLock\(showExtractionCompletionModal\)/, 'Must lock background scrolling')
    assert.match(content, /z-\[100\]/, 'Must use z-[100] for stacking isolation')
    assert.doesNotMatch(content, /import\s*\{[^}]*\}\s*from\s*['"]lucide-react['"]/, 'Must strictly contain NO icons')
    assert.doesNotMatch(content, /<svg|<img/, 'Must strictly contain NO svg or img tags')
  })

  test('__root.tsx mounts background manuscript alert and review modals globally (Instruction 5 & 6)', () => {
    const content = fs.readFileSync(rootPath, 'utf8')

    assert.match(content, /ManuscriptExtractedAlertModal/, '__root.tsx must mount ManuscriptExtractedAlertModal')
    assert.match(content, /ManuscriptExtractionProgressPill/, '__root.tsx must mount ManuscriptExtractionProgressPill')
    assert.match(content, /PdfStoryImportModal/, '__root.tsx must mount PdfStoryImportModal')
    assert.match(content, /GlobalManuscriptModals/, '__root.tsx must include GlobalManuscriptModals')
  })

  test('ManuscriptExtractionProgressPill and AppContext provide background progress indicator and tab closure guard', () => {
    const pillPath = path.resolve(process.cwd(), 'src/components/studio/ManuscriptExtractionProgressPill.tsx')
    assert.strictEqual(fs.existsSync(pillPath), true, 'ManuscriptExtractionProgressPill.tsx must exist')
    const pillContent = fs.readFileSync(pillPath, 'utf8')
    assert.match(pillContent, /isExtractingManuscript/, 'Pill must check isExtractingManuscript')
    assert.match(pillContent, /extractionElapsedSeconds/, 'Pill must display extractionElapsedSeconds')
    assert.match(pillContent, /openImportModal/, 'Pill must trigger openImportModal on click')

    const appContextPath = path.resolve(process.cwd(), 'src/context/AppContext.tsx')
    const appContextContent = fs.readFileSync(appContextPath, 'utf8')
    assert.match(appContextContent, /beforeunload/, 'AppContext must register beforeunload listener during extraction')
  })

  test('write.manage.$workId.tsx eliminates unauthorized fallback and enforces ownership boundary (Instruction 8)', () => {
    const content = fs.readFileSync(writeManagePath, 'utf8')

    assert.doesNotMatch(content, /allWorks\[0\]/, 'Must NOT fall back to platform allWorks[0]')
    assert.match(content, /Manuscript Not Found/, 'Must render not found when manuscript is missing')
    assert.match(content, /Access Denied/, 'Must render access denied when user is not author')
  })

  test('settings.tsx provides AI & Studio Tools section to configure Gemini API Key in DB', () => {
    const settingsContent = fs.readFileSync(settingsPath, 'utf8')

    assert.match(settingsContent, /'ai-tools'/, 'Settings must include ai-tools section')
    assert.match(settingsContent, /saveUserGeminiApiKeyServerFn/, 'Settings must save key via server function')
    assert.match(settingsContent, /removeUserGeminiApiKeyServerFn/, 'Settings must remove key via server function')
    assert.match(settingsContent, /Google Gemini API Key \(BYOK\)/, 'Settings must render Gemini API key card')
  })

  test('write.index.tsx and write.new.tsx use Import manuscript button and trigger openImportModal', () => {
    const indexContent = fs.readFileSync(writeIndexPath, 'utf8')
    assert.match(indexContent, /isGeminiConfigured/, 'write.index.tsx must track isGeminiConfigured state')
    assert.match(indexContent, /Import manuscript/, 'write.index.tsx must show Import manuscript button')
    assert.match(indexContent, /openImportModal\(\)/, 'write.index.tsx must trigger openImportModal')

    const newContent = fs.readFileSync(writeNewPath, 'utf8')
    assert.match(newContent, /isGeminiConfigured/, 'write.new.tsx must track isGeminiConfigured state')
    assert.match(newContent, /Import manuscript/, 'write.new.tsx must show Import manuscript button')
    assert.match(newContent, /openImportModal\(\)/, 'write.new.tsx must trigger openImportModal')
  })
})
