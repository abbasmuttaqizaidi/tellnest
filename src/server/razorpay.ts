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
  resolveUserEmail?: (clerkUserId: string) => Promise<string | null>
  sendPendingEmail?: (params: {
    to: string
    authorName?: string | null
    workTitle: string
    placement: PromotionPlacement
    workUrl?: string
  }) => Promise<any>
  sendApprovedEmail?: (params: {
    to: string
    authorName?: string | null
    workTitle: string
    placement: PromotionPlacement
    endsAt?: string | null
    workUrl?: string
  }) => Promise<any>
  sendTelegramAlert?: (params: {
    orderId: string
    workTitle: string
    workSlug?: string | null
    placement: PromotionPlacement
    authorName?: string | null
    authorHandle?: string | null
    authorEmail?: string | null
  }) => Promise<any>
}

export interface PendingFreePromotion {
  id: string
  workId: string | null
  workTitle: string
  placement: PromotionPlacement
  createdAt: string
}

export interface AdminFreePromotionRequest {
  id: string
  workId: string | null
  workTitle: string
  workSlug: string | null
  placement: PromotionPlacement
  status: 'pending_approval' | 'paid' | 'rejected'
  isTestMode: boolean
  createdAt: string
  reviewedAt: string | null
  startsAt: string | null
  endsAt: string | null
  rejectionReason: string | null
  author: {
    id: string
    name: string
    handle: string
    clerkUserId: string | null
    avatar: string | null
  }
}

export interface WriterPromotionStates {
  isFreeFirstBoostEligible: boolean
  pendingByWorkId: Record<string, PendingFreePromotion>
  activeByWorkId: Record<string, ActiveWorkPromotion>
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

async function resolveClerkUserEmail(
  clerkUserId?: string | null,
  deps?: RazorpayDependencies
): Promise<string | null> {
  const cleanId = (clerkUserId || '').trim()
  if (!cleanId) return null
  if (deps?.resolveUserEmail) {
    try {
      return await deps.resolveUserEmail(cleanId)
    } catch {
      return null
    }
  }
  const secretKey =
    (typeof process !== 'undefined' && process.env?.CLERK_SECRET_KEY?.trim()) || ''
  if (!secretKey) return null
  try {
    const res = await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(cleanId)}`, {
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
    })
    if (!res.ok) return null
    const data: any = await res.json()
    const primaryId = data?.primary_email_address_id
    const emails: any[] = Array.isArray(data?.email_addresses) ? data.email_addresses : []
    const primary = emails.find((e) => e?.id === primaryId) || emails[0]
    const addr = typeof primary?.email_address === 'string' ? primary.email_address.trim() : ''
    return addr.includes('@') ? addr : null
  } catch {
    return null
  }
}

function mapPendingFreeOrder(row: any): PendingFreePromotion | null {
  if (!row || row.status !== 'pending_approval') return null
  const placement: PromotionPlacement =
    row.placement === 'bingeable'
      ? 'bingeable'
      : row.placement === 'featured'
        ? 'featured'
        : 'trending'
  return {
    id: row.id,
    workId: row.work_id || null,
    workTitle: row.work_title || 'Story',
    placement,
    createdAt: row.created_at || new Date().toISOString(),
  }
}

async function hasAuthorEverPromoted(admin: any, authorId: string): Promise<boolean> {
  if (!authorId) return false
  try {
    const { data: priorRows, error } = await admin
      .from('work_promotion_orders')
      .select('id')
      .eq('author_id', authorId)
      .in('status', ['pending_approval', 'paid'])
      .limit(1)
    if (error) return false
    return Array.isArray(priorRows) && priorRows.length > 0
  } catch {
    return false
  }
}

/**
 * Fetches current active paid boost, pending free boost request, and first-time free eligibility.
 */
export async function executeGetWorkPromotionStatus(
  workId: string,
  deps: RazorpayDependencies = {}
): Promise<{
  activePromotion: ActiveWorkPromotion | null
  pendingFreeRequest: PendingFreePromotion | null
  isFreeFirstBoostEligible: boolean
}> {
  const cleanId = (workId || '').trim()
  if (!cleanId) {
    return {
      activePromotion: null,
      pendingFreeRequest: null,
      isFreeFirstBoostEligible: false,
    }
  }

  const clerkUserId = await resolveAuthClerkId(deps)
  if (!clerkUserId) {
    return {
      activePromotion: null,
      pendingFreeRequest: null,
      isFreeFirstBoostEligible: false,
    }
  }

  const config = deps.getConfig ? deps.getConfig() : resolveRazorpayConfigFromEnv()
  const isTestMode = config ? config.isTestMode : isServerRazorpayTestMode()

  const admin = deps.createAdminClient ? deps.createAdminClient() : createAdminClient()
  const nowIso = new Date().toISOString()

  const [{ data: activeRows }, { data: pendingRows }, { data: profile }] = await Promise.all([
    admin
      .from('work_promotion_orders')
      .select('*')
      .eq('work_id', cleanId)
      .eq('status', 'paid')
      .eq('is_test_mode', isTestMode)
      .gt('ends_at', nowIso)
      .order('ends_at', { ascending: false })
      .limit(1),
    admin
      .from('work_promotion_orders')
      .select('*')
      .eq('work_id', cleanId)
      .eq('status', 'pending_approval')
      .order('created_at', { ascending: false })
      .limit(1),
    admin
      .from('profiles')
      .select('id')
      .eq('clerk_user_id', clerkUserId)
      .maybeSingle(),
  ])

  const activePromotion = Array.isArray(activeRows) && activeRows.length > 0 ? mapActiveOrder(activeRows[0]) : null
  const pendingFreeRequest =
    Array.isArray(pendingRows) && pendingRows.length > 0 ? mapPendingFreeOrder(pendingRows[0]) : null
  const hasPrior = profile?.id ? await hasAuthorEverPromoted(admin, profile.id) : true

  return {
    activePromotion,
    pendingFreeRequest,
    isFreeFirstBoostEligible: !hasPrior && !pendingFreeRequest,
  }
}

/**
 * Fetches all promotion states (active + pending free requests + first-time eligibility)
 * for the signed-in author in a single lean query so Studio story cards can display status pills.
 */
export async function executeGetWriterPromotionStates(
  deps: RazorpayDependencies = {}
): Promise<WriterPromotionStates> {
  const empty: WriterPromotionStates = {
    isFreeFirstBoostEligible: false,
    pendingByWorkId: {},
    activeByWorkId: {},
  }
  const clerkUserId = await resolveAuthClerkId(deps)
  if (!clerkUserId) return empty

  const config = deps.getConfig ? deps.getConfig() : resolveRazorpayConfigFromEnv()
  const isTestMode = config ? config.isTestMode : isServerRazorpayTestMode()
  const admin = deps.createAdminClient ? deps.createAdminClient() : createAdminClient()

  const { data: profile } = await admin
    .from('profiles')
    .select('id')
    .eq('clerk_user_id', clerkUserId)
    .maybeSingle()

  if (!profile?.id) return empty

  const { data: rows } = await admin
    .from('work_promotion_orders')
    .select('*')
    .eq('author_id', profile.id)
    .in('status', ['pending_approval', 'paid'])
    .order('created_at', { ascending: false })

  const list = Array.isArray(rows) ? rows : []
  const nowMs = Date.now()
  const pendingByWorkId: Record<string, PendingFreePromotion> = {}
  const activeByWorkId: Record<string, ActiveWorkPromotion> = {}

  for (const row of list) {
    if (!row?.work_id) continue
    if (row.status === 'pending_approval' && !pendingByWorkId[row.work_id]) {
      const mapped = mapPendingFreeOrder(row)
      if (mapped) pendingByWorkId[row.work_id] = mapped
    } else if (
      row.status === 'paid' &&
      Boolean(row.is_test_mode) === isTestMode &&
      row.ends_at &&
      new Date(row.ends_at).getTime() > nowMs &&
      !activeByWorkId[row.work_id]
    ) {
      const mapped = mapActiveOrder(row)
      if (mapped) activeByWorkId[row.work_id] = mapped
    }
  }

  return {
    isFreeFirstBoostEligible: list.length === 0,
    pendingByWorkId,
    activeByWorkId,
  }
}

/**
 * First-time free boost request: creates a `pending_approval` row (amount_paise = 0)
 * and emails the author confirmation (24-hour review SLA).
 */
export async function executeRequestFreeFirstPromotion(
  payload: { workId: string; placement: PromotionPlacement },
  deps: RazorpayDependencies = {}
): Promise<{
  success: boolean
  message: string
  pendingRequest?: PendingFreePromotion
  emailSent?: boolean
}> {
  const clerkUserId = await resolveAuthClerkId(deps)
  if (!clerkUserId) {
    return { success: false, message: 'Please sign in to request your free boost.' }
  }

  const rawWorkId = typeof payload?.workId === 'string' ? payload.workId.trim() : ''
  if (!rawWorkId) {
    return { success: false, message: 'Story ID is required.' }
  }

  const placement: PromotionPlacement =
    payload.placement === 'bingeable'
      ? 'bingeable'
      : payload.placement === 'featured'
        ? 'featured'
        : 'trending'

  if (placement === 'featured') {
    return { success: false, message: 'Featured Hero placement is coming soon. Please choose Trending or Bingeable.' }
  }

  const config = deps.getConfig ? deps.getConfig() : resolveRazorpayConfigFromEnv()
  const isTestMode = config ? config.isTestMode : isServerRazorpayTestMode()
  const admin = deps.createAdminClient ? deps.createAdminClient() : createAdminClient()

  const { data: profile, error: profErr } = await admin
    .from('profiles')
    .select('id, username, display_name, clerk_user_id')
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
    return { success: false, message: 'You can only request a boost for your own stories.' }
  }

  if (String(work.publication_status || '').toLowerCase() !== 'published') {
    return { success: false, message: 'Publish your story first before requesting a boost.' }
  }
  if (String(work.visibility || '').toLowerCase() !== 'public') {
    return { success: false, message: 'Set story visibility to Public before requesting a boost.' }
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

  const alreadyPromoted = await hasAuthorEverPromoted(admin, profile.id)
  if (alreadyPromoted) {
    return {
      success: false,
      message: 'Your first-time free boost has already been used or is pending approval.',
    }
  }

  const crypto = await import('node:crypto')
  const syntheticOrderId = `free_req_${crypto.randomUUID()}`

  const { data: inserted, error: insertErr } = await admin
    .from('work_promotion_orders')
    .insert({
      work_id: work.id,
      work_title: work.title || 'Untitled Story',
      author_id: profile.id,
      placement,
      amount_paise: 0,
      currency: 'INR',
      duration_days: DAYS_PER_MONTH,
      razorpay_order_id: syntheticOrderId,
      is_test_mode: isTestMode,
      status: 'pending_approval',
    })
    .select('*')
    .single()

  if (insertErr || !inserted) {
    return {
      success: false,
      message: insertErr?.message || 'Unable to submit free boost request.',
    }
  }

  // Send Email #1 (Pending review — 24h approval) + Admin Telegram Alert (with inline Approve/Reject buttons)
  let emailSent = false
  let recipientEmail: string | null = null
  try {
    recipientEmail = await resolveClerkUserEmail(clerkUserId, deps)
    if (recipientEmail) {
      const sendFn =
        deps.sendPendingEmail ||
        (await import('../lib/email/resend.ts')).sendFreeBoostPendingEmail
      const emailRes = await sendFn({
        to: recipientEmail,
        authorName: profile.display_name || profile.username || 'Writer',
        workTitle: work.title || 'Your Story',
        placement,
        workUrl: 'https://hatchpen.com/write',
      })
      emailSent = Boolean(emailRes?.success)
    }
  } catch (err) {
    console.warn('[executeRequestFreeFirstPromotion] Email notice:', err)
  }

  try {
    const alertFn =
      deps.sendTelegramAlert ||
      (await import('../lib/telegram.ts')).notifyFreeBoostRequestTelegram
    await alertFn({
      orderId: inserted.id,
      workTitle: work.title || 'Untitled Story',
      workSlug: work.slug || null,
      placement,
      authorName: profile.display_name || profile.username || 'Writer',
      authorHandle: profile.username || null,
      authorEmail: recipientEmail,
    })
  } catch (err) {
    console.warn('[executeRequestFreeFirstPromotion] Telegram alert notice:', err)
  }

  return {
    success: true,
    message: 'Free boost requested! It is pending review and will be approved within 24 hours.',
    pendingRequest: mapPendingFreeOrder(inserted) || undefined,
    emailSent,
  }
}

/**
 * Admin: Lists free first-time boost requests (pending, approved, rejected).
 */
export async function executeGetAdminFreePromotionRequests(
  adminToken: string,
  deps: RazorpayDependencies = {}
): Promise<AdminFreePromotionRequest[]> {
  const verifyFn = deps.verifyAdminToken || isValidAdminToken
  if (!verifyFn(adminToken)) {
    throw new Error('Unauthorized admin access.')
  }

  const admin = deps.createAdminClient ? deps.createAdminClient() : createAdminClient()
  const { data: rows, error } = await admin
    .from('work_promotion_orders')
    .select(
      'id, work_id, work_title, author_id, placement, amount_paise, status, is_test_mode, created_at, reviewed_at, starts_at, ends_at, rejection_reason, author:profiles(id, username, display_name, clerk_user_id, avatar_path), work:works(id, slug)'
    )
    .eq('amount_paise', 0)
    .in('status', ['pending_approval', 'paid', 'rejected'])
    .order('created_at', { ascending: false })
    .limit(50)

  if (error || !Array.isArray(rows)) return []

  return rows.map((row: any) => {
    const author = Array.isArray(row.author) ? row.author[0] : row.author
    const work = Array.isArray(row.work) ? row.work[0] : row.work
    const placement: PromotionPlacement =
      row.placement === 'bingeable'
        ? 'bingeable'
        : row.placement === 'featured'
          ? 'featured'
          : 'trending'
    return {
      id: row.id,
      workId: row.work_id || null,
      workTitle: row.work_title || 'Untitled Story',
      workSlug: work?.slug || null,
      placement,
      status: row.status,
      isTestMode: Boolean(row.is_test_mode),
      createdAt: row.created_at,
      reviewedAt: row.reviewed_at || null,
      startsAt: row.starts_at || null,
      endsAt: row.ends_at || null,
      rejectionReason: row.rejection_reason || null,
      author: {
        id: author?.id || row.author_id || '',
        name: author?.display_name || author?.username || 'Author',
        handle: author?.username || 'author',
        clerkUserId: author?.clerk_user_id || null,
        avatar: author?.avatar_path || null,
      },
    }
  })
}

/**
 * Admin: Approves a pending free first-time boost request, activates it for 30 days,
 * clears Home caches, and sends Email #2 (Congratulations — Boost is Live!).
 */
export async function executeApproveFreePromotionRequest(
  adminToken: string,
  orderId: string,
  deps: RazorpayDependencies = {}
): Promise<{
  success: boolean
  message: string
  emailSent?: boolean
  endsAt?: string
}> {
  const verifyFn = deps.verifyAdminToken || isValidAdminToken
  if (!verifyFn(adminToken)) {
    throw new Error('Unauthorized admin access.')
  }

  const cleanOrderId = (orderId || '').trim()
  if (!cleanOrderId) {
    return { success: false, message: 'Order ID is required.' }
  }

  const admin = deps.createAdminClient ? deps.createAdminClient() : createAdminClient()
  const now = new Date()
  const startsAt = now.toISOString()
  const endsAt = new Date(now.getTime() + DAYS_PER_MONTH * 24 * 60 * 60 * 1000).toISOString()

  const { data: updated, error } = await admin
    .from('work_promotion_orders')
    .update({
      status: 'paid',
      starts_at: startsAt,
      ends_at: endsAt,
      activated_via: 'admin_free_approval',
      reviewed_at: startsAt,
      updated_at: startsAt,
    })
    .eq('id', cleanOrderId)
    .eq('amount_paise', 0)
    .eq('status', 'pending_approval')
    .select(
      'id, work_id, work_title, placement, author_id, starts_at, ends_at, author:profiles(username, display_name, clerk_user_id), work:works(slug)'
    )
    .maybeSingle()

  if (error || !updated) {
    return {
      success: false,
      message: error?.message || 'Pending free boost request not found or already reviewed.',
    }
  }

  await triggerCacheInvalidation(updated.work_id)

  // Send Email #2 (Congratulations — Boost is Live!) non-blockingly
  let emailSent = false
  try {
    const authorObj = Array.isArray(updated.author) ? updated.author[0] : updated.author
    const workObj = Array.isArray(updated.work) ? updated.work[0] : updated.work
    const recipientEmail = await resolveClerkUserEmail(authorObj?.clerk_user_id, deps)
    if (recipientEmail) {
      const sendFn =
        deps.sendApprovedEmail ||
        (await import('../lib/email/resend.ts')).sendFreeBoostApprovedEmail
      const workUrl = workObj?.slug
        ? `https://hatchpen.com/works/${workObj.slug}`
        : 'https://hatchpen.com/'
      const emailRes = await sendFn({
        to: recipientEmail,
        authorName: authorObj?.display_name || authorObj?.username || 'Writer',
        workTitle: updated.work_title || 'Your Story',
        placement: updated.placement === 'bingeable' ? 'bingeable' : 'trending',
        endsAt: updated.ends_at,
        workUrl,
      })
      emailSent = Boolean(emailRes?.success)
    }
  } catch (err) {
    console.warn('[executeApproveFreePromotionRequest] Email notice:', err)
  }

  return {
    success: true,
    message: `"${updated.work_title}" is now boosted live for 30 days!${emailSent ? ' Congrats email sent.' : ''}`,
    emailSent,
    endsAt: updated.ends_at,
  }
}

/**
 * Admin: Rejects a pending free boost request cleanly.
 */
export async function executeRejectFreePromotionRequest(
  adminToken: string,
  orderId: string,
  reason?: string,
  deps: RazorpayDependencies = {}
): Promise<{ success: boolean; message: string }> {
  const verifyFn = deps.verifyAdminToken || isValidAdminToken
  if (!verifyFn(adminToken)) {
    throw new Error('Unauthorized admin access.')
  }

  const cleanOrderId = (orderId || '').trim()
  if (!cleanOrderId) {
    return { success: false, message: 'Order ID is required.' }
  }

  const admin = deps.createAdminClient ? deps.createAdminClient() : createAdminClient()
  const nowIso = new Date().toISOString()

  const { data: updated, error } = await admin
    .from('work_promotion_orders')
    .update({
      status: 'rejected',
      rejection_reason: (reason || '').trim() || 'Not eligible for free promotion at this time.',
      reviewed_at: nowIso,
      updated_at: nowIso,
    })
    .eq('id', cleanOrderId)
    .eq('amount_paise', 0)
    .eq('status', 'pending_approval')
    .select('id, work_title')
    .maybeSingle()

  if (error || !updated) {
    return {
      success: false,
      message: error?.message || 'Pending free boost request not found or already reviewed.',
    }
  }

  return {
    success: true,
    message: `Free boost request for "${updated.work_title}" rejected.`,
  }
}

// ==============================================================================
// TanStack Start RPC Server Functions
// ==============================================================================

export const requestFreeFirstPromotionServerFn = createServerFn({ method: 'POST' })
  .validator((data: { workId: string; placement: PromotionPlacement }) => data)
  .handler(async ({ data }) => {
    return executeRequestFreeFirstPromotion(data)
  })

export const getWriterPromotionStatesServerFn = createServerFn({ method: 'GET' })
  .handler(async () => {
    return executeGetWriterPromotionStates()
  })

export const adminGetFreePromotionRequestsServerFn = createServerFn({ method: 'POST' })
  .validator((data: { adminToken: string }) => data)
  .handler(async ({ data }) => {
    return executeGetAdminFreePromotionRequests(data.adminToken)
  })

export const adminApproveFreePromotionRequestServerFn = createServerFn({ method: 'POST' })
  .validator((data: { adminToken: string; orderId: string }) => data)
  .handler(async ({ data }) => {
    return executeApproveFreePromotionRequest(data.adminToken, data.orderId)
  })

export const adminRejectFreePromotionRequestServerFn = createServerFn({ method: 'POST' })
  .validator((data: { adminToken: string; orderId: string; reason?: string }) => data)
  .handler(async ({ data }) => {
    return executeRejectFreePromotionRequest(data.adminToken, data.orderId, data.reason)
  })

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
