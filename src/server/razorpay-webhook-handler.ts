import { defineHandler } from 'nitro'
import { executeHandleRazorpayWebhook } from './razorpay.ts'

/**
 * Razorpay Asynchronous Webhook Endpoint
 * Route: POST /api/webhooks/razorpay
 *
 * Verifies exact raw-body HMAC-SHA256 signature (`x-razorpay-signature`)
 * and activates paid promotions cleanly even if the user closed Checkout early.
 */
export default defineHandler({
  fetch: async (req: Request) => {
    if (req.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
        status: 405,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    const signatureHeader = req.headers.get('x-razorpay-signature') || ''
    const rawBody = await req.text()
    const result = await executeHandleRazorpayWebhook(rawBody, signatureHeader)

    return new Response(JSON.stringify(result.body), {
      status: result.status,
      headers: { 'Content-Type': 'application/json' },
    })
  },
})
