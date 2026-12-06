import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  DEFAULT_GA_MEASUREMENT_ID,
  isLocalAnalyticsHost,
  shouldTrackWithGoogleAnalytics,
} from '../src/lib/googleAnalytics.ts'

test('Google Analytics: uses configured Measurement ID G-VXTF1YFZ8Q', () => {
  assert.equal(DEFAULT_GA_MEASUREMENT_ID, 'G-VXTF1YFZ8Q')

  const rootTsx = fs.readFileSync(path.join(process.cwd(), 'src/routes/__root.tsx'), 'utf8')
  assert.ok(rootTsx.includes('<GoogleAnalyticsTracker />'), '__root.tsx must mount GoogleAnalyticsTracker')
})

test('Google Analytics: excludes localhost and /secret-adminpanel routes cleanly', () => {
  assert.equal(isLocalAnalyticsHost('localhost'), true)
  assert.equal(isLocalAnalyticsHost('127.0.0.1'), true)
  assert.equal(isLocalAnalyticsHost('dev.local'), true)
  assert.equal(isLocalAnalyticsHost('hatchpen.com'), false)

  assert.equal(shouldTrackWithGoogleAnalytics('localhost', '/', 'G-VXTF1YFZ8Q'), false)
  assert.equal(shouldTrackWithGoogleAnalytics('127.0.0.1', '/discover', 'G-VXTF1YFZ8Q'), false)
  assert.equal(
    shouldTrackWithGoogleAnalytics('hatchpen.com', '/secret-adminpanel', 'G-VXTF1YFZ8Q'),
    false
  )
  assert.equal(shouldTrackWithGoogleAnalytics('hatchpen.com', '/discover', ''), false)
  assert.equal(
    shouldTrackWithGoogleAnalytics('hatchpen.com', '/discover', 'G-VXTF1YFZ8Q'),
    true
  )
  assert.equal(
    shouldTrackWithGoogleAnalytics('hatchpen.com', '/company/bws/sign_up', 'G-VXTF1YFZ8Q'),
    true
  )
})
