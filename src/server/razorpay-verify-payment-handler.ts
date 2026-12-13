import { defineHandler } from 'nitro'
import { executeVerifyPromotionPayment } from './razorpay.ts'

/**
 * REST Endpoint: POST /api/verify-payment
 * Verifies Razorpay HMAC-SHA256 payment signature and activates the paid boost cleanly.
 */
export default defineHandler({
  fetch: async (req: Request) => {
    if (req.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
        status: 405,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    let body: any
    try {
      body = await req.json()
    } catch {
      return new Response(JSON.stringify({ success: false, error: 'Invalid JSON request body.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    const res = await executeVerifyPromotionPayment({
      workId: String(body?.workId || body?.work_id || ''),
      razorpayOrderId: String(body?.razorpay_order_id || body?.razorpayOrderId || ''),
      razorpayPaymentId: String(body?.razorpay_payment_id || body?.razorpayPaymentId || ''),
      razorpaySignature: String(body?.razorpay_signature || body?.razorpaySignature || ''),
    })

    if (!res.success) {
      const status = res.httpStatus || 400
      return new Response(JSON.stringify({ success: false, error: res.message }), {
        status,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    return new Response(
      JSON.stringify({
        success: true,
        alreadyActivated: Boolean(res.alreadyActivated),
        message: res.message,
        promotion: res.promotion || null,
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    )
  },
})
