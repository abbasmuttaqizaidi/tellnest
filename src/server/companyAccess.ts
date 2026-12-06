import crypto from 'node:crypto'
import { createServerFn } from '@tanstack/react-start'
import { auth } from '@clerk/tanstack-react-start/server'
import { createAdminClient } from '../lib/supabase/server.ts'
import { syncClerkUserToProfile } from '../lib/supabase/queries/authors.ts'
import { isValidAdminToken } from './admin.ts'

export type CompanyAccessStatus = 'none' | 'pending' | 'approved' | 'rejected'
export type CompanyStudioRole = 'company_admin' | 'sub_user'

export interface SubUserArticleStudioSummary {
  companyName: string
  companySlug: string
  companyPath: string
}

export interface PublicCompanyStudioPreview {
  exists: boolean
  approved: boolean
  companyName: string | null
  companySlug: string
  signupIntentToken: string | null
}

export interface CompanyAccessRecord {
  id: string
  profileId: string
  clerkUserId: string
  companyName: string
  companySlug: string
  companyPath: string
  companyUrl: string
  companySignupPath: string
  companySignupUrl: string
  note: string | null
  status: Exclude<CompanyAccessStatus, 'none'>
  adminNote: string | null
  reviewedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface AdminCompanyAccessRequestRow extends CompanyAccessRecord {
  userDisplayName: string
  userUsername: string
  userAvatarPath: string | null
}

const RESERVED_COMPANY_SLUGS = new Set([
  'admin',
  'api',
  'auth',
  'company',
  'default',
  'design-system',
  'discover',
  'following',
  'hatchpen',
  'library',
  'login',
  'logout',
  'notifications',
  'null',
  'onboarding',
  'pricing',
  'privacy',
  'profile',
  'public',
  'read',
  'root',
  'search',
  'secret-adminpanel',
  'settings',
  'sso-callback',
  'system',
  'terms',
  'undefined',
  'works',
  'write',
])

const COMPANY_SLUG_REGEX = /^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/

export function normalizeCompanySlug(input: string): string {
  return String(input || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function validateCompanySlug(rawInput: string): string {
  const slug = normalizeCompanySlug(rawInput)
  if (!COMPANY_SLUG_REGEX.test(slug)) {
    throw new Error(
      'Company URL slug must be 3-50 characters using lowercase letters, numbers, and hyphens only.'
    )
  }
  if (RESERVED_COMPANY_SLUGS.has(slug)) {
    throw new Error(`"${slug}" is a reserved route name and cannot be used as a company URL.`)
  }
  return slug
}

export function buildCompanyPath(companySlug: string): string {
  return `/company/${normalizeCompanySlug(companySlug)}`
}

export function buildCompanyUrl(companySlug: string, origin = 'https://hatchpen.com'): string {
  return `${origin.replace(/\/+$/, '')}${buildCompanyPath(companySlug)}`
}

export function buildCompanySignupPath(companySlug: string): string {
  return `${buildCompanyPath(companySlug)}/sign_up`
}

export function buildCompanySignupUrl(
  companySlug: string,
  origin = 'https://hatchpen.com'
): string {
  return `${origin.replace(/\/+$/, '')}${buildCompanySignupPath(companySlug)}`
}

function mapCompanyAccessRow(row: any): CompanyAccessRecord {
  const slug = String(row.company_slug || '')
  return {
    id: row.id,
    profileId: row.profile_id,
    clerkUserId: row.clerk_user_id,
    companyName: row.company_name,
    companySlug: slug,
    companyPath: buildCompanyPath(slug),
    companyUrl: buildCompanyUrl(slug),
    companySignupPath: buildCompanySignupPath(slug),
    companySignupUrl: buildCompanySignupUrl(slug),
    note: row.note || null,
    status: row.status === 'approved' || row.status === 'rejected' ? row.status : 'pending',
    adminNote: row.admin_note || null,
    reviewedAt: row.reviewed_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export async function executeGetMyCompanyAccess(deps: {
  getAuthState: () => Promise<{ userId: string | null } | null>
  adminClient?: any
}): Promise<{ status: CompanyAccessStatus; request: CompanyAccessRecord | null }> {
  const authState = await deps.getAuthState()
  if (!authState?.userId) {
    throw new Error('UNAUTHORIZED: Authentication required.')
  }

  const admin = (deps.adminClient || createAdminClient()) as any
  const { data: profile } = await admin
    .from('profiles')
    .select('id')
    .eq('clerk_user_id', authState.userId)
    .maybeSingle()

  if (!profile) {
    return { status: 'none', request: null }
  }

  const { data: row, error } = await admin
    .from('company_access_requests')
    .select('*')
    .eq('profile_id', profile.id)
    .maybeSingle()

  if (error) {
    throw new Error(`Failed to load company access status: ${error.message}`)
  }
  if (!row) {
    return { status: 'none', request: null }
  }

  const mapped = mapCompanyAccessRow(row)
  return { status: mapped.status, request: mapped }
}

export async function executeRequestCompanyAccess(deps: {
  getAuthState: () => Promise<{ userId: string | null } | null>
  adminClient?: any
  companyName: string
  companySlug?: string
  note?: string | null
}): Promise<{ request: CompanyAccessRecord }> {
  const authState = await deps.getAuthState()
  if (!authState?.userId) {
    throw new Error('UNAUTHORIZED: Authentication required.')
  }

  const cleanCompanyName = String(deps.companyName || '').trim()
  if (cleanCompanyName.length < 2) {
    throw new Error('Company Name must be at least 2 characters.')
  }
  const cleanSlug = validateCompanySlug(deps.companySlug || cleanCompanyName)
  const cleanNote = String(deps.note || '').trim() || null

  const admin = (deps.adminClient || createAdminClient()) as any
  const { data: profile, error: profErr } = await admin
    .from('profiles')
    .select('id')
    .eq('clerk_user_id', authState.userId)
    .maybeSingle()

  if (profErr || !profile) {
    throw new Error('User profile not found. Please complete onboarding first.')
  }

  const { data: existingOwn } = await admin
    .from('company_access_requests')
    .select('*')
    .eq('profile_id', profile.id)
    .maybeSingle()

  if (existingOwn?.status === 'approved') {
    throw new Error('Your company access request has already been approved.')
  }

  const { data: collidingApproved } = await admin
    .from('company_access_requests')
    .select('id')
    .eq('company_slug', cleanSlug)
    .eq('status', 'approved')
    .neq('profile_id', profile.id)
    .maybeSingle()

  if (collidingApproved) {
    throw new Error('This company URL slug is already assigned to another approved account.')
  }

  const upsertPayload = {
    profile_id: profile.id,
    clerk_user_id: authState.userId,
    company_name: cleanCompanyName,
    company_slug: cleanSlug,
    note: cleanNote,
    status: 'pending',
    admin_note: null,
    reviewed_at: null,
  }

  if (existingOwn) {
    const { data: updated, error: updErr } = await admin
      .from('company_access_requests')
      .update(upsertPayload)
      .eq('id', existingOwn.id)
      .select('*')
      .single()

    if (updErr || !updated) {
      throw new Error(`Failed to submit request: ${updErr?.message || 'Unknown error'}`)
    }
    return { request: mapCompanyAccessRow(updated) }
  }

  const { data: inserted, error: insErr } = await admin
    .from('company_access_requests')
    .insert(upsertPayload)
    .select('*')
    .single()

  if (insErr || !inserted) {
    throw new Error(`Failed to submit request: ${insErr?.message || 'Unknown error'}`)
  }

  return { request: mapCompanyAccessRow(inserted) }
}

async function findApprovedStudioBySlug(admin: any, rawSlug: string) {
  const slug = normalizeCompanySlug(rawSlug)
  if (!slug || !COMPANY_SLUG_REGEX.test(slug)) {
    return null
  }
  const { data } = await admin
    .from('company_access_requests')
    .select('id, profile_id, clerk_user_id, company_name, company_slug, status, reviewed_at')
    .eq('company_slug', slug)
    .eq('status', 'approved')
    .maybeSingle()
  return data || null
}

function getConfiguredClerkSecretKeys(explicitKey?: string | null): string[] {
  return Array.from(
    new Set(
      [explicitKey, process.env.CLERK_SECRET_KEY, process.env.CLERK_LIVE_SECRET_KEY]
        .map((k) => String(k || '').trim())
        .filter(Boolean)
    )
  )
}

async function fetchClerkUserCreatedAtMs(
  clerkUserId: string,
  clerkSecretKey?: string | null
): Promise<number | null> {
  const keys = getConfiguredClerkSecretKeys(clerkSecretKey)
  if (keys.length === 0 || !clerkUserId) return null

  for (const key of keys) {
    try {
      const res = await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(clerkUserId)}`, {
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
        },
      })
      if (!res.ok) continue
      const payload = (await res.json()) as { created_at?: number | string | null }
      if (typeof payload?.created_at === 'number') return payload.created_at
      if (typeof payload?.created_at === 'string') {
        const parsed = Date.parse(payload.created_at)
        if (!Number.isNaN(parsed)) return parsed
      }
    } catch {
      // Try next configured Clerk key
    }
  }
  return null
}

function getStudioIntentSigningSecret(explicitSecret?: string | null): string {
  const candidates = [
    explicitSecret,
    process.env.ADMIN_SECRET_KEY,
    process.env.CLERK_SECRET_KEY,
    process.env.CLERK_LIVE_SECRET_KEY,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  ]
  for (const val of candidates) {
    const trimmed = String(val || '').trim()
    if (trimmed) return trimmed
  }
  return 'hatchpen-local-studio-intent-secret'
}

export function issueStudioSignupIntentToken(
  companyRequestId: string,
  companySlug: string,
  issuedAtMs = Date.now(),
  explicitSecret?: string | null
): string {
  const cleanSlug = normalizeCompanySlug(companySlug)
  const payloadObj = {
    r: String(companyRequestId || '').trim(),
    s: cleanSlug,
    t: Math.floor(issuedAtMs),
    n: crypto.randomBytes(6).toString('hex'),
  }
  const encoded = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url')
  const sig = crypto
    .createHmac('sha256', getStudioIntentSigningSecret(explicitSecret))
    .update(encoded)
    .digest('hex')
  return `${encoded}.${sig}`
}

export function verifyStudioSignupIntentToken(
  token: string | null | undefined,
  options?: {
    expectedSlug?: string | null
    nowMs?: number
    maxAgeMs?: number
    explicitSecret?: string | null
  }
): { companyRequestId: string; companySlug: string; issuedAtMs: number } | null {
  try {
    const raw = String(token || '').trim()
    const dotIdx = raw.indexOf('.')
    if (dotIdx <= 0) return null
    const encoded = raw.slice(0, dotIdx)
    const sig = raw.slice(dotIdx + 1)
    if (!encoded || !sig) return null

    const expectedSig = crypto
      .createHmac('sha256', getStudioIntentSigningSecret(options?.explicitSecret))
      .update(encoded)
      .digest('hex')

    const sigBuf = Buffer.from(sig, 'utf8')
    const expectedBuf = Buffer.from(expectedSig, 'utf8')
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null
    }

    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      r?: string
      s?: string
      t?: number
    }
    const cleanSlug = normalizeCompanySlug(parsed?.s || '')
    const requestId = String(parsed?.r || '').trim()
    const issuedAtMs = Number(parsed?.t)
    if (!requestId || !cleanSlug || !Number.isFinite(issuedAtMs)) return null

    if (options?.expectedSlug && normalizeCompanySlug(options.expectedSlug) !== cleanSlug) {
      return null
    }

    const nowMs = options?.nowMs ?? Date.now()
    const maxAgeMs = options?.maxAgeMs ?? MAX_SUB_USER_SIGNUP_AGE_MS
    if (nowMs - issuedAtMs > maxAgeMs || issuedAtMs - nowMs > 60_000) {
      return null
    }

    return { companyRequestId: requestId, companySlug: cleanSlug, issuedAtMs }
  } catch {
    return null
  }
}

export async function executeGetPublicCompanyStudioPreview(deps: {
  adminClient?: any
  companySlug: string
  nowMs?: number
  intentSecret?: string | null
}): Promise<PublicCompanyStudioPreview> {
  const slug = normalizeCompanySlug(deps.companySlug)
  if (!slug || !COMPANY_SLUG_REGEX.test(slug)) {
    return {
      exists: false,
      approved: false,
      companyName: null,
      companySlug: slug,
      signupIntentToken: null,
    }
  }

  const admin = (deps.adminClient || createAdminClient()) as any
  const approvedStudio = await findApprovedStudioBySlug(admin, slug)
  if (!approvedStudio) {
    return {
      exists: false,
      approved: false,
      companyName: null,
      companySlug: slug,
      signupIntentToken: null,
    }
  }

  const signupIntentToken = issueStudioSignupIntentToken(
    approvedStudio.id,
    approvedStudio.company_slug,
    deps.nowMs ?? Date.now(),
    deps.intentSecret
  )

  return {
    exists: true,
    approved: true,
    companyName: approvedStudio.company_name,
    companySlug: approvedStudio.company_slug,
    signupIntentToken,
  }
}

export async function executeGetMySubUserArticleStudio(deps: {
  clerkUserId: string | null | undefined
  adminClient?: any
}): Promise<SubUserArticleStudioSummary | null> {
  const clerkUserId = String(deps.clerkUserId || '').trim()
  if (!clerkUserId) return null

  const admin = (deps.adminClient || createAdminClient()) as any
  const { data: memberships } = await admin
    .from('company_studio_members')
    .select('company_request_id, company_slug, created_at')
    .eq('clerk_user_id', clerkUserId)
    .order('created_at', { ascending: false })
    .limit(5)

  for (const membership of memberships || []) {
    const { data: studio } = await admin
      .from('company_access_requests')
      .select('id, clerk_user_id, company_name, company_slug, status')
      .eq('id', membership.company_request_id)
      .eq('status', 'approved')
      .maybeSingle()

    if (studio && studio.clerk_user_id !== clerkUserId) {
      return {
        companyName: studio.company_name,
        companySlug: studio.company_slug,
        companyPath: buildCompanyPath(studio.company_slug),
      }
    }
  }

  return null
}

const MAX_SUB_USER_SIGNUP_AGE_MS = 45 * 60 * 1000
const INTENT_CREATION_CLOCK_SKEW_MS = 60_000

export async function executeRegisterCompanySubUser(deps: {
  getAuthState: () => Promise<{ userId: string | null } | null>
  adminClient?: any
  signupIntentToken: string
  companySlug?: string
  signupOriginPath?: string | null
  username?: string
  displayName?: string
  avatarUrl?: string | null
  email?: string | null
  clerkSecretKey?: string | null
  intentSecret?: string | null
  requireClerkAgeCheck?: boolean
  ensureProfile?: (params: {
    clerkUserId: string
    username: string
    displayName: string
    avatarUrl?: string | null
    email?: string | null
    onboardingCompleted?: boolean
    signupSource?: 'reader_gate' | 'standard'
  }) => Promise<any>
  getClerkUserCreatedAtMs?: (clerkUserId: string) => Promise<number | null>
  nowMs?: number
  maxSignupAgeMs?: number
}): Promise<{
  registered: boolean
  role: CompanyStudioRole | null
  reason:
    | 'unauthenticated'
    | 'invalid_intent'
    | 'studio_not_found'
    | 'already_company_admin'
    | 'already_sub_user'
    | 'registered_sub_user'
    | 'existing_user_not_member'
  companyName: string | null
  companySlug: string
}> {
  const nowMs = deps.nowMs ?? Date.now()
  const maxAgeMs = deps.maxSignupAgeMs ?? MAX_SUB_USER_SIGNUP_AGE_MS

  const verifiedIntent = verifyStudioSignupIntentToken(deps.signupIntentToken, {
    expectedSlug: deps.companySlug || undefined,
    nowMs,
    maxAgeMs,
    explicitSecret: deps.intentSecret,
  })
  if (!verifiedIntent) {
    return {
      registered: false,
      role: null,
      reason: 'invalid_intent',
      companyName: null,
      companySlug: normalizeCompanySlug(deps.companySlug || ''),
    }
  }

  const slug = verifiedIntent.companySlug
  const authState = await deps.getAuthState()
  if (!authState?.userId) {
    return {
      registered: false,
      role: null,
      reason: 'unauthenticated',
      companyName: null,
      companySlug: slug,
    }
  }

  const admin = (deps.adminClient || createAdminClient()) as any
  const approvedStudio = await findApprovedStudioBySlug(admin, slug)
  if (!approvedStudio || approvedStudio.id !== verifiedIntent.companyRequestId) {
    return {
      registered: false,
      role: null,
      reason: 'studio_not_found',
      companyName: null,
      companySlug: slug,
    }
  }

  // Company Admin keeps their admin ownership and is never converted into a sub-user.
  if (approvedStudio.clerk_user_id === authState.userId) {
    return {
      registered: false,
      role: 'company_admin',
      reason: 'already_company_admin',
      companyName: approvedStudio.company_name,
      companySlug: approvedStudio.company_slug,
    }
  }

  // Existing sub-user membership for this exact studio
  const { data: existingMembership } = await admin
    .from('company_studio_members')
    .select('id, role')
    .eq('company_request_id', approvedStudio.id)
    .eq('clerk_user_id', authState.userId)
    .maybeSingle()

  if (existingMembership) {
    return {
      registered: false,
      role: 'sub_user',
      reason: 'already_sub_user',
      companyName: approvedStudio.company_name,
      companySlug: approvedStudio.company_slug,
    }
  }

  const hasClerkSecret = getConfiguredClerkSecretKeys(deps.clerkSecretKey).length > 0
  const requireClerkCheck = deps.requireClerkAgeCheck ?? hasClerkSecret

  // Check Clerk account creation time against the signed intent timestamp:
  // only brand-new accounts created AFTER visiting /company/<slug> can become sub-users.
  const clerkCreatedAtMs = await (
    deps.getClerkUserCreatedAtMs ||
    ((id: string) => fetchClerkUserCreatedAtMs(id, deps.clerkSecretKey))
  )(authState.userId)

  if (typeof clerkCreatedAtMs === 'number') {
    if (
      nowMs - clerkCreatedAtMs > maxAgeMs ||
      clerkCreatedAtMs < verifiedIntent.issuedAtMs - INTENT_CREATION_CLOCK_SKEW_MS
    ) {
      return {
        registered: false,
        role: null,
        reason: 'existing_user_not_member',
        companyName: approvedStudio.company_name,
        companySlug: approvedStudio.company_slug,
      }
    }
  } else if (requireClerkCheck) {
    // Fail-closed when Clerk verification is configured/required but API lookup failed
    return {
      registered: false,
      role: null,
      reason: 'existing_user_not_member',
      companyName: approvedStudio.company_name,
      companySlug: approvedStudio.company_slug,
    }
  }

  let { data: profile } = await admin
    .from('profiles')
    .select('id, clerk_user_id, created_at')
    .eq('clerk_user_id', authState.userId)
    .maybeSingle()

  if (profile) {
    if (profile.id === approvedStudio.profile_id) {
      return {
        registered: false,
        role: 'company_admin',
        reason: 'already_company_admin',
        companyName: approvedStudio.company_name,
        companySlug: approvedStudio.company_slug,
      }
    }

    const profileCreatedAtMs = profile.created_at ? Date.parse(profile.created_at) : Number.NaN
    const profileExistedBeforeIntent =
      Number.isNaN(profileCreatedAtMs) ||
      profileCreatedAtMs < verifiedIntent.issuedAtMs - INTENT_CREATION_CLOCK_SKEW_MS

    if (profileExistedBeforeIntent) {
      return {
        registered: false,
        role: null,
        reason: 'existing_user_not_member',
        companyName: approvedStudio.company_name,
        companySlug: approvedStudio.company_slug,
      }
    }
  } else {
    // Brand new HatchPen user: persist primary user into HatchPen `profiles` table if not synced yet.
    const profileCreator = deps.ensureProfile || syncClerkUserToProfile
    const fallbackUsername =
      String(deps.username || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '') || `user_${authState.userId.slice(-8)}`
    profile = await profileCreator({
      clerkUserId: authState.userId,
      username: fallbackUsername,
      displayName: String(deps.displayName || '').trim() || 'HatchPen Author',
      avatarUrl: deps.avatarUrl || '/unisex-avatar.svg',
      email: deps.email || undefined,
      onboardingCompleted: false,
      signupSource: 'standard',
    })
  }

  if (!profile?.id) {
    throw new Error('Failed to resolve HatchPen profile for sub-user registration.')
  }

  const originPath =
    String(deps.signupOriginPath || '').trim() || buildCompanyPath(approvedStudio.company_slug)

  const { error: insertErr } = await admin
    .from('company_studio_members')
    .insert({
      company_request_id: approvedStudio.id,
      company_slug: approvedStudio.company_slug,
      profile_id: profile.id,
      clerk_user_id: authState.userId,
      role: 'sub_user',
      signup_origin_path: originPath,
    })

  if (
    insertErr &&
    !(
      insertErr.code === '23505' ||
      String(insertErr.message || '').toLowerCase().includes('duplicate') ||
      String(insertErr.message || '').toLowerCase().includes('unique')
    )
  ) {
    throw new Error(`Failed to register studio sub-user: ${insertErr.message}`)
  }

  return {
    registered: true,
    role: 'sub_user',
    reason: 'registered_sub_user',
    companyName: approvedStudio.company_name,
    companySlug: approvedStudio.company_slug,
  }
}

export async function executeVerifyCompanyRouteAccess(deps: {
  getAuthState: () => Promise<{ userId: string | null } | null>
  adminClient?: any
  companySlug: string
}): Promise<{
  allowed: boolean
  role: CompanyStudioRole | null
  reason: 'approved' | 'pending' | 'rejected' | 'unauthenticated' | 'forbidden'
  companyName: string | null
  companySlug: string
  approvedAt: string | null
}> {
  const slug = normalizeCompanySlug(deps.companySlug)
  const authState = await deps.getAuthState()
  if (!authState?.userId) {
    return {
      allowed: false,
      role: null,
      reason: 'unauthenticated',
      companyName: null,
      companySlug: slug,
      approvedAt: null,
    }
  }

  if (!slug || !COMPANY_SLUG_REGEX.test(slug)) {
    return {
      allowed: false,
      role: null,
      reason: 'forbidden',
      companyName: null,
      companySlug: slug,
      approvedAt: null,
    }
  }

  const admin = (deps.adminClient || createAdminClient()) as any

  // 1. Check if caller owns the request as Company Admin
  const { data: ownRequest } = await admin
    .from('company_access_requests')
    .select('id, company_name, company_slug, status, reviewed_at')
    .eq('clerk_user_id', authState.userId)
    .eq('company_slug', slug)
    .maybeSingle()

  if (ownRequest) {
    if (ownRequest.status !== 'approved') {
      return {
        allowed: false,
        role: null,
        reason: ownRequest.status === 'rejected' ? 'rejected' : 'pending',
        companyName: ownRequest.company_name,
        companySlug: ownRequest.company_slug,
        approvedAt: null,
      }
    }
    return {
      allowed: true,
      role: 'company_admin',
      reason: 'approved',
      companyName: ownRequest.company_name,
      companySlug: ownRequest.company_slug,
      approvedAt: ownRequest.reviewed_at || null,
    }
  }

  // 2. Check if caller is a registered sub-user of this approved studio
  const approvedStudio = await findApprovedStudioBySlug(admin, slug)
  if (approvedStudio) {
    const { data: membership } = await admin
      .from('company_studio_members')
      .select('id, created_at')
      .eq('company_request_id', approvedStudio.id)
      .eq('clerk_user_id', authState.userId)
      .maybeSingle()

    if (membership) {
      return {
        allowed: true,
        role: 'sub_user',
        reason: 'approved',
        companyName: approvedStudio.company_name,
        companySlug: approvedStudio.company_slug,
        approvedAt: membership.created_at || approvedStudio.reviewed_at || null,
      }
    }
  }

  return {
    allowed: false,
    role: null,
    reason: 'forbidden',
    companyName: approvedStudio?.company_name || null,
    companySlug: slug,
    approvedAt: null,
  }
}

export async function executeAdminListCompanyAccessRequests(deps: {
  adminToken: string
  adminClient?: any
}): Promise<{ requests: AdminCompanyAccessRequestRow[] }> {
  if (!isValidAdminToken(deps.adminToken)) {
    throw new Error('Unauthorized: Valid admin authentication token required.')
  }

  const admin = (deps.adminClient || createAdminClient()) as any
  const { data: rows, error } = await admin
    .from('company_access_requests')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) {
    throw new Error(`Failed to fetch company access requests: ${error.message}`)
  }

  const list = rows || []
  const profileIds = Array.from(new Set(list.map((r: any) => r.profile_id).filter(Boolean)))
  const profileMap = new Map<string, any>()

  if (profileIds.length > 0) {
    const { data: profiles } = await admin
      .from('profiles')
      .select('id, username, display_name, avatar_path')
      .in('id', profileIds)
    for (const p of profiles || []) {
      profileMap.set(p.id, p)
    }
  }

  const mapped: AdminCompanyAccessRequestRow[] = list.map((r: any) => {
    const base = mapCompanyAccessRow(r)
    const p = profileMap.get(r.profile_id)
    return {
      ...base,
      userDisplayName: p?.display_name || p?.username || 'HatchPen User',
      userUsername: p?.username || 'member',
      userAvatarPath: p?.avatar_path || null,
    }
  })

  // Sort pending first, then newest
  mapped.sort((a, b) => {
    if (a.status === 'pending' && b.status !== 'pending') return -1
    if (a.status !== 'pending' && b.status === 'pending') return 1
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  })

  return { requests: mapped }
}

export async function executeAdminReviewCompanyAccessRequest(deps: {
  adminToken: string
  requestId: string
  action: 'approve' | 'reject'
  adminNote?: string | null
  adminClient?: any
}): Promise<{ request: CompanyAccessRecord }> {
  if (!isValidAdminToken(deps.adminToken)) {
    throw new Error('Unauthorized: Valid admin authentication token required.')
  }
  const requestId = String(deps.requestId || '').trim()
  if (!requestId) {
    throw new Error('requestId is required.')
  }

  const admin = (deps.adminClient || createAdminClient()) as any
  const { data: existing, error: fetchErr } = await admin
    .from('company_access_requests')
    .select('*')
    .eq('id', requestId)
    .maybeSingle()

  if (fetchErr || !existing) {
    throw new Error('Company access request not found.')
  }

  if (deps.action === 'approve') {
    const { data: colliding } = await admin
      .from('company_access_requests')
      .select('id')
      .eq('company_slug', existing.company_slug)
      .eq('status', 'approved')
      .neq('id', existing.id)
      .maybeSingle()

    if (colliding) {
      throw new Error(
        `Cannot approve: the company URL "/company/${existing.company_slug}" is already approved for another user.`
      )
    }
  }

  const nextStatus = deps.action === 'approve' ? 'approved' : 'rejected'
  const { data: updated, error: updErr } = await admin
    .from('company_access_requests')
    .update({
      status: nextStatus,
      admin_note: deps.adminNote?.trim() || null,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', existing.id)
    .select('*')
    .single()

  if (updErr || !updated) {
    throw new Error(`Failed to update request: ${updErr?.message || 'Unknown error'}`)
  }

  return { request: mapCompanyAccessRow(updated) }
}

// ============================================================================
// TANSTACK SERVER FUNCTIONS
// ============================================================================

export const getMyCompanyAccessServerFn = createServerFn({ method: 'GET' }).handler(async () => {
  return executeGetMyCompanyAccess({
    getAuthState: async () => await auth(),
  })
})

export const requestCompanyAccessServerFn = createServerFn({ method: 'POST' })
  .validator((params: { companyName: string; companySlug?: string; note?: string | null }) => params)
  .handler(async ({ data }) => {
    return executeRequestCompanyAccess({
      getAuthState: async () => await auth(),
      companyName: data?.companyName || '',
      companySlug: data?.companySlug,
      note: data?.note,
    })
  })

export const getPublicCompanyStudioPreviewServerFn = createServerFn({ method: 'GET' })
  .validator((params: { companySlug: string }) => ({
    companySlug: String(params?.companySlug || ''),
  }))
  .handler(async ({ data }) => {
    return executeGetPublicCompanyStudioPreview({
      companySlug: data.companySlug,
    })
  })

export const registerCompanySubUserServerFn = createServerFn({ method: 'POST' })
  .validator(
    (params: {
      signupIntentToken: string
      companySlug?: string
      signupOriginPath?: string | null
      username?: string
      displayName?: string
      avatarUrl?: string | null
      email?: string | null
    }) => params
  )
  .handler(async ({ data }) => {
    return executeRegisterCompanySubUser({
      getAuthState: async () => await auth(),
      signupIntentToken: data?.signupIntentToken || '',
      companySlug: data?.companySlug,
      signupOriginPath: data?.signupOriginPath,
      username: data?.username,
      displayName: data?.displayName,
      avatarUrl: data?.avatarUrl,
      email: data?.email,
    })
  })

export const getMySubUserArticleStudioServerFn = createServerFn({ method: 'GET' }).handler(
  async () => {
    const authState = await auth()
    if (!authState?.userId) return null
    return executeGetMySubUserArticleStudio({
      clerkUserId: authState.userId,
    })
  }
)

export const verifyCompanyRouteAccessServerFn = createServerFn({ method: 'GET' })
  .validator((params: { companySlug: string }) => ({
    companySlug: String(params?.companySlug || ''),
  }))
  .handler(async ({ data }) => {
    return executeVerifyCompanyRouteAccess({
      getAuthState: async () => await auth(),
      companySlug: data.companySlug,
    })
  })

export const adminListCompanyAccessRequestsServerFn = createServerFn({ method: 'POST' })
  .validator((params: { adminToken: string }) => ({
    adminToken: String(params?.adminToken || ''),
  }))
  .handler(async ({ data }) => {
    return executeAdminListCompanyAccessRequests({
      adminToken: data.adminToken,
    })
  })

export const adminReviewCompanyAccessRequestServerFn = createServerFn({ method: 'POST' })
  .validator(
    (params: {
      adminToken: string
      requestId: string
      action: 'approve' | 'reject'
      adminNote?: string | null
    }) => params
  )
  .handler(async ({ data }) => {
    return executeAdminReviewCompanyAccessRequest({
      adminToken: data.adminToken,
      requestId: data.requestId,
      action: data.action === 'reject' ? 'reject' : 'approve',
      adminNote: data.adminNote,
    })
  })
