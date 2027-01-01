import { createServerFn } from '@tanstack/react-start'
import { createAdminClient } from '../lib/supabase/server.ts'
import { isValidAdminToken } from './admin.ts'
import {
  DAYS_PER_MONTH,
  calculatePlacementEstimate,
  checkPromotionPlacementEligibility,
  type PromotionPlacement,
} from '../lib/promotions.ts'
import { isReligiousWork } from '../lib/discover/filters.ts'

export interface RazorpayConfig {
  keyId: string
  keySecret: string
  webhookSecret: string
  checkoutConfigId?: string
  isTestMode: boolean
}

export interface RazorpayClientLike {
  orders: {
    create: (params: {
      amount: number
      currency: string
      receipt: string
      notes?: Record<string, string>
      checkout_config_id?: string
    }) => Promise<{
      id: string
      amount: number
      currency: string
      receipt?: string
      status?: string
    }>
  }
}

export interface RazorpayDependencies {
  createAdminClient?: () => any
  getAuthState?: () => Promise<{ userId?: string | null } | null>
  getConfig?: () => RazorpayConfig | null
  createRazorpayClient?: (config: RazorpayConfig) => RazorpayClientLike
  verifyAdminToken?: (token: string) => boolean
}

export interface LocalTestPromotionSummary {
  id: string
  workId: string
  workTitle: string
  placement: PromotionPlacement
  amountInr: number
  startsAt: string | null
  endsAt: string | null
}

export interface ActiveWorkPromotion {
  id: string
  workId: string | null
  placement: PromotionPlacement
  amountInr: number
  isTestMode: boolean
  startsAt: string
  endsAt: string
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function resolveRazorpayConfigFromEnv(
  env: Record<string, string | undefined> = typeof process !== 'undefined' ? process.env : {}
): RazorpayConfig | null {
  const keyId = (env.RAZORPAY_KEY_ID || '').trim()
  const keySecret = (env.RAZORPAY_KEY_SECRET || '').trim()
  const webhookSecret = (env.RAZORPAY_WEBHOOK_SECRET || '').trim()
  const checkoutConfigId = (env.RAZORPAY_CHECKOUT_CONFIG_ID || '').trim() || undefined

  if (!keyId || !keySecret) {
    return null
  }

  return {
    keyId,
    keySecret,
    webhookSecret,
    ...(checkoutConfigId ? { checkoutConfigId } : {}),
    isTestMode: keyId.startsWith('rzp_test_'),
  }
}

export function isServerRazorpayTestMode(): boolean {
  const keyId = (typeof process !== 'undefined' ? process.env?.RAZORPAY_KEY_ID : '') || ''
  if (keyId.trim()) {
    return keyId.trim().startsWith('rzp_test_')
  }
  const nodeEnv = (typeof process !== 'undefined' ? process.env?.NODE_ENV : '') || ''
  return nodeEnv !== 'production'
}

export function buildShortRazorpayReceipt(workId: string): string {
  const cleanId = workId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 14) || 'work'
  const ts = Date.now().toString(36)
  // Razorpay strictly caps `receipt` at 40 characters
  return `hp_${cleanId}_${ts}`.slice(0, 40)
}

async function timingSafeHexEquals(expectedHex: string, providedHex: string): Promise<boolean> {
  if (!expectedHex || !providedHex) return false
  const normalizedExpected = expectedHex.trim().toLowerCase()
  const normalizedProvided = providedHex.trim().toLowerCase()
  if (normalizedExpected.length !== normalizedProvided.length) return false
  const crypto = await import('node:crypto')
  return crypto.timingSafeEqual(
    Buffer.from(normalizedExpected, 'utf8'),
    Buffer.from(normalizedProvided, 'utf8')
  )
}

export async function verifyRazorpayPaymentSignature(
  orderId: string,
  paymentId: string,
  signature: string,
  keySecret: string
): Promise<boolean> {
  if (!orderId || !paymentId || !signature || !keySecret) return false
  const crypto = await import('node:crypto')
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex')
  return timingSafeHexEquals(expected, signature)
}

export async function verifyRazorpayWebhookSignature(
  rawBody: string,
  signatureHeader: string,
  webhookSecret: string
): Promise<boolean> {
  if (!rawBody || !signatureHeader || !webhookSecret) return false
  const crypto = await import('node:crypto')
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBody)
    .digest('hex')
  return timingSafeHexEquals(expected, signatureHeader)
}

async function resolveAuthClerkId(deps: RazorpayDependencies): Promise<string> {
  if (deps.getAuthState) {
    const res = await deps.getAuthState()
    return res?.userId?.trim() || ''
  }
  const { auth } = await import('@clerk/tanstack-react-start/server')
  const res = await auth()
  return res?.userId?.trim() || ''
}

async function getPublishedChaptersCount(admin: any, workId: string, fallbackCount: number): Promise<number> {
  try {
    const { count, error } = await admin
      .from('chapters')
      .select('id', { count: 'exact', head: true })
      .eq('work_id', workId)
      .eq('status', 'published')
    if (!error && typeof count === 'number') {
      return count
    }
  } catch {}
  return Math.max(0, Number(fallbackCount || 0))
}

function mapWorkReligiousShape(work: any) {
  const cat = Array.isArray(work.categories) ? work.categories[0] : work.categories
  const rawWorkGenres = Array.isArray(work.work_genres) ? work.work_genres : []
  const genres = rawWorkGenres
    .map((wg: any) => (Array.isArray(wg?.genres) ? wg.genres[0] : wg?.genres))
    .filter(Boolean)

  return {
    category: cat?.name || null,
    categorySlug: cat?.slug || null,
    genres,
    genre: genres[0]?.name || null,
    genreSlug: genres[0]?.slug || null,
  }
}

function mapActiveOrder(row: any): ActiveWorkPromotion | null {
  if (!row || row.status !== 'paid' || !row.starts_at || !row.ends_at) return null
  const placement: PromotionPlacement =
    row.placement === 'bingeable'
      ? 'bingeable'
      : row.placement === 'featured'
        ? 'featured'
        : 'trending'
  return {
    id: row.id,
    workId: row.work_id || null,
    placement,
    amountInr: Math.round(Number(row.amount_paise || 0) / 100),
    isTestMode: Boolean(row.is_test_mode),
    startsAt: row.starts_at,
    endsAt: row.ends_at,
  }
}

async function createDefaultRazorpayClient(config: RazorpayConfig): Promise<RazorpayClientLike> {
  const mod = await import('razorpay')
  const RazorpayCtor = mod.default as any
  return new RazorpayCtor({
    key_id: config.keyId,
    key_secret: config.keySecret,
  })
}

async function triggerCacheInvalidation(workId?: string | null) {
  try {
    const m = await import('./works.ts')
    m.invalidateAllWorkCaches?.(workId || undefined)
  } catch {}
}

export interface CreatePromotionOrderPayload {
  workId: string
  placement: PromotionPlacement
  amount?: number
}

export interface CreatePromotionOrderResult {
  success: boolean
  httpStatus?: number
  message?: string
  orderId?: string
  keyId?: string
  amountPaise?: number
  currency?: string
  workTitle?: string
  placement?: PromotionPlacement
  durationDays?: number
  isTestMode?: boolean
  checkoutConfigId?: string
  prefillName?: string
}

/**
 * Author initiates a 1-month Home boost checkout.
 * Enforces ownership, public+published visibility, non-religious eligibility,
 * Bingeable <= 2 chapter rule, and guards against overlapping active paid boosts.
 */
export async function executeCreatePromotionOrder(
  payload: CreatePromotionOrderPayload,
  deps: RazorpayDependencies = {}
): Promise<CreatePromotionOrderResult> {
  const config = deps.getConfig ? deps.getConfig() : resolveRazorpayConfigFromEnv()
  if (!config) {
    return {
      success: false,
      httpStatus: 500,
      message: 'Razorpay payment gateway is not configured on the server yet.',
    }
  }

  const clerkUserId = await resolveAuthClerkId(deps)
  if (!clerkUserId) {
    return { success: false, httpStatus: 401, message: 'Please sign in to promote your story.' }
  }

  const rawWorkId = typeof payload?.workId === 'string' ? payload.workId.trim() : ''
  if (!rawWorkId) {
    return { success: false, httpStatus: 400, message: 'Story ID is required.' }
  }

  if (payload?.amount !== undefined && Number(payload.amount) < 100) {
    return { success: false, httpStatus: 400, message: 'Minimum order amount is 100 paise (₹1).' }
  }

  const placement: PromotionPlacement =
    payload.placement === 'bingeable'
      ? 'bingeable'
      : payload.placement === 'featured'
        ? 'featured'
        : 'trending'

  const admin = deps.createAdminClient ? deps.createAdminClient() : createAdminClient()

  const { data: profile, error: profErr } = await admin
    .from('profiles')
    .select('id, username, display_name')
    .eq('clerk_user_id', clerkUserId)
    .maybeSingle()

  if (profErr || !profile?.id) {
    return { success: false, message: 'Author profile could not be resolved.' }
  }

  const workSelect =
    'id, title, slug, author_id, publication_status, visibility, chapter_count, categories:category_id(id, name, slug), work_genres(genres(id, name, slug))'
  const isUuid = UUID_REGEX.test(rawWorkId)
  const { data: work, error: workErr } = isUuid
    ? await admin.from('works').select(workSelect).eq('id', rawWorkId).maybeSingle()
    : await admin.from('works').select(workSelect).eq('slug', rawWorkId.toLowerCase()).maybeSingle()

  if (workErr || !work?.id) {
    return { success: false, message: 'Selected story could not be found.' }
  }

  if (work.author_id !== profile.id) {
    return { success: false, message: 'You can only promote manuscripts authored by your account.' }
  }

  const pubStatus = String(work.publication_status || '').toLowerCase()
  const vis = String(work.visibility || '').toLowerCase()
  if (pubStatus !== 'published') {
    return { success: false, message: 'Publish your story first before promoting it on Home.' }
  }
  if (vis !== 'public') {
    return {
      success: false,
      message: 'Change story visibility to Public before promoting (Unlisted stories do not appear on Home).',
    }
  }

  if (isReligiousWork(mapWorkReligiousShape(work))) {
    return {
      success: false,
      message: 'Religion & Spirituality works are excluded from Trending and Bingeable Home carousels.',
    }
  }

  const publishedChaptersCount = await getPublishedChaptersCount(
    admin,
    work.id,
    Number(work.chapter_count || 0)
  )
  const eligibility = checkPromotionPlacementEligibility(placement, publishedChaptersCount)
  if (!eligibility.eligible) {
    return {
      success: false,
      message: eligibility.reason || 'Story does not meet placement requirements.',
    }
  }

  const nowIso = new Date().toISOString()
  const { data: existingActive, error: activeErr } = await admin
    .from('work_promotion_orders')
    .select('id, placement, ends_at')
    .eq('work_id', work.id)
    .eq('status', 'paid')
    .eq('is_test_mode', config.isTestMode)
    .gt('ends_at', nowIso)
    .order('ends_at', { ascending: false })
    .limit(1)

  if (activeErr) {
    return { success: false, message: `Could not verify active boost status: ${activeErr.message}` }
  }

  if (Array.isArray(existingActive) && existingActive.length > 0) {
    return {
      success: false,
      message: `"${work.title}" already has an active Home promotion until ${new Date(existingActive[0].ends_at).toLocaleDateString()}.`,
    }
  }

  const estimate = calculatePlacementEstimate(placement)
  const amountPaise = estimate.totalBudgetInr * 100
  const receipt = buildShortRazorpayReceipt(work.id)

  const rzp = deps.createRazorpayClient
    ? deps.createRazorpayClient(config)
    : await createDefaultRazorpayClient(config)

  let rzpOrder: { id: string; amount: number; currency: string }
  let appliedCheckoutConfigId = config.checkoutConfigId
  const orderNotes = {
    work_id: work.id,
    author_id: profile.id,
    placement,
    is_test_mode: String(config.isTestMode),
  }

  try {
    rzpOrder = await rzp.orders.create({
      amount: amountPaise,
      currency: 'INR',
      receipt,
      ...(appliedCheckoutConfigId ? { checkout_config_id: appliedCheckoutConfigId } : {}),
      notes: orderNotes,
    })
  } catch (err: any) {
    const errDesc = String(err?.error?.description || err?.message || '')
    if (appliedCheckoutConfigId && /id provided does not exist/i.test(errDesc)) {
      console.warn(
        `[Razorpay] checkout_config_id "${appliedCheckoutConfigId}" not found for ${config.isTestMode ? 'Test' : 'Live'} mode; falling back to client display config.`
      )
      appliedCheckoutConfigId = undefined
      try {
        rzpOrder = await rzp.orders.create({
          amount: amountPaise,
          currency: 'INR',
          receipt,
          notes: orderNotes,
        })
      } catch (retryErr: any) {
        return {
          success: false,
          message: retryErr?.error?.description || retryErr?.message || 'Unable to create Razorpay order.',
        }
      }
    } else {
      return {
        success: false,
        message: errDesc || 'Unable to create Razorpay order.',
      }
    }
  }

  if (!rzpOrder?.id) {
    return { success: false, httpStatus: 500, message: 'Razorpay did not return a valid order ID.' }
  }

  const { error: insertErr } = await admin.from('work_promotion_orders').insert({
    work_id: work.id,
    work_title: work.title,
    author_id: profile.id,
    placement,
    amount_paise: amountPaise,
    currency: 'INR',
    duration_days: DAYS_PER_MONTH,
    razorpay_order_id: rzpOrder.id,
    is_test_mode: config.isTestMode,
    status: 'created',
  })

  if (insertErr) {
    return {
      success: false,
      message: `Could not record promotion order: ${insertErr.message}`,
    }
  }

  return {
    success: true,
    orderId: rzpOrder.id,
    keyId: config.keyId,
    amountPaise,
    currency: 'INR',
    workTitle: work.title,
    placement,
    durationDays: DAYS_PER_MONTH,
    isTestMode: config.isTestMode,
    ...(appliedCheckoutConfigId ? { checkoutConfigId: appliedCheckoutConfigId } : {}),
    prefillName: profile.display_name || profile.username || undefined,
  }
}

export interface VerifyPromotionPaymentPayload {
  workId: string
  razorpayOrderId: string
  razorpayPaymentId: string
  razorpaySignature: string
}

export interface VerifyPromotionPaymentResult {
  success: boolean
  httpStatus?: number
  message: string
  alreadyActivated?: boolean
  promotion?: ActiveWorkPromotion | null
}

/**
 * Verifies Razorpay Checkout signature atomically and activates the 30-day boost immediately.
 * Idempotent with webhook activation: safe if both fire simultaneously.
 */
export async function executeVerifyPromotionPayment(
  payload: VerifyPromotionPaymentPayload,
  deps: RazorpayDependencies = {}
): Promise<VerifyPromotionPaymentResult> {
  const config = deps.getConfig ? deps.getConfig() : resolveRazorpayConfigFromEnv()
  if (!config) {
    return { success: false, httpStatus: 500, message: 'Razorpay payment gateway is not configured.' }
  }

  const clerkUserId = await resolveAuthClerkId(deps)
  if (!clerkUserId) {
    return { success: false, httpStatus: 401, message: 'Authentication required to verify payment.' }
  }

  const orderId = (payload?.razorpayOrderId || '').trim()
  const paymentId = (payload?.razorpayPaymentId || '').trim()
  const signature = (payload?.razorpaySignature || '').trim()
  const workId = (payload?.workId || '').trim()

  if (!orderId || !paymentId || !signature || !workId) {
    return { success: false, httpStatus: 400, message: 'Missing Razorpay payment confirmation fields.' }
  }

  const signatureOk = await verifyRazorpayPaymentSignature(
    orderId,
    paymentId,
    signature,
    config.keySecret
  )
  if (!signatureOk) {
    return { success: false, httpStatus: 400, message: 'Payment signature verification failed.' }
  }

  const admin = deps.createAdminClient ? deps.createAdminClient() : createAdminClient()

  const { data: profile } = await admin
    .from('profiles')
    .select('id')
    .eq('clerk_user_id', clerkUserId)
    .maybeSingle()

  if (!profile?.id) {
    return { success: false, message: 'Author profile could not be verified.' }
  }

  const { data: orderRow, error: orderErr } = await admin
    .from('work_promotion_orders')
    .select('*')
    .eq('razorpay_order_id', orderId)
    .maybeSingle()

  if (orderErr || !orderRow) {
    return { success: false, message: 'Promotion order could not be found.' }
  }

  if (orderRow.author_id !== profile.id || orderRow.work_id !== workId) {
    return { success: false, message: 'Order does not belong to this story or author.' }
  }

  // Idempotent return if webhook or earlier request already activated this order
  if (orderRow.status === 'paid') {
    if (orderRow.razorpay_payment_id && orderRow.razorpay_payment_id !== paymentId) {
      return { success: false, message: 'Order already paid under a different payment ID.' }
    }
    return {
      success: true,
      alreadyActivated: true,
      message: 'Your 1-month Home boost is already active!',
      promotion: mapActiveOrder(orderRow),
    }
  }

  const startsAt = new Date()
  const endsAt = new Date(startsAt.getTime() + Number(orderRow.duration_days || DAYS_PER_MONTH) * 86400000)

  const { data: updated, error: updateErr } = await admin
    .from('work_promotion_orders')
    .update({
      status: 'paid',
      razorpay_payment_id: paymentId,
      razorpay_signature: signature,
      starts_at: startsAt.toISOString(),
      ends_at: endsAt.toISOString(),
      activated_via: 'checkout_verify',
      updated_at: startsAt.toISOString(),
    })
    .eq('id', orderRow.id)
    .in('status', ['created', 'failed'])
    .select('*')
    .maybeSingle()

  if (updateErr) {
    return { success: false, message: `Could not activate promotion: ${updateErr.message}` }
  }

  // If 0 rows updated because webhook won the millisecond race, re-fetch and return idempotently
  if (!updated) {
    const { data: refreshed } = await admin
      .from('work_promotion_orders')
      .select('*')
      .eq('id', orderRow.id)
      .maybeSingle()

    if (refreshed?.status === 'paid') {
      return {
        success: true,
        alreadyActivated: true,
        message: 'Your 1-month Home boost is active!',
        promotion: mapActiveOrder(refreshed),
      }
    }
    return { success: false, message: 'Unable to activate promotion order state.' }
  }

  await triggerCacheInvalidation(updated.work_id)

  return {
    success: true,
    message: 'Payment verified! Your story is now live on Home for 1 month.',
    promotion: mapActiveOrder(updated),
  }
}

/**
 * Webhook processor: verifies raw-body HMAC signature from Razorpay, handles payment.captured / order.paid
 * and payment.failed idempotently so dropped browser sessions still activate paid boosts cleanly.
 */
export async function executeHandleRazorpayWebhook(
  rawBody: string,
  signatureHeader: string,
  deps: RazorpayDependencies = {}
): Promise<{ status: number; body: Record<string, any> }> {
  const config = deps.getConfig ? deps.getConfig() : resolveRazorpayConfigFromEnv()
  if (!config?.webhookSecret) {
    return {
      status: 500,
      body: { error: 'RAZORPAY_WEBHOOK_SECRET is not configured on the server.' },
    }
  }

  const valid = await verifyRazorpayWebhookSignature(
    rawBody,
    signatureHeader,
    config.webhookSecret
  )
  if (!valid) {
    return { status: 401, body: { error: 'Invalid Razorpay webhook signature.' } }
  }

  let event: any
  try {
    event = JSON.parse(rawBody)
  } catch {
    return { status: 400, body: { error: 'Malformed webhook JSON payload.' } }
  }

  const eventName = String(event?.event || '')
  const paymentEntity = event?.payload?.payment?.entity
  const orderEntity = event?.payload?.order?.entity
  const orderId = String(paymentEntity?.order_id || orderEntity?.id || '').trim()

  if (!orderId) {
    return { status: 200, body: { ok: true, ignored: true, reason: 'no_order_id' } }
  }

  const admin = deps.createAdminClient ? deps.createAdminClient() : createAdminClient()
  const { data: orderRow } = await admin
    .from('work_promotion_orders')
    .select('*')
    .eq('razorpay_order_id', orderId)
    .maybeSingle()

  if (!orderRow) {
    return { status: 200, body: { ok: true, ignored: true, reason: 'order_not_found' } }
  }

  if (eventName === 'payment.captured' || eventName === 'order.paid') {
    const paymentId = String(paymentEntity?.id || '').trim() || null
    const capturedAmount = Number(paymentEntity?.amount ?? orderEntity?.amount ?? 0)
    const currency = String(paymentEntity?.currency ?? orderEntity?.currency ?? 'INR').toUpperCase()

    if (capturedAmount !== Number(orderRow.amount_paise) || currency !== 'INR') {
      return {
        status: 400,
        body: { error: 'Captured amount or currency mismatch against promotion order.' },
      }
    }

    if (orderRow.status === 'paid') {
      return { status: 200, body: { ok: true, alreadyActivated: true } }
    }

    const startsAt = new Date()
    const endsAt = new Date(startsAt.getTime() + Number(orderRow.duration_days || DAYS_PER_MONTH) * 86400000)

    const { data: activated } = await admin
      .from('work_promotion_orders')
      .update({
        status: 'paid',
        razorpay_payment_id: paymentId,
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        activated_via: 'webhook',
        updated_at: startsAt.toISOString(),
      })
      .eq('id', orderRow.id)
      .in('status', ['created', 'failed'])
      .select('id, work_id')
      .maybeSingle()

    if (activated?.work_id) {
      await triggerCacheInvalidation(activated.work_id)
    }

    return { status: 200, body: { ok: true, activated: Boolean(activated) } }
  }

  if (eventName === 'payment.failed') {
    const reason = String(
      paymentEntity?.error_description || paymentEntity?.error_reason || 'Payment failed'
    ).slice(0, 300)
    await admin
      .from('work_promotion_orders')
      .update({
        status: 'failed',
        failure_reason: reason,
        updated_at: new Date().toISOString(),
      })
      .eq('id', orderRow.id)
      .eq('status', 'created')

    return { status: 200, body: { ok: true, markedFailed: true } }
  }

  return { status: 200, body: { ok: true, ignored: true, event: eventName } }
}

/**
 * Fetches current active paid boost for a specific work (filtered strictly to current test/live mode).
 */
export async function executeGetWorkPromotionStatus(
  workId: string,
  deps: RazorpayDependencies = {}
): Promise<{ activePromotion: ActiveWorkPromotion | null }> {
  const cleanId = (workId || '').trim()
  if (!cleanId) return { activePromotion: null }

  const clerkUserId = await resolveAuthClerkId(deps)
  if (!clerkUserId) return { activePromotion: null }

  const config = deps.getConfig ? deps.getConfig() : resolveRazorpayConfigFromEnv()
  const isTestMode = config ? config.isTestMode : isServerRazorpayTestMode()

  const admin = deps.createAdminClient ? deps.createAdminClient() : createAdminClient()
  const nowIso = new Date().toISOString()

  const { data: rows } = await admin
    .from('work_promotion_orders')
    .select('*')
    .eq('work_id', cleanId)
    .eq('status', 'paid')
    .eq('is_test_mode', isTestMode)
    .gt('ends_at', nowIso)
    .order('ends_at', { ascending: false })
    .limit(1)

  const activePromotion = Array.isArray(rows) && rows.length > 0 ? mapActiveOrder(rows[0]) : null
  return { activePromotion }
}

// ==============================================================================
// TanStack Start RPC Server Functions
// ==============================================================================

export const createPromotionOrderServerFn = createServerFn({ method: 'POST' })
  .validator((data: CreatePromotionOrderPayload) => data)
  .handler(async ({ data }) => {
    return executeCreatePromotionOrder(data)
  })

export const verifyPromotionPaymentServerFn = createServerFn({ method: 'POST' })
  .validator((data: VerifyPromotionPaymentPayload) => data)
  .handler(async ({ data }) => {
    return executeVerifyPromotionPayment(data)
  })

export const getWorkPromotionStatusServerFn = createServerFn({ method: 'GET' })
  .validator((data: { workId: string }) => data)
  .handler(async ({ data }) => {
    return executeGetWorkPromotionStatus(data.workId)
  })

/**
 * Admin: Lists active localhost (test-mode) promoted works so Admin can review and undo test boosts cleanly.
 */
export async function executeGetAdminLocalhostPromotions(
  adminToken: string,
  deps: RazorpayDependencies = {}
): Promise<{ promotions: LocalTestPromotionSummary[] }> {
  const verifyFn = deps.verifyAdminToken || isValidAdminToken
  if (!verifyFn(adminToken)) {
    throw new Error('Unauthorized admin access.')
  }

  const admin = deps.createAdminClient ? deps.createAdminClient() : createAdminClient()
  const nowIso = new Date().toISOString()

  try {
    const { data: rows, error } = await admin
      .from('work_promotion_orders')
      .select('id, work_id, work_title, placement, amount_paise, starts_at, ends_at')
      .eq('is_test_mode', true)
      .eq('status', 'paid')
      .gt('ends_at', nowIso)
      .order('created_at', { ascending: false })
      .limit(50)

    if (error || !Array.isArray(rows)) {
      return { promotions: [] }
    }

    return {
      promotions: rows
        .filter((r: any) => Boolean(r?.work_id))
        .map((r: any) => ({
          id: r.id,
          workId: r.work_id,
          workTitle: r.work_title || 'Untitled Story',
          placement: r.placement === 'bingeable' ? 'bingeable' : r.placement === 'featured' ? 'featured' : 'trending',
          amountInr: Math.round(Number(r.amount_paise || 0) / 100),
          startsAt: r.starts_at || null,
          endsAt: r.ends_at || null,
        })),
    }
  } catch {
    return { promotions: [] }
  }
}

/**
 * Admin: Undoes/cancels an active localhost (is_test_mode = true) promotion immediately.
 * Never touches live production (`is_test_mode = false`) paid orders.
 */
export async function executeUndoLocalhostWorkPromotion(
  adminToken: string,
  params: { workId?: string; orderId?: string },
  deps: RazorpayDependencies = {}
): Promise<{ success: boolean; cancelledCount: number; workId?: string; message: string }> {
  const verifyFn = deps.verifyAdminToken || isValidAdminToken
  if (!verifyFn(adminToken)) {
    throw new Error('Unauthorized admin access.')
  }

  const workId = typeof params?.workId === 'string' ? params.workId.trim() : ''
  const orderId = typeof params?.orderId === 'string' ? params.orderId.trim() : ''
  if (!workId && !orderId) {
    return { success: false, cancelledCount: 0, message: 'workId or orderId is required.' }
  }

  const admin = deps.createAdminClient ? deps.createAdminClient() : createAdminClient()
  const nowIso = new Date().toISOString()

  let updateQuery = admin
    .from('work_promotion_orders')
    .update({
      status: 'cancelled',
      ends_at: nowIso,
      updated_at: nowIso,
    })
    .eq('is_test_mode', true)
    .eq('status', 'paid')

  if (orderId) {
    updateQuery = updateQuery.eq('id', orderId)
  } else {
    updateQuery = updateQuery.eq('work_id', workId)
  }

  const { data: cancelledRows, error } = await updateQuery.select('id, work_id')
  if (error) {
    throw new Error(`Failed to undo localhost promotion: ${error.message}`)
  }

  const rows = Array.isArray(cancelledRows) ? cancelledRows : []
  const targetWorkId = workId || rows[0]?.work_id || ''
  await triggerCacheInvalidation(targetWorkId || null)

  return {
    success: true,
    cancelledCount: rows.length,
    workId: targetWorkId || undefined,
    message:
      rows.length > 0
        ? 'Localhost test promotion removed cleanly.'
        : 'No active localhost test promotion found for this story.',
  }
}

export const adminGetLocalhostPromotionsServerFn = createServerFn({ method: 'POST' })
  .validator((data: { adminToken: string }) => data)
  .handler(async ({ data }) => {
    return executeGetAdminLocalhostPromotions(data.adminToken)
  })

export const adminUndoLocalhostWorkPromotionServerFn = createServerFn({ method: 'POST' })
  .validator((data: { adminToken: string; workId?: string; orderId?: string }) => data)
  .handler(async ({ data }) => {
    return executeUndoLocalhostWorkPromotion(data.adminToken, {
      workId: data.workId,
      orderId: data.orderId,
    })
  })

export type PromotionFunnelEventType = 'modal_opened' | 'boost_clicked'

export interface TrackPromotionEventPayload {
  funnelSessionId: string
  eventType: PromotionFunnelEventType
  workId: string
}

export interface TrackPromotionEventResult {
  success: boolean
  skipped?: boolean
  reason?: string
  message?: string
}

/**
 * Records 2-level Boost Funnel intent (`modal_opened` or `boost_clicked`) idempotently.
 * Automatically skips stories that already have an active paid promotion.
 */
export async function executeTrackPromotionEvent(
  payload: TrackPromotionEventPayload,
  deps: RazorpayDependencies = {}
): Promise<TrackPromotionEventResult> {
  const funnelSessionId = typeof payload?.funnelSessionId === 'string' ? payload.funnelSessionId.trim() : ''
  const workId = typeof payload?.workId === 'string' ? payload.workId.trim() : ''
  const eventType = payload?.eventType

  if (!UUID_REGEX.test(funnelSessionId) || !UUID_REGEX.test(workId)) {
    return { success: false, message: 'Invalid funnel session or work identifier.' }
  }
  if (eventType !== 'modal_opened' && eventType !== 'boost_clicked') {
    return { success: false, message: 'Invalid promotion event type.' }
  }

  let clerkUserId = ''
  try {
    clerkUserId = await resolveAuthClerkId(deps)
  } catch {
    clerkUserId = ''
  }

  if (!clerkUserId) {
    return { success: false, message: 'Authentication required.' }
  }

  const admin = deps.createAdminClient ? deps.createAdminClient() : createAdminClient()

  const { data: profile } = await admin
    .from('profiles')
    .select('id')
    .eq('clerk_user_id', clerkUserId)
    .maybeSingle()

  if (!profile?.id) {
    return { success: false, message: 'Author profile not found.' }
  }

  const { data: work } = await admin
    .from('works')
    .select('id, title, author_id')
    .eq('id', workId)
    .maybeSingle()

  if (!work?.id || work.author_id !== profile.id) {
    return { success: false, message: 'Story not found or unauthorized.' }
  }

  // Never track boost funnel attempts on stories that already have an active paid boost
  const nowIso = new Date().toISOString()
  const { data: activeOrders } = await admin
    .from('work_promotion_orders')
    .select('id')
    .eq('work_id', work.id)
    .eq('status', 'paid')
    .gt('ends_at', nowIso)
    .limit(1)

  if (Array.isArray(activeOrders) && activeOrders.length > 0) {
    return { success: true, skipped: true, reason: 'already_boosted' }
  }

  const config = deps.getConfig ? deps.getConfig() : resolveRazorpayConfigFromEnv()
  const isTestMode = config ? config.isTestMode : isServerRazorpayTestMode()

  const { error: upsertErr } = await admin
    .from('work_promotion_events')
    .upsert(
      {
        funnel_session_id: funnelSessionId,
        event_type: eventType,
        work_id: work.id,
        work_title: work.title || 'Untitled Story',
        author_id: profile.id,
        clerk_user_id: clerkUserId,
        is_test_mode: isTestMode,
      },
      { onConflict: 'funnel_session_id,event_type', ignoreDuplicates: true }
    )

  if (upsertErr) {
    return { success: false, message: upsertErr.message }
  }

  return { success: true }
}

export const trackPromotionEventServerFn = createServerFn({ method: 'POST' })
  .validator((data: TrackPromotionEventPayload) => data)
  .handler(async ({ data }) => {
    try {
      return await executeTrackPromotionEvent(data)
    } catch {
      return { success: false }
    }
  })
