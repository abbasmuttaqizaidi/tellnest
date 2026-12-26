import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

test('AnimatedHero Architecture: 8-second single-stage GSAP timeline, shared morphing vessel, and session/reduced-motion behavior', () => {
  const hookSrc = fs.readFileSync(
    path.resolve('src/components/hero/AnimatedHero/useHeroTimeline.ts'),
    'utf8'
  )
  assert.ok(hookSrc.includes('HERO_TIMELINE_DURATION_SEC = 8.0'))
  assert.ok(hookSrc.includes("tl.addLabel('search'"))
  assert.ok(hookSrc.includes("tl.addLabel('readers'"))
  assert.ok(hookSrc.includes("tl.addLabel('writers'"))
  assert.ok(hookSrc.includes("tl.addLabel('connection'"))
  assert.ok(hookSrc.includes("tl.addLabel('brand'"))
  assert.ok(hookSrc.includes('gsap.context('))
  assert.ok(hookSrc.includes('ctx.revert()'))
  assert.ok(hookSrc.includes('MorphSVGPlugin'))
  assert.ok(hookSrc.includes('prefers-reduced-motion: reduce'))
  assert.ok(!hookSrc.includes('sessionStorage'))

  const heroSrc = fs.readFileSync(
    path.resolve('src/components/hero/AnimatedHero/AnimatedHero.tsx'),
    'utf8'
  )
  assert.ok(heroSrc.includes('data-ah-vessel'))
  assert.ok(heroSrc.includes('<SearchObject'))
  assert.ok(heroSrc.includes('<CentralCoverLayer'))
  assert.ok(heroSrc.includes('<ManuscriptObject'))
  assert.ok(heroSrc.includes('<AudienceComposition'))
  assert.ok(heroSrc.includes('<ConnectionBridge'))
  assert.ok(heroSrc.includes('<BrandReveal'))

  const brandSrc = fs.readFileSync(
    path.resolve('src/components/hero/AnimatedHero/BrandReveal.tsx'),
    'utf8'
  )
  assert.ok(brandSrc.includes('HatchpenLogo'))
  assert.ok(brandSrc.includes('Where stories find'))
  assert.ok(brandSrc.includes('Explore Stories'))
  assert.ok(brandSrc.includes('Start Writing'))

  const publicHomeSrc = fs.readFileSync(
    path.resolve('src/components/home/PublicHome.tsx'),
    'utf8'
  )
  assert.ok(publicHomeSrc.includes('<AnimatedHero'))
  assert.ok(publicHomeSrc.includes('showSkeleton={false}'))
})
