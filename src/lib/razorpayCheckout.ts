const RAZORPAY_SCRIPT_SRC = 'https://checkout.razorpay.com/v1/checkout.js'

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, any>) => {
      open: () => void
      on: (event: string, cb: (res: any) => void) => void
    }
  }
}

let loadPromise: Promise<void> | null = null

/**
 * Loads Razorpay Checkout SDK lazily in the browser.
 * Safe to invoke repeatedly; deduplicates concurrent script loads.
 */
export function loadRazorpayCheckoutScript(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Razorpay Checkout is only available in the browser.'))
  }

  if (typeof window.Razorpay === 'function') {
    return Promise.resolve()
  }

  if (loadPromise) {
    return loadPromise
  }

  loadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_SCRIPT_SRC}"]`
    )
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener(
        'error',
        () => {
          loadPromise = null
          reject(new Error('Could not load Razorpay Checkout. Check your connection or ad blocker.'))
        },
        { once: true }
      )
      return
    }

    const script = document.createElement('script')
    script.src = RAZORPAY_SCRIPT_SRC
    script.async = true
    script.onload = () => {
      if (typeof window.Razorpay === 'function') {
        resolve()
      } else {
        loadPromise = null
        reject(new Error('Razorpay Checkout script loaded but failed to initialize.'))
      }
    }
    script.onerror = () => {
      loadPromise = null
      reject(new Error('Could not load Razorpay Checkout. Check your connection or ad blocker.'))
    }
    document.body.appendChild(script)
  })

  return loadPromise
}
