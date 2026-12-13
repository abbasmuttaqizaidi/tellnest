import { defineHandler } from 'nitro'
import { executeCreatePromotionOrder } from './razorpay.ts'

/**
 * REST Endpoint: POST /api/create-order
 * Creates a Razorpay promotion order using authoritative server pricing.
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

    const res = await executeCreatePromotionOrder({
      workId: String(body?.workId || body?.work_id || ''),
      placement: body?.placement === 'bingeable' ? 'bingeable' : body?.placement === 'featured' ? 'featured' : 'trending',
      amount: body?.amount !== undefined ? Number(body.amount) : undefined,
    })

    if (!res.success) {
      const status = res.httpStatus || (res.message?.includes('Razorpay') ? 500 : 400)
      return new Response(JSON.stringify({ success: false, error: res.message }), {
        status,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    return new Response(
      JSON.stringify({
        success: true,
        order_id: res.orderId,
        amount: res.amountPaise,
        currency: res.currency || 'INR',
        key_id: res.keyId,
        ...(res.checkoutConfigId ? { checkout_config_id: res.checkoutConfigId } : {}),
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    )
  },
})
