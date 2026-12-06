import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import {
  normalizeCompanySlug,
  validateCompanySlug,
  buildCompanyPath,
  buildCompanyUrl,
  buildCompanySignupPath,
  buildCompanySignupUrl,
  executeGetMyCompanyAccess,
  executeRequestCompanyAccess,
  executeVerifyCompanyRouteAccess,
  executeAdminListCompanyAccessRequests,
  executeAdminReviewCompanyAccessRequest,
  executeGetPublicCompanyStudioPreview,
  executeRegisterCompanySubUser,
  executeGetMySubUserArticleStudio,
} from '../src/server/companyAccess.ts'
import { generateAdminToken } from '../src/server/admin.ts'

function createInMemoryCompanyAccessDb() {
  const nowOld = '2026-01-01T00:00:00.000Z'
  const tables = {
    profiles: [
      {
        id: '00000000-0000-0000-0000-000000000001',
        clerk_user_id: 'user_alice',
        username: 'alice',
        display_name: 'Alice Writer',
        avatar_path: null,
        onboarding_completed: true,
        preferences: { signup_source: 'standard' },
        created_at: nowOld,
        updated_at: nowOld,
      },
      {
        id: '00000000-0000-0000-0000-000000000002',
        clerk_user_id: 'user_bob',
        username: 'bob',
        display_name: 'Bob Reader',
        avatar_path: null,
        onboarding_completed: true,
        preferences: { signup_source: 'standard' },
        created_at: nowOld,
        updated_at: nowOld,
      },
    ],
    company_access_requests: [],
    company_studio_members: [],
  }

  const buildQuery = (table) => {
    const state = {
      filters: [],
      action: 'select',
      payload: null,
      orderBy: null,
      limitCount: null,
    }

    const applyFilters = (rows) =>
      rows.filter((r) =>
        state.filters.every((f) => {
          if (f.op === 'eq') return r[f.col] === f.val
          if (f.op === 'neq') return r[f.col] !== f.val
          if (f.op === 'in') return Array.isArray(f.val) && f.val.includes(r[f.col])
          return true
        })
      )

    const run = async () => {
      const source = tables[table] || (tables[table] = [])
      if (state.action === 'insert') {
        const now = new Date().toISOString()
        const seq = source.length + 10
        const row = {
          id: `00000000-0000-0000-0000-${String(seq).padStart(12, '0')}`,
          created_at: now,
          updated_at: now,
          ...state.payload,
        }
        source.push(row)
        return { data: [row], error: null }
      }
      if (state.action === 'update') {
        const matched = applyFilters(source)
        const now = new Date().toISOString()
        for (const r of matched) {
          Object.assign(r, state.payload, { updated_at: now })
        }
        return { data: matched, error: null }
      }
      let result = [...applyFilters(source)]
      if (state.orderBy) {
        const { col, ascending } = state.orderBy
        result.sort((a, b) => {
          const av = String(a[col] || '')
          const bv = String(b[col] || '')
          return ascending ? av.localeCompare(bv) : bv.localeCompare(av)
        })
      }
      if (typeof state.limitCount === 'number') {
        result = result.slice(0, state.limitCount)
      }
      return { data: result, error: null }
    }

    const chain = {
      select() {
        return chain
      },
      insert(payload) {
        state.action = 'insert'
        state.payload = payload
        return chain
      },
      update(payload) {
        state.action = 'update'
        state.payload = payload
        return chain
      },
      eq(col, val) {
        state.filters.push({ op: 'eq', col, val })
        return chain
      },
      neq(col, val) {
        state.filters.push({ op: 'neq', col, val })
        return chain
      },
      in(col, val) {
        state.filters.push({ op: 'in', col, val })
        return chain
      },
      order(col, opts) {
        state.orderBy = { col, ascending: opts?.ascending !== false }
        return chain
      },
      limit(n) {
        state.limitCount = n
        return chain
      },
      async maybeSingle() {
        const res = await run()
        return { data: res.data[0] || null, error: res.error }
      },
      async single() {
        const res = await run()
        return { data: res.data[0] || null, error: res.error }
      },
      then(resolve, reject) {
        return run().then(resolve, reject)
      },
    }
    return chain
  }

  return {
    _tables: tables,
    from(table) {
      return buildQuery(table)
    },
  }
}

test('Company Access Slugs: normalizes and rejects reserved HatchPen routes', () => {
  assert.equal(normalizeCompanySlug('  Verbora Studio! '), 'verbora-studio')
  assert.equal(validateCompanySlug('Verbora'), 'verbora')
  assert.equal(buildCompanyPath('Verbora'), '/company/verbora')
  assert.equal(buildCompanyUrl('Verbora'), 'https://hatchpen.com/company/verbora')
  assert.equal(buildCompanySignupPath('Verbora'), '/company/verbora/sign_up')
  assert.equal(buildCompanySignupUrl('Verbora'), 'https://hatchpen.com/company/verbora/sign_up')

  assert.throws(() => validateCompanySlug('ab'), /3-50 characters/)
  assert.throws(() => validateCompanySlug('settings'), /reserved route name/)
  assert.throws(() => validateCompanySlug('secret-adminpanel'), /reserved route name/)
})

test('Company Access Workflow: Settings request -> Pending lock -> Admin approve -> Company URL unlocked', async () => {
  const adminClient = createInMemoryCompanyAccessDb()
  const { token: adminToken } = generateAdminToken()

  // 1. Initially Alice has no request and cannot access /company/verbora
  const initialAlice = await executeGetMyCompanyAccess({
    getAuthState: async () => ({ userId: 'user_alice' }),
    adminClient,
  })
  assert.equal(initialAlice.status, 'none')
  assert.equal(initialAlice.request, null)

  const preRequestVerify = await executeVerifyCompanyRouteAccess({
    getAuthState: async () => ({ userId: 'user_alice' }),
    adminClient,
    companySlug: 'verbora',
  })
  assert.equal(preRequestVerify.allowed, false)
  assert.equal(preRequestVerify.reason, 'forbidden')

  // 2. Alice submits a request from Settings
  const reqRes = await executeRequestCompanyAccess({
    getAuthState: async () => ({ userId: 'user_alice' }),
    adminClient,
    companyName: 'Verbora Studio',
    companySlug: 'verbora',
    note: 'Company workspace request',
  })
  assert.equal(reqRes.request.status, 'pending')
  assert.equal(reqRes.request.companySlug, 'verbora')
  assert.equal(reqRes.request.companyPath, '/company/verbora')

  // While pending, Alice still cannot access /company/verbora
  const pendingVerify = await executeVerifyCompanyRouteAccess({
    getAuthState: async () => ({ userId: 'user_alice' }),
    adminClient,
    companySlug: 'verbora',
  })
  assert.equal(pendingVerify.allowed, false)
  assert.equal(pendingVerify.reason, 'pending')

  // 3. HatchPen Admin sees the pending request
  const adminList = await executeAdminListCompanyAccessRequests({
    adminToken,
    adminClient,
  })
  assert.equal(adminList.requests.length, 1)
  assert.equal(adminList.requests[0].userUsername, 'alice')
  assert.equal(adminList.requests[0].status, 'pending')

  // Unauthorized admin token must be rejected
  await assert.rejects(
    () => executeAdminListCompanyAccessRequests({ adminToken: 'invalid-token', adminClient }),
    /Unauthorized/
  )

  // 4. HatchPen Admin approves Alice's request
  const approveRes = await executeAdminReviewCompanyAccessRequest({
    adminToken,
    requestId: reqRes.request.id,
    action: 'approve',
    adminClient,
  })
  assert.equal(approveRes.request.status, 'approved')

  // 5. Alice now has full access to /company/verbora as company_admin, while Bob does NOT
  const aliceApprovedVerify = await executeVerifyCompanyRouteAccess({
    getAuthState: async () => ({ userId: 'user_alice' }),
    adminClient,
    companySlug: 'verbora',
  })
  assert.equal(aliceApprovedVerify.allowed, true)
  assert.equal(aliceApprovedVerify.role, 'company_admin')
  assert.equal(aliceApprovedVerify.reason, 'approved')
  assert.equal(aliceApprovedVerify.companyName, 'Verbora Studio')

  const bobVerify = await executeVerifyCompanyRouteAccess({
    getAuthState: async () => ({ userId: 'user_bob' }),
    adminClient,
    companySlug: 'verbora',
  })
  assert.equal(bobVerify.allowed, false)
  assert.equal(bobVerify.role, null)
  assert.equal(bobVerify.reason, 'forbidden')

  // Public preview works ONLY for approved studio
  const approvedPreview = await executeGetPublicCompanyStudioPreview({
    adminClient,
    companySlug: 'verbora',
  })
  assert.equal(approvedPreview.approved, true)
  assert.equal(approvedPreview.companyName, 'Verbora Studio')

  const unknownPreview = await executeGetPublicCompanyStudioPreview({
    adminClient,
    companySlug: 'does-not-exist',
  })
  assert.equal(unknownPreview.approved, false)

  // Bob cannot hijack an already-approved slug
  await assert.rejects(
    () =>
      executeRequestCompanyAccess({
        getAuthState: async () => ({ userId: 'user_bob' }),
        adminClient,
        companyName: 'Verbora Fake',
        companySlug: 'verbora',
      }),
    /already assigned/
  )
})

test('Company Sub-User Signup: signed studio intent + standard ClerkSync binds only new studio sign-ups', async () => {
  const adminClient = createInMemoryCompanyAccessDb()
  const { token: adminToken } = generateAdminToken()
  const t0 = Date.now() - 15 * 60 * 1000 // visited /company/verbora/login 15 minutes ago
  const nowMs = Date.now()

  // Seed approved Verbora studio owned by Alice
  const reqRes = await executeRequestCompanyAccess({
    getAuthState: async () => ({ userId: 'user_alice' }),
    adminClient,
    companyName: 'Verbora Studio',
    companySlug: 'verbora',
  })
  await executeAdminReviewCompanyAccessRequest({
    adminToken,
    requestId: reqRes.request.id,
    action: 'approve',
    adminClient,
  })

  // Issue real HMAC-signed intent token from public studio preview
  const preview = await executeGetPublicCompanyStudioPreview({
    adminClient,
    companySlug: 'verbora',
    nowMs: t0,
  })
  assert.equal(preview.approved, true)
  assert.ok(preview.signupIntentToken && preview.signupIntentToken.includes('.'))

  // 0. Spoofed / invalid token must be rejected immediately
  const forgedAttempt = await executeRegisterCompanySubUser({
    getAuthState: async () => ({ userId: 'user_carol' }),
    adminClient,
    signupIntentToken: 'forged.invalid_sig',
    companySlug: 'verbora',
    nowMs,
  })
  assert.equal(forgedAttempt.registered, false)
  assert.equal(forgedAttempt.reason, 'invalid_intent')

  // 1. Pre-existing HatchPen user (Bob) or someone who signed up BEFORE visiting /company/verbora MUST NOT become sub-user
  const bobSignupAttempt = await executeRegisterCompanySubUser({
    getAuthState: async () => ({ userId: 'user_bob' }),
    adminClient,
    signupIntentToken: preview.signupIntentToken,
    companySlug: 'verbora',
    signupOriginPath: '/company/verbora/login',
    nowMs,
    getClerkUserCreatedAtMs: async () => t0 - 120_000, // created before visiting /company/verbora
  })
  assert.equal(bobSignupAttempt.registered, false)
  assert.equal(bobSignupAttempt.reason, 'existing_user_not_member')
  assert.equal(
    await executeGetMySubUserArticleStudio({ clerkUserId: 'user_bob', adminClient }),
    null
  )

  // 2. Company Admin (Alice) remains company_admin & does NOT show sub-user navbar link
  const aliceSignupAttempt = await executeRegisterCompanySubUser({
    getAuthState: async () => ({ userId: 'user_alice' }),
    adminClient,
    signupIntentToken: preview.signupIntentToken,
    companySlug: 'verbora',
    signupOriginPath: '/company/verbora',
    nowMs,
  })
  assert.equal(aliceSignupAttempt.role, 'company_admin')
  assert.equal(
    await executeGetMySubUserArticleStudio({ clerkUserId: 'user_alice', adminClient }),
    null
  )

  // 3. Brand new user (Carol) creates standard HatchPen profile via /sso-callback -> /onboarding after clicking Google on /company/verbora/login
  await adminClient
    .from('profiles')
    .insert({
      clerk_user_id: 'user_carol',
      username: 'carolwriter',
      display_name: 'Carol Writer',
      onboarding_completed: true,
      preferences: { signup_source: 'standard' },
      created_at: new Date(t0 + 20_000).toISOString(),
    })
    .single()

  const carolRes = await executeRegisterCompanySubUser({
    getAuthState: async () => ({ userId: 'user_carol' }),
    adminClient,
    signupIntentToken: preview.signupIntentToken,
    companySlug: 'verbora',
    signupOriginPath: '/company/verbora/login',
    nowMs,
    getClerkUserCreatedAtMs: async () => t0 + 15_000, // Clerk account created right after visiting studio URL
  })
  assert.equal(carolRes.registered, true)
  assert.equal(carolRes.role, 'sub_user')
  assert.equal(carolRes.reason, 'registered_sub_user')

  const carolRouteAccess = await executeVerifyCompanyRouteAccess({
    getAuthState: async () => ({ userId: 'user_carol' }),
    adminClient,
    companySlug: 'verbora',
  })
  assert.equal(carolRouteAccess.allowed, true)
  assert.equal(carolRouteAccess.role, 'sub_user')

  const carolNavStudio = await executeGetMySubUserArticleStudio({
    clerkUserId: 'user_carol',
    adminClient,
  })
  assert.deepEqual(carolNavStudio, {
    companyName: 'Verbora Studio',
    companySlug: 'verbora',
    companyPath: '/company/verbora',
  })

  // 4. Fail-closed: if Clerk age verification is required/configured and lookup fails (null), reject cleanly
  const failClosedRes = await executeRegisterCompanySubUser({
    getAuthState: async () => ({ userId: 'user_unverified_api' }),
    adminClient,
    signupIntentToken: preview.signupIntentToken,
    companySlug: 'verbora',
    nowMs,
    requireClerkAgeCheck: true,
    getClerkUserCreatedAtMs: async () => null,
  })
  assert.equal(failClosedRes.registered, false)
  assert.equal(failClosedRes.reason, 'existing_user_not_member')

  // 5. Architecture invariants: Google-only UI & untouched standard SSO
  const authModalTsx = fs.readFileSync(
    path.join(process.cwd(), 'src/components/AuthModal.tsx'),
    'utf8'
  )
  const loginTsx = fs.readFileSync(path.join(process.cwd(), 'src/routes/login.tsx'), 'utf8')
  const cardTsx = fs.readFileSync(
    path.join(process.cwd(), 'src/components/CompanyStudioAuthCard.tsx'),
    'utf8'
  )
  const ssoTsx = fs.readFileSync(
    path.join(process.cwd(), 'src/routes/sso-callback.tsx'),
    'utf8'
  )
  assert.ok(!authModalTsx.includes('<SignIn'), 'AuthModal must use Google-only auth')
  assert.ok(!loginTsx.includes('<SignIn'), 'login route must use Google-only auth')
  assert.ok(
    !cardTsx.includes('Continue with Email'),
    'CompanyStudioAuthCard must use Google-only auth'
  )
  assert.ok(
    !ssoTsx.includes('registerCompanySubUserServerFn') && !ssoTsx.includes('companySlug'),
    'sso-callback must stay standard without custom company routing'
  )
})

test('Company Access Migration PGlite: schema executes cleanly with unique slug & sub-user constraints', async () => {
  const db = new PGlite()
  await db.exec(`
    CREATE TABLE public.profiles (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      clerk_user_id TEXT UNIQUE NOT NULL,
      username TEXT UNIQUE NOT NULL
    );
  `)
  const requestsMigrationSql = fs.readFileSync(
    path.join(process.cwd(), 'supabase/migrations/20261204000038_company_access_requests.sql'),
    'utf8'
  )
  const membersMigrationSql = fs.readFileSync(
    path.join(process.cwd(), 'supabase/migrations/20261204000039_company_studio_members.sql'),
    'utf8'
  )
  await db.exec(requestsMigrationSql)
  await db.exec(membersMigrationSql)

  const profAdmin = await db.query(
    `INSERT INTO public.profiles (clerk_user_id, username) VALUES ('user_1', 'writer1') RETURNING id`
  )
  const profSub = await db.query(
    `INSERT INTO public.profiles (clerk_user_id, username) VALUES ('user_2', 'writer2') RETURNING id`
  )
  const adminProfileId = profAdmin.rows[0].id
  const subProfileId = profSub.rows[0].id

  const ins = await db.query(
    `INSERT INTO public.company_access_requests (profile_id, clerk_user_id, company_name, company_slug, status)
     VALUES ($1, 'user_1', 'Verbora', 'verbora', 'approved') RETURNING id, status`,
    [adminProfileId]
  )
  assert.equal(ins.rows[0].status, 'approved')
  const companyRequestId = ins.rows[0].id

  const mem = await db.query(
    `INSERT INTO public.company_studio_members (company_request_id, company_slug, profile_id, clerk_user_id, role, signup_origin_path)
     VALUES ($1, 'verbora', $2, 'user_2', 'sub_user', '/company/verbora/login') RETURNING role`,
    [companyRequestId, subProfileId]
  )
  assert.equal(mem.rows[0].role, 'sub_user')

  await assert.rejects(async () => {
    await db.query(
      `INSERT INTO public.company_studio_members (company_request_id, company_slug, profile_id, clerk_user_id, role)
       VALUES ($1, 'verbora', $2, 'user_2', 'sub_user')`,
      [companyRequestId, subProfileId]
    )
  })

  await assert.rejects(async () => {
    await db.query(
      `INSERT INTO public.company_access_requests (profile_id, clerk_user_id, company_name, company_slug)
       VALUES ($1, 'user_1', 'Invalid', 'Bad Slug!')`,
      [adminProfileId]
    )
  })
})
