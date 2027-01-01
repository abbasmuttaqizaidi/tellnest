import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {
  PROMOTION_PLACEMENTS,
  MAX_BINGEABLE_CHAPTERS,
  MAX_PROMOTION_MONTHS,
  DAYS_PER_MONTH,
  calculatePlacementEstimate,
  checkPromotionPlacementEligibility,
} from '../src/lib/promotions.ts'
import {
  buildShortRazorpayReceipt,
  resolveRazorpayConfigFromEnv,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
  executeCreatePromotionOrder,
  executeVerifyPromotionPayment,
  executeHandleRazorpayWebhook,
  executeGetAdminLocalhostPromotions,
  executeUndoLocalhostWorkPromotion,
  executeTrackPromotionEvent,
  executeRequestFreeFirstPromotion,
  executeApproveFreePromotionRequest,
  executeRejectFreePromotionRequest,
  executeGetWorkPromotionStatus,
  executeGetWriterPromotionStates,
} from '../src/server/razorpay.ts'
import {
  groupPromotionEventsIntoFunnelSessions,
  executeGetAdminPromotionFunnel,
} from '../src/server/admin.ts'

test('Promotions Placement Rules & Receipt Cap: canonical ₹499 Trending (Recommended), ₹299 Bingeable (<=2 chs), ₹899 Featured (Coming Soon), receipt <= 40 chars', () => {
  assert.equal(MAX_BINGEABLE_CHAPTERS, 2)
  assert.equal(MAX_PROMOTION_MONTHS, 1)
  assert.equal(DAYS_PER_MONTH, 30)

  assert.equal(PROMOTION_PLACEMENTS.trending.monthlyRateInr, 499)
  assert.equal(PROMOTION_PLACEMENTS.trending.recommended, true)
  assert.equal(PROMOTION_PLACEMENTS.bingeable.monthlyRateInr, 299)
  assert.equal(PROMOTION_PLACEMENTS.featured.monthlyRateInr, 899)
  assert.equal(PROMOTION_PLACEMENTS.featured.comingSoon, true)

  assert.equal(checkPromotionPlacementEligibility('trending', 10).eligible, true)
  assert.equal(checkPromotionPlacementEligibility('bingeable', 0).eligible, false)
  assert.equal(checkPromotionPlacementEligibility('bingeable', 1).eligible, true)
  assert.equal(checkPromotionPlacementEligibility('bingeable', 2).eligible, true)
  assert.equal(checkPromotionPlacementEligibility('bingeable', 3).eligible, false)
  assert.equal(checkPromotionPlacementEligibility('featured', 2).eligible, false)

  assert.equal(calculatePlacementEstimate('trending').totalBudgetInr, 499)
  assert.equal(calculatePlacementEstimate('bingeable').totalBudgetInr, 299)

  const receipt = buildShortRazorpayReceipt('58640adb-e096-4a54-9bb7-de238b2a41ff')
  assert.ok(receipt.length <= 40 && receipt.length > 5, `Receipt "${receipt}" must fit Razorpay 40-char limit`)

  const testCfg = resolveRazorpayConfigFromEnv({
    RAZORPAY_KEY_ID: 'rzp_test_abc123',
    RAZORPAY_KEY_SECRET: 'sec_test',
    RAZORPAY_WEBHOOK_SECRET: 'wh_test',
    RAZORPAY_CHECKOUT_CONFIG_ID: 'config_UBgLxHHhOn8Oyv',
  })
  assert.equal(testCfg?.isTestMode, true)
  assert.equal(testCfg?.checkoutConfigId, 'config_UBgLxHHhOn8Oyv')

  const liveCfg = resolveRazorpayConfigFromEnv({
    RAZORPAY_KEY_ID: 'rzp_live_xyz789',
    RAZORPAY_KEY_SECRET: 'sec_live',
    RAZORPAY_WEBHOOK_SECRET: 'wh_live',
  })
  assert.equal(liveCfg?.isTestMode, false)
  assert.equal(liveCfg?.checkoutConfigId, undefined)
  assert.equal(resolveRazorpayConfigFromEnv({}), null)
})

test('Razorpay Cryptography: verifies payment and raw-body webhook HMAC-SHA256 signatures strictly', async () => {
  const secret = 'rzp_secret_for_tests'
  const orderId = 'order_Test12345'
  const paymentId = 'pay_Test67890'
  const validSig = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex')

  assert.equal(await verifyRazorpayPaymentSignature(orderId, paymentId, validSig, secret), true)
  assert.equal(await verifyRazorpayPaymentSignature(orderId, paymentId, validSig.slice(0, -1) + '0', secret), false)
  assert.equal(await verifyRazorpayPaymentSignature('order_Tampered', paymentId, validSig, secret), false)
  assert.equal(await verifyRazorpayPaymentSignature(orderId, paymentId, 'short', secret), false)

  const rawBody = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: paymentId, order_id: orderId, amount: 49900, currency: 'INR' } } } })
  const whSecret = 'webhook_secret_xyz'
  const whSig = crypto.createHmac('sha256', whSecret).update(rawBody).digest('hex')

  assert.equal(await verifyRazorpayWebhookSignature(rawBody, whSig, whSecret), true)
  assert.equal(await verifyRazorpayWebhookSignature(rawBody + ' ', whSig, whSecret), false)
  assert.equal(await verifyRazorpayWebhookSignature(rawBody, 'bad_sig', whSecret), false)
})

test('Razorpay Order Creation: enforces auth, public visibility, non-religious rule, bingeable cap, active boost guard, and test mode tagging', async () => {
  const testConfig = {
    keyId: 'rzp_test_key',
    keySecret: 'rzp_test_secret',
    webhookSecret: 'rzp_wh_secret',
    isTestMode: true,
  }

  const missingCfg = await executeCreatePromotionOrder(
    { workId: '58640adb-e096-4a54-9bb7-de238b2a41ff', placement: 'trending' },
    { getConfig: () => null }
  )
  assert.equal(missingCfg.success, false)
  assert.equal(missingCfg.httpStatus, 500)
  assert.match(missingCfg.message || '', /not configured/i)

  const unauthCreate = await executeCreatePromotionOrder(
    { workId: '58640adb-e096-4a54-9bb7-de238b2a41ff', placement: 'trending' },
    { getConfig: () => testConfig, getAuthState: async () => ({ userId: null }) }
  )
  assert.equal(unauthCreate.success, false)
  assert.equal(unauthCreate.httpStatus, 401)

  const subMinAmount = await executeCreatePromotionOrder(
    { workId: '58640adb-e096-4a54-9bb7-de238b2a41ff', placement: 'trending', amount: 50 },
    { getConfig: () => testConfig, getAuthState: async () => ({ userId: 'clerk-1' }) }
  )
  assert.equal(subMinAmount.success, false)
  assert.equal(subMinAmount.httpStatus, 400)

  const createMockDb = ({ workRow, publishedChaptersCount = 1, activeOrders = [] }) => {
    let insertedOrder = null
    return {
      getInserted: () => insertedOrder,
      client: {
        from(table) {
          if (table === 'profiles') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: { id: 'author-1', username: 'writer1', display_name: 'Writer One' },
                    error: null,
                  }),
                }),
              }),
            }
          }
          if (table === 'works') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: workRow, error: null }),
                }),
              }),
            }
          }
          if (table === 'chapters') {
            return {
              select: () => ({
                eq: () => ({
                  eq: async () => ({ count: publishedChaptersCount, error: null }),
                }),
              }),
            }
          }
          if (table === 'work_promotion_orders') {
            return {
              select: () => ({
                eq: () => ({
                  eq: () => ({
                    eq: () => ({
                      gt: () => ({
                        order: () => ({
                          limit: async () => ({ data: activeOrders, error: null }),
                        }),
                      }),
                    }),
                  }),
                }),
              }),
              insert: async (payload) => {
                insertedOrder = payload
                return { error: null }
              },
            }
          }
          throw new Error(`Unexpected table ${table}`)
        },
      },
    }
  }

  // Unlisted work must fail before charging author
  const unlistedDb = createMockDb({
    workRow: {
      id: '58640adb-e096-4a54-9bb7-de238b2a41ff',
      title: 'Hidden Story',
      author_id: 'author-1',
      publication_status: 'published',
      visibility: 'unlisted',
      chapter_count: 1,
    },
  })
  const unlistedRes = await executeCreatePromotionOrder(
    { workId: '58640adb-e096-4a54-9bb7-de238b2a41ff', placement: 'trending' },
    {
      getConfig: () => testConfig,
      getAuthState: async () => ({ userId: 'clerk-1' }),
      createAdminClient: () => unlistedDb.client,
    }
  )
  assert.equal(unlistedRes.success, false)
  assert.match(unlistedRes.message || '', /Public/i)

  // Religious work must fail because Home feeds exclude it
  const religiousDb = createMockDb({
    workRow: {
      id: '58640adb-e096-4a54-9bb7-de238b2a41ff',
      title: 'Sacred Verse',
      author_id: 'author-1',
      publication_status: 'published',
      visibility: 'public',
      chapter_count: 1,
      categories: { name: 'Religion & Spirituality', slug: 'religion-spirituality' },
    },
  })
  const religiousRes = await executeCreatePromotionOrder(
    { workId: '58640adb-e096-4a54-9bb7-de238b2a41ff', placement: 'trending' },
    {
      getConfig: () => testConfig,
      getAuthState: async () => ({ userId: 'clerk-1' }),
      createAdminClient: () => religiousDb.client,
    }
  )
  assert.equal(religiousRes.success, false)
  assert.match(religiousRes.message || '', /excluded/i)

  // Existing active non-expired promotion must block duplicate purchase
  const dupDb = createMockDb({
    workRow: {
      id: '58640adb-e096-4a54-9bb7-de238b2a41ff',
      title: 'Boosted Already',
      author_id: 'author-1',
      publication_status: 'published',
      visibility: 'public',
      chapter_count: 2,
    },
    activeOrders: [{ id: 'ord-existing', placement: 'trending', ends_at: '2099-01-01T00:00:00Z' }],
  })
  const dupRes = await executeCreatePromotionOrder(
    { workId: '58640adb-e096-4a54-9bb7-de238b2a41ff', placement: 'trending' },
    {
      getConfig: () => testConfig,
      getAuthState: async () => ({ userId: 'clerk-1' }),
      createAdminClient: () => dupDb.client,
    }
  )
  assert.equal(dupRes.success, false)
  assert.match(dupRes.message || '', /already has an active Home promotion/i)

  // Happy path Bingeable order creates exact 29900 paise INR order + tags is_test_mode
  let receivedOrderArgs = null
  const happyDb = createMockDb({
    workRow: {
      id: '58640adb-e096-4a54-9bb7-de238b2a41ff',
      title: 'Two Chapter Hit',
      author_id: 'author-1',
      publication_status: 'published',
      visibility: 'public',
      chapter_count: 2,
      categories: { name: 'Fantasy', slug: 'fantasy' },
    },
    publishedChaptersCount: 2,
  })
  const okRes = await executeCreatePromotionOrder(
    { workId: '58640adb-e096-4a54-9bb7-de238b2a41ff', placement: 'bingeable' },
    {
      getConfig: () => ({ ...testConfig, checkoutConfigId: 'config_UBgLxHHhOn8Oyv' }),
      getAuthState: async () => ({ userId: 'clerk-1' }),
      createAdminClient: () => happyDb.client,
      createRazorpayClient: () => ({
        orders: {
          create: async (args) => {
            receivedOrderArgs = args
            return { id: 'order_Binge299', amount: args.amount, currency: args.currency }
          },
        },
      }),
    }
  )
  assert.equal(okRes.success, true)
  assert.equal(okRes.orderId, 'order_Binge299')
  assert.equal(okRes.amountPaise, 29900)
  assert.equal(okRes.isTestMode, true)
  assert.equal(okRes.checkoutConfigId, 'config_UBgLxHHhOn8Oyv')
  assert.equal(receivedOrderArgs.amount, 29900)
  assert.equal(receivedOrderArgs.currency, 'INR')
  assert.equal(receivedOrderArgs.checkout_config_id, 'config_UBgLxHHhOn8Oyv')
  assert.ok(receivedOrderArgs.receipt.length <= 40)
  assert.equal(happyDb.getInserted()?.is_test_mode, true)
  assert.equal(happyDb.getInserted()?.status, 'created')

  // Mode mismatch / missing checkout_config_id must automatically fall back cleanly without blocking order creation
  const mismatchDb = createMockDb({
    workRow: {
      id: '58640adb-e096-4a54-9bb7-de238b2a41ff',
      title: 'Two Chapter Hit',
      author_id: 'author-1',
      publication_status: 'published',
      visibility: 'public',
      chapter_count: 2,
      categories: { name: 'Fantasy', slug: 'fantasy' },
    },
    publishedChaptersCount: 2,
  })
  let orderCreateCalls = 0
  const fallbackRes = await executeCreatePromotionOrder(
    { workId: '58640adb-e096-4a54-9bb7-de238b2a41ff', placement: 'bingeable' },
    {
      getConfig: () => ({ ...testConfig, checkoutConfigId: 'config_WrongMode999' }),
      getAuthState: async () => ({ userId: 'clerk-1' }),
      createAdminClient: () => mismatchDb.client,
      createRazorpayClient: () => ({
        orders: {
          create: async (args) => {
            orderCreateCalls++
            if (args.checkout_config_id) {
              throw { error: { description: 'The id provided does not exist' } }
            }
            return { id: 'order_Fallback299', amount: args.amount, currency: args.currency }
          },
        },
      }),
    }
  )
  assert.equal(orderCreateCalls, 2)
  assert.equal(fallbackRes.success, true)
  assert.equal(fallbackRes.orderId, 'order_Fallback299')
  assert.equal(fallbackRes.checkoutConfigId, undefined)
})

test('Razorpay Verify & Webhook Idempotency: activates paid 30-day boost atomically without double activation', async () => {
  const cfg = {
    keyId: 'rzp_live_key',
    keySecret: 'live_key_secret_999',
    webhookSecret: 'live_wh_secret_888',
    isTestMode: false,
  }

  let dbRow = {
    id: 'promo-ord-1',
    work_id: 'work-uuid-1',
    work_title: 'Test Book',
    author_id: 'author-1',
    placement: 'trending',
    amount_paise: 49900,
    currency: 'INR',
    duration_days: 30,
    razorpay_order_id: 'order_Trend499',
    razorpay_payment_id: null,
    razorpay_signature: null,
    is_test_mode: false,
    status: 'created',
    starts_at: null,
    ends_at: null,
    activated_via: null,
  }

  const mockAdmin = {
    from(table) {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { id: 'author-1' }, error: null }),
            }),
          }),
        }
      }
      if (table === 'work_promotion_orders') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { ...dbRow }, error: null }),
            }),
          }),
          update: (payload) => ({
            eq: () => ({
              in: () => ({
                select: () => ({
                  maybeSingle: async () => {
                    if (dbRow.status === 'paid') {
                      return { data: null, error: null }
                    }
                    dbRow = { ...dbRow, ...payload }
                    return { data: { ...dbRow }, error: null }
                  },
                }),
              }),
              eq: async () => {
                if (dbRow.status === 'created') dbRow = { ...dbRow, ...payload }
                return { error: null }
              },
            }),
          }),
        }
      }
      throw new Error(`Unexpected table ${table}`)
    },
  }

  const paymentId = 'pay_Captured123'
  const validSig = crypto
    .createHmac('sha256', cfg.keySecret)
    .update(`order_Trend499|${paymentId}`)
    .digest('hex')

  // Bad signature rejects
  const badVerify = await executeVerifyPromotionPayment(
    {
      workId: 'work-uuid-1',
      razorpayOrderId: 'order_Trend499',
      razorpayPaymentId: paymentId,
      razorpaySignature: '0'.repeat(64),
    },
    { getConfig: () => cfg, getAuthState: async () => ({ userId: 'clerk-1' }), createAdminClient: () => mockAdmin }
  )
  assert.equal(badVerify.success, false)

  // First valid verify activates immediately for 30 days
  const firstVerify = await executeVerifyPromotionPayment(
    {
      workId: 'work-uuid-1',
      razorpayOrderId: 'order_Trend499',
      razorpayPaymentId: paymentId,
      razorpaySignature: validSig,
    },
    { getConfig: () => cfg, getAuthState: async () => ({ userId: 'clerk-1' }), createAdminClient: () => mockAdmin }
  )
  assert.equal(firstVerify.success, true)
  assert.equal(firstVerify.promotion?.placement, 'trending')
  assert.equal(firstVerify.promotion?.amountInr, 499)
  assert.equal(dbRow.activated_via, 'checkout_verify')
  const startMs = new Date(dbRow.starts_at).getTime()
  const endMs = new Date(dbRow.ends_at).getTime()
  assert.equal(Math.round((endMs - startMs) / 86400000), 30)

  // Webhook arriving afterwards sees alreadyActivated idempotently and returns 200
  const whPayload = JSON.stringify({
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: paymentId,
          order_id: 'order_Trend499',
          amount: 49900,
          currency: 'INR',
        },
      },
    },
  })
  const whSig = crypto.createHmac('sha256', cfg.webhookSecret).update(whPayload).digest('hex')

  const badWh = await executeHandleRazorpayWebhook(whPayload, 'bad_wh_sig', {
    getConfig: () => cfg,
    createAdminClient: () => mockAdmin,
  })
  assert.equal(badWh.status, 401)

  const okWh = await executeHandleRazorpayWebhook(whPayload, whSig, {
    getConfig: () => cfg,
    createAdminClient: () => mockAdmin,
  })
  assert.equal(okWh.status, 200)
  assert.equal(okWh.body.alreadyActivated, true)
  assert.equal(dbRow.activated_via, 'checkout_verify', 'Idempotent webhook must preserve original activation without extending window')
})

test('Razorpay Wiring Invariants: Vite webhook route, test/live feed isolation, and scroll-lock-safe Checkout UI', () => {
  const worksSrc = fs.readFileSync(path.resolve('src/server/works.ts'), 'utf8')
  const viteSrc = fs.readFileSync(path.resolve('vite.config.ts'), 'utf8')
  const modalSrc = fs.readFileSync(path.resolve('src/components/PromoteStoryModal.tsx'), 'utf8')
  const checkoutSrc = fs.readFileSync(path.resolve('src/lib/razorpayCheckout.ts'), 'utf8')
  const adminSrc = fs.readFileSync(path.resolve('src/routes/secret-adminpanel.tsx'), 'utf8')
  const adminWorksSrc = fs.readFileSync(path.resolve('src/components/admin/AdminWorksSection.tsx'), 'utf8')

  assert.ok(worksSrc.includes('work_promotion_orders') && worksSrc.includes("eq('is_test_mode', false)"), 'Home Trending/Bingeable queries must filter is_test_mode = false in prod')
  assert.ok(viteSrc.includes("route: '/api/webhooks/razorpay'"), 'Nitro webhook route must be registered in vite.config.ts')
  assert.ok(viteSrc.includes("route: '/api/create-order'") && viteSrc.includes("route: '/api/verify-payment'"), 'REST /api/create-order and /api/verify-payment handlers must be registered in vite.config.ts')
  assert.ok(modalSrc.includes('createPromotionOrderServerFn') && modalSrc.includes('verifyPromotionPaymentServerFn'))
  assert.ok(modalSrc.includes('useScrollLock(isOpen && !isCheckoutActive)'), 'Modal must release scroll lock while Razorpay iframe is active')
  assert.ok(modalSrc.includes('checkout_config_id: checkoutConfigId'), 'Razorpay Checkout must forward checkout_config_id when configured')
  assert.ok(modalSrc.includes("flows: ['qr', 'intent']") && modalSrc.includes("method: 'card'") && modalSrc.includes('show_default_blocks: false'), 'Razorpay Checkout fallback must restrict payment methods to Card and UPI QR/Intent')
  assert.ok(modalSrc.includes('Recommended') && modalSrc.includes('Coming Soon') && modalSrc.includes('1 Month'))
  assert.ok(modalSrc.includes('Boost • ₹') && !modalSrc.includes('Request • ₹'), 'Primary promotion button must say Boost')
  assert.ok(checkoutSrc.includes('https://checkout.razorpay.com/v1/checkout.js'))
  assert.ok(adminSrc.includes('adminUndoLocalhostWorkPromotionServerFn') && adminWorksSrc.includes('Undo Test Boost'), 'Admin panel must expose Undo Test Boost controls')
})

test('Admin Localhost Test Promotion Undo: cancels ONLY is_test_mode = true rows and enforces admin auth', async () => {
  await assert.rejects(
    async () => {
      await executeGetAdminLocalhostPromotions('bad-token', { verifyAdminToken: () => false })
    },
    { message: /Unauthorized admin access/ }
  )

  await assert.rejects(
    async () => {
      await executeUndoLocalhostWorkPromotion('bad-token', { workId: 'w1' }, { verifyAdminToken: () => false })
    },
    { message: /Unauthorized admin access/ }
  )

  const filtersApplied = []
  let updatedPayload = null
  const mockAdmin = {
    from(table) {
      assert.equal(table, 'work_promotion_orders')
      return {
        update(payload) {
          updatedPayload = payload
          const chain = {
            eq(col, val) {
              filtersApplied.push([col, val])
              return chain
            },
            async select() {
              return { data: [{ id: 'ord-test-1', work_id: 'w-local-1' }], error: null }
            },
          }
          return chain
        },
      }
    },
  }

  const res = await executeUndoLocalhostWorkPromotion(
    'valid-token',
    { workId: 'w-local-1' },
    { verifyAdminToken: () => true, createAdminClient: () => mockAdmin }
  )

  assert.equal(res.success, true)
  assert.equal(res.cancelledCount, 1)
  assert.equal(updatedPayload.status, 'cancelled')
  assert.ok(
    filtersApplied.some(([c, v]) => c === 'is_test_mode' && v === true),
    'Admin localhost undo MUST strictly filter is_test_mode = true so live promotions are never touched'
  )
})

test('2-Level Boost Funnel Tracking: records modal_opened & boost_clicked idempotently and skips already-boosted stories', async () => {
  const validWorkId = '58640adb-e096-4a54-9bb7-de238b2a41ff'
  const validSessionId = '11111111-2222-4333-8444-555555555555'

  const badEvt = await executeTrackPromotionEvent({
    funnelSessionId: 'bad-id',
    eventType: 'modal_opened',
    workId: validWorkId,
  })
  assert.equal(badEvt.success, false)

  const unauthEvt = await executeTrackPromotionEvent(
    { funnelSessionId: validSessionId, eventType: 'modal_opened', workId: validWorkId },
    { getAuthState: async () => ({ userId: null }) }
  )
  assert.equal(unauthEvt.success, false)

  const makeTrackingDb = ({ activeOrders = [] }) => {
    const upserts = []
    return {
      getUpserts: () => upserts,
      client: {
        from(table) {
          if (table === 'profiles') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: { id: 'author-uuid-1' }, error: null }),
                }),
              }),
            }
          }
          if (table === 'works') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: { id: validWorkId, title: 'Crimson Ink', author_id: 'author-uuid-1' },
                    error: null,
                  }),
                }),
              }),
            }
          }
          if (table === 'work_promotion_orders') {
            return {
              select: () => ({
                eq: () => ({
                  eq: () => ({
                    gt: () => ({
                      limit: async () => ({ data: activeOrders, error: null }),
                    }),
                  }),
                }),
              }),
            }
          }
          if (table === 'work_promotion_events') {
            return {
              upsert: async (payload, opts) => {
                upserts.push({ payload, opts })
                return { error: null }
              },
            }
          }
          throw new Error(`Unexpected table: ${table}`)
        },
      },
    }
  }

  // Already boosted story -> MUST skip tracking
  const boostedDb = makeTrackingDb({ activeOrders: [{ id: 'paid-promo-1' }] })
  const skippedRes = await executeTrackPromotionEvent(
    { funnelSessionId: validSessionId, eventType: 'modal_opened', workId: validWorkId },
    {
      getAuthState: async () => ({ userId: 'clerk-author-1' }),
      createAdminClient: () => boostedDb.client,
    }
  )
  assert.equal(skippedRes.success, true)
  assert.equal(skippedRes.skipped, true)
  assert.equal(skippedRes.reason, 'already_boosted')
  assert.equal(boostedDb.getUpserts().length, 0)

  // Unboosted story -> records Level 1 modal_opened & Level 2 boost_clicked cleanly
  const unboostedDb = makeTrackingDb({ activeOrders: [] })
  const l1Res = await executeTrackPromotionEvent(
    { funnelSessionId: validSessionId, eventType: 'modal_opened', workId: validWorkId },
    {
      getAuthState: async () => ({ userId: 'clerk-author-1' }),
      createAdminClient: () => unboostedDb.client,
      getConfig: () => ({ keyId: 'rzp_live_1', keySecret: 's', webhookSecret: 'w', isTestMode: false }),
    }
  )
  assert.equal(l1Res.success, true)
  assert.equal(l1Res.skipped, undefined)

  const l2Res = await executeTrackPromotionEvent(
    { funnelSessionId: validSessionId, eventType: 'boost_clicked', workId: validWorkId },
    {
      getAuthState: async () => ({ userId: 'clerk-author-1' }),
      createAdminClient: () => unboostedDb.client,
      getConfig: () => ({ keyId: 'rzp_live_1', keySecret: 's', webhookSecret: 'w', isTestMode: false }),
    }
  )
  assert.equal(l2Res.success, true)

  const recorded = unboostedDb.getUpserts()
  assert.equal(recorded.length, 2)
  assert.equal(recorded[0].payload.event_type, 'modal_opened')
  assert.equal(recorded[0].payload.work_title, 'Crimson Ink')
  assert.equal(recorded[0].payload.is_test_mode, false)
  assert.equal(recorded[0].opts.onConflict, 'funnel_session_id,event_type')
  assert.equal(recorded[1].payload.event_type, 'boost_clicked')

  // Admin aggregation + auth check
  await assert.rejects(
    async () => {
      await executeGetAdminPromotionFunnel('bad-token', { verifyAdminToken: () => false })
    },
    { message: /Unauthorized/ }
  )

  const grouped = groupPromotionEventsIntoFunnelSessions([
    {
      funnel_session_id: 'sess-clicked',
      event_type: 'boost_clicked',
      work_id: validWorkId,
      work_title: 'Crimson Ink',
      author_id: 'author-uuid-1',
      is_test_mode: false,
      created_at: '2026-12-15T10:02:00.000Z',
      author: { id: 'author-uuid-1', display_name: 'Aria', username: 'aria', avatar_path: null },
      work: { id: validWorkId, title: 'Crimson Ink', slug: 'crimson-ink' },
    },
    {
      funnel_session_id: 'sess-clicked',
      event_type: 'modal_opened',
      work_id: validWorkId,
      work_title: 'Crimson Ink',
      author_id: 'author-uuid-1',
      is_test_mode: false,
      created_at: '2026-12-15T10:01:00.000Z',
      author: { id: 'author-uuid-1', display_name: 'Aria', username: 'aria', avatar_path: null },
      work: { id: validWorkId, title: 'Crimson Ink', slug: 'crimson-ink' },
    },
    {
      funnel_session_id: 'sess-open-only',
      event_type: 'modal_opened',
      work_id: validWorkId,
      work_title: 'Crimson Ink',
      author_id: 'author-uuid-1',
      is_test_mode: true,
      created_at: '2026-12-15T09:50:00.000Z',
      author: { id: 'author-uuid-1', display_name: 'Aria', username: 'aria', avatar_path: null },
      work: { id: validWorkId, title: 'Crimson Ink', slug: 'crimson-ink' },
    },
  ])
  assert.equal(grouped.length, 2)
  assert.equal(grouped[0].funnelSessionId, 'sess-clicked')
  assert.equal(grouped[0].stage, 'clicked_boost')
  assert.equal(grouped[0].modalOpenedAt, '2026-12-15T10:01:00.000Z')
  assert.equal(grouped[0].boostClickedAt, '2026-12-15T10:02:00.000Z')
  assert.equal(grouped[1].funnelSessionId, 'sess-open-only')
  assert.equal(grouped[1].stage, 'opened_only')

  const modalSrc = fs.readFileSync(path.resolve('src/components/PromoteStoryModal.tsx'), 'utf8')
  assert.ok(modalSrc.includes('if (!existingPromo && !existingPending && !trackedOpenRef.current)'), 'PromoteStoryModal must skip Level 1 when story is already promoted or pending')
  assert.ok(modalSrc.includes("eventType: 'boost_clicked'"), 'PromoteStoryModal must track Level 2 click inside handleRequestPayment')
})

test('Promote Two-Step Publish Gate: Promote buttons always visible and unpublished stories publish all chapters before packages', () => {
  const writeIndexSrc = fs.readFileSync(path.resolve('src/routes/write.index.tsx'), 'utf8')
  const manageSrc = fs.readFileSync(path.resolve('src/routes/write.manage.$workId.tsx'), 'utf8')
  const modalSrc = fs.readFileSync(path.resolve('src/components/PromoteStoryModal.tsx'), 'utf8')

  assert.ok(!writeIndexSrc.includes("{work.status === 'Published' &&"), '/write cards must keep Promote button visible even for Draft stories')
  assert.ok(!manageSrc.includes("{publicationStatus === 'Published' && (\n              <button\n                type=\"button\"\n                onClick={() => setIsPromoteModalOpen(true)}"), '/write/manage must keep Promote button visible even when story is Draft')
  assert.ok(
    manageSrc.includes('flex-1 inline-flex items-center justify-center rounded-lg border border-black') &&
      manageSrc.includes('<span>Promote</span>'),
    '/write/manage must render Promote button below the Publish, Lores, Add row alongside Story Health pill'
  )
  assert.ok(
    modalSrc.includes('Story must be published first') &&
      modalSrc.includes('Publish Story') &&
      modalSrc.includes('publishAllChapters: true') &&
      modalSrc.includes('will publish this story and all'),
    'PromoteStoryModal must show Step 1 Publish prompt with minimal all-chapters info and pass publishAllChapters: true before Step 2 packages'
  )
})

test('Free First-Time Boost: request creates pending_approval + email #1, blocks duplicates, admin approve activates 30d + email #2, reject preserves cleanly', async () => {
  const workId = '22222222-2222-2222-2222-222222222222'
  const authorId = '33333333-3333-3333-3333-333333333333'
  const clerkId = 'user_first_boost_1'
  const orders = []
  const sentPendingEmails = []
  const sentApprovedEmails = []

  const makeChain = (rowsRef) => {
    let filters = []
    let updatePatch = null
    let limitN = null
    let mode = 'select'
    const applyFilters = (arr) =>
      arr.filter((r) =>
        filters.every((f) => {
          if (f.type === 'eq') return r[f.col] === f.val
          if (f.type === 'in') return f.vals.includes(r[f.col])
          if (f.type === 'gt') return r[f.col] && new Date(r[f.col]).getTime() > new Date(f.val).getTime()
          return true
        })
      )
    const chain = {
      select() { return chain },
      eq(col, val) { filters.push({ type: 'eq', col, val }); return chain },
      in(col, vals) { filters.push({ type: 'in', col, vals }); return chain },
      gt(col, val) { filters.push({ type: 'gt', col, val }); return chain },
      order() { return chain },
      limit(n) { limitN = n; return chain },
      insert(payload) {
        mode = 'insert'
        const row = {
          id: `order-${rowsRef.length + 1}`,
          created_at: new Date().toISOString(),
          ...payload,
        }
        rowsRef.push(row)
        this._last = row
        return chain
      },
      update(patch) {
        mode = 'update'
        updatePatch = patch
        return chain
      },
      async single() {
        if (mode === 'insert') return { data: this._last, error: null }
        const matched = applyFilters(rowsRef)
        return { data: matched[0] || null, error: null }
      },
      async maybeSingle() {
        if (mode === 'update') {
          const matched = applyFilters(rowsRef)
          if (matched.length === 0) return { data: null, error: null }
          Object.assign(matched[0], updatePatch)
          return {
            data: {
              ...matched[0],
              author: { username: 'newauthor', display_name: 'New Author', clerk_user_id: clerkId },
              work: { slug: 'debut-story' },
            },
            error: null,
          }
        }
        const matched = applyFilters(rowsRef)
        return { data: matched[0] || null, error: null }
      },
      then(resolve) {
        const matched = applyFilters(rowsRef)
        return resolve({ data: limitN != null ? matched.slice(0, limitN) : matched, error: null })
      },
    }
    return chain
  }

  const mockAdmin = {
    from(table) {
      if (table === 'profiles') {
        return {
          select() { return this },
          eq() { return this },
          maybeSingle: async () => ({
            data: { id: authorId, username: 'newauthor', display_name: 'New Author', clerk_user_id: clerkId },
            error: null,
          }),
        }
      }
      if (table === 'works') {
        return {
          select() { return this },
          eq() { return this },
          maybeSingle: async () => ({
            data: {
              id: workId,
              title: 'Debut Story',
              slug: 'debut-story',
              author_id: authorId,
              publication_status: 'published',
              visibility: 'public',
              chapter_count: 2,
              categories: { id: 'c1', name: 'Novels', slug: 'novels' },
              work_genres: [{ genres: { id: 'g1', name: 'Drama', slug: 'drama' } }],
            },
            error: null,
          }),
        }
      }
      if (table === 'chapters') {
        return {
          select() { return this },
          eq() { return this },
          then(resolve) { return resolve({ count: 2, error: null }) },
        }
      }
      if (table === 'work_promotion_orders') {
        return makeChain(orders)
      }
      throw new Error(`Unexpected table: ${table}`)
    },
  }

  const deps = {
    getAuthState: async () => ({ userId: clerkId }),
    createAdminClient: () => mockAdmin,
    getConfig: () => ({ keyId: 'rzp_live_1', keySecret: 's', webhookSecret: 'w', isTestMode: false }),
    verifyAdminToken: (t) => t === 'valid-admin',
    resolveUserEmail: async () => 'author@example.com',
    sendPendingEmail: async (p) => { sentPendingEmails.push(p); return { success: true } },
    sendApprovedEmail: async (p) => { sentApprovedEmails.push(p); return { success: true } },
  }

  // 1. Before requesting: eligible for free first boost
  const before = await executeGetWorkPromotionStatus(workId, deps)
  assert.equal(before.isFreeFirstBoostEligible, true)
  assert.equal(before.pendingFreeRequest, null)
  assert.equal(before.activePromotion, null)

  // 2. Request free first-time boost -> pending_approval + Email #1
  const reqRes = await executeRequestFreeFirstPromotion({ workId, placement: 'bingeable' }, deps)
  assert.equal(reqRes.success, true)
  assert.equal(reqRes.emailSent, true)
  assert.equal(orders.length, 1)
  assert.equal(orders[0].amount_paise, 0)
  assert.equal(orders[0].status, 'pending_approval')
  assert.equal(sentPendingEmails.length, 1)
  assert.equal(sentPendingEmails[0].to, 'author@example.com')

  // 3. Duplicate request blocked
  const dupRes = await executeRequestFreeFirstPromotion({ workId, placement: 'trending' }, deps)
  assert.equal(dupRes.success, false)

  // 4. Writer Studio state reports pending pill & no longer eligible for another free boost
  const states = await executeGetWriterPromotionStates(deps)
  assert.equal(states.isFreeFirstBoostEligible, false)
  assert.equal(states.pendingByWorkId[workId]?.placement, 'bingeable')

  // 5. Unauthorized admin approve rejected
  await assert.rejects(() => executeApproveFreePromotionRequest('bad-token', orders[0].id, deps))

  // 6. Admin approves -> activates paid 30d window + Email #2 congrats
  const appRes = await executeApproveFreePromotionRequest('valid-admin', orders[0].id, deps)
  assert.equal(appRes.success, true)
  assert.equal(appRes.emailSent, true)
  assert.equal(orders[0].status, 'paid')
  assert.equal(orders[0].activated_via, 'admin_free_approval')
  assert.ok(orders[0].starts_at && orders[0].ends_at)
  assert.equal(sentApprovedEmails.length, 1)
  assert.equal(sentApprovedEmails[0].to, 'author@example.com')

  // 7. Reject path on a fresh pending row
  orders.push({
    id: 'order-reject-test',
    work_id: workId,
    work_title: 'Debut Story',
    author_id: authorId,
    placement: 'trending',
    amount_paise: 0,
    status: 'pending_approval',
    is_test_mode: false,
    created_at: new Date().toISOString(),
  })
  const rejRes = await executeRejectFreePromotionRequest('valid-admin', 'order-reject-test', 'Needs cover', deps)
  assert.equal(rejRes.success, true)
  assert.equal(orders.find((o) => o.id === 'order-reject-test')?.status, 'rejected')
  assert.equal(orders.find((o) => o.id === 'order-reject-test')?.rejection_reason, 'Needs cover')

  // 8. UI wiring checks (Studio pill, modal states, admin approval card, zero Sparkles)
  const writeIndexSrc = fs.readFileSync(path.resolve('src/routes/write.index.tsx'), 'utf8')
  const modalSrc = fs.readFileSync(path.resolve('src/components/PromoteStoryModal.tsx'), 'utf8')
  const adminPromoSrc = fs.readFileSync(path.resolve('src/components/admin/AdminPromotionsSection.tsx'), 'utf8')
  assert.ok(writeIndexSrc.includes('Boost Pending'))
  assert.ok(writeIndexSrc.includes('getWriterPromotionStatesServerFn'))
  assert.ok(modalSrc.includes('Request Free Boost'))
  assert.ok(modalSrc.includes('Free Boost Pending Approval'))
  assert.ok(adminPromoSrc.includes('Free First-Time Boost Requests'))
  assert.ok(adminPromoSrc.includes('Approve & Go Live'))
  assert.equal(modalSrc.includes('Sparkles'), false)
  assert.equal(adminPromoSrc.includes('Sparkles'), false)
})
