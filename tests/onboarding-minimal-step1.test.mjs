import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { resolveOnboardingDisplayName } from '../src/lib/authSession.ts'

test('resolveOnboardingDisplayName uses Google/Clerk name first and falls back to penName', () => {
  assert.strictEqual(
    resolveOnboardingDisplayName({ fullName: 'Aria Sterling', firstName: 'Aria', lastName: 'Sterling' }, 'aria_writes'),
    'Aria Sterling'
  )
  assert.strictEqual(
    resolveOnboardingDisplayName({ fullName: '', firstName: 'Aria', lastName: 'Sterling' }, 'aria_writes'),
    'Aria Sterling'
  )
  assert.strictEqual(
    resolveOnboardingDisplayName({ fullName: null, firstName: 'Aria', lastName: null }, 'aria_writes'),
    'Aria'
  )
  assert.strictEqual(
    resolveOnboardingDisplayName({ fullName: '   ', firstName: '', lastName: null }, 'aria_writes'),
    'aria_writes'
  )
  assert.strictEqual(resolveOnboardingDisplayName(undefined, '  pen_handle  '), 'pen_handle')
})

test('Onboarding Step 1 in both /onboarding and UserOnboardingModal shows only Official Pen Name input', () => {
  const onboardingRouteCode = fs.readFileSync(path.resolve('src/routes/onboarding.tsx'), 'utf-8')
  const onboardingModalCode = fs.readFileSync(path.resolve('src/components/UserOnboardingModal.tsx'), 'utf-8')
  const authorsServerCode = fs.readFileSync(path.resolve('src/server/authors.ts'), 'utf-8')

  for (const [label, code] of [
    ['onboarding.tsx', onboardingRouteCode],
    ['UserOnboardingModal.tsx', onboardingModalCode],
  ]) {
    assert.ok(
      code.includes('Official Pen Name'),
      `${label} must show Official Pen Name label on Step 1`
    )
    assert.ok(
      code.includes('resolveOnboardingDisplayName('),
      `${label} must use shared resolveOnboardingDisplayName helper`
    )
    assert.ok(
      !code.includes('Pronouns') && !code.includes('PRONOUN_OPTIONS'),
      `${label} must not render Pronouns field on Step 1`
    )
    assert.ok(
      !code.includes('GENDER_OPTIONS') && !code.includes('>Gender'),
      `${label} must not render Gender field on Step 1`
    )
    assert.ok(
      !code.includes('Display Name'),
      `${label} must not render Display Name input on Step 1`
    )
    assert.ok(
      code.includes('min-h-[42px]') && code.includes('text-base sm:'),
      `${label} must preserve responsive mobile & desktop input sizing`
    )
  }

  assert.ok(
    authorsServerCode.includes('pronouns?: string') && authorsServerCode.includes('gender?: string'),
    'saveUserOnboardingServerFn validator must keep pronouns and gender optional'
  )
})
