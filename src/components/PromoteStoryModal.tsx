import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CheckCircle2, Clock, Globe, Loader2, X } from 'lucide-react'
import { useScrollLock } from '../lib/scrollLock'
import {
  PROMOTION_PLACEMENTS,
  calculatePlacementEstimate,
  checkPromotionPlacementEligibility,
  type PromotionPlacement,
} from '../lib/promotions'
import { isReligiousWork } from '../lib/discover/filters'
import { loadRazorpayCheckoutScript } from '../lib/razorpayCheckout'
import { trackGoogleAnalyticsEvent } from '../lib/googleAnalytics'
import { clearClientStoryCache } from '../lib/storyClientCache'
import { updateWriterWorkPublicationServerFn } from '../server/writer'
import {
  createPromotionOrderServerFn,
  getWorkPromotionStatusServerFn,
  requestFreeFirstPromotionServerFn,
  trackPromotionEventServerFn,
  verifyPromotionPaymentServerFn,
  type ActiveWorkPromotion,
  type PendingFreePromotion,
} from '../server/razorpay'

function createFunnelSessionUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

interface PromoteStoryModalProps {
  isOpen: boolean
  onClose: () => void
  onStoryPublished?: (publishedChaptersCount: number) => void | Promise<void>
  onFreeBoostRequested?: (req: PendingFreePromotion) => void
  work: {
    id: string
    slug?: string
    title: string
    cover?: string
    category?: string
    categorySlug?: string
    genre?: string
    genreSlug?: string
    genres?: Array<{ id?: string; name?: string; slug?: string }>
    tags?: string[]
    status?: string
    visibility?: string
    publicationStatus?: string
    publication_status?: string
    chaptersCount?: number
    publishedChaptersCount?: number
    chapters?: Array<{ status?: string }>
  } | null
}

function resolveTotalChapterCount(work: PromoteStoryModalProps['work']): number {
  if (!work) return 0
  if (Array.isArray(work.chapters) && work.chapters.length > 0) {
    return work.chapters.length
  }
  return Math.max(0, Number(work.chaptersCount || 0))
}

function isWorkAlreadyPublished(work: PromoteStoryModalProps['work']): boolean {
  if (!work) return false
  const pub = String(work.publicationStatus || work.publication_status || '').toLowerCase()
  if (pub) return pub === 'published'
  return String(work.status || '').toLowerCase() === 'published'
}

function resolvePublishedChapterCount(work: PromoteStoryModalProps['work']): number {
  if (!work) return 0
  if (Array.isArray(work.chapters) && work.chapters.length > 0) {
    const pub = work.chapters.filter(
      (c) => String(c.status || '').toLowerCase() === 'published'
    ).length
    if (pub > 0) return pub
  }
  if (typeof work.publishedChaptersCount === 'number' && work.publishedChaptersCount > 0) {
    return work.publishedChaptersCount
  }
  return Math.max(0, Number(work.chaptersCount || 0))
}

export function PromoteStoryModal({
  isOpen,
  onClose,
  onStoryPublished,
  onFreeBoostRequested,
  work,
}: PromoteStoryModalProps) {
  const [mounted, setMounted] = useState(false)
  const [placement, setPlacement] = useState<PromotionPlacement>('trending')
  const [activePromo, setActivePromo] = useState<ActiveWorkPromotion | null>(null)
  const [pendingFreePromo, setPendingFreePromo] = useState<PendingFreePromotion | null>(null)
  const [isFreeFirstEligible, setIsFreeFirstEligible] = useState<boolean>(false)
  const [isLoadingStatus, setIsLoadingStatus] = useState(false)
  const [isPublishingStory, setIsPublishingStory] = useState(false)
  const [publishedStepState, setPublishedStepState] = useState<{
    workId: string
    chaptersCount: number
  } | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isCheckoutActive, setIsCheckoutActive] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const funnelSessionIdRef = useRef<string | null>(null)
  const trackedOpenRef = useRef<boolean>(false)
  const trackedClickRef = useRef<boolean>(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const didPublishHere = Boolean(work?.id && publishedStepState?.workId === work.id)
  const effectiveIsPublished = didPublishHere || isWorkAlreadyPublished(work)

  // Release scroll lock while Razorpay Checkout overlay is active so mobile/desktop scroll & focus work cleanly
  useScrollLock(isOpen && !isCheckoutActive)

  useEffect(() => {
    if (!isOpen) {
      setPlacement('trending')
      setErrorMessage(null)
      setIsPublishingStory(false)
      setPublishedStepState(null)
      setIsSubmitting(false)
      setIsCheckoutActive(false)
      setActivePromo(null)
      setPendingFreePromo(null)
      setIsFreeFirstEligible(false)
      funnelSessionIdRef.current = null
      trackedOpenRef.current = false
      trackedClickRef.current = false
      return
    }

    if (!funnelSessionIdRef.current) {
      funnelSessionIdRef.current = createFunnelSessionUuid()
    }

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isCheckoutActive && !isSubmitting && !isPublishingStory) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [isOpen, isCheckoutActive, isSubmitting, isPublishingStory, onClose])

  useEffect(() => {
    if (!isOpen || !work?.id || !effectiveIsPublished) return
    let cancelled = false
    setIsLoadingStatus(true)
    const activeSessionId = createFunnelSessionUuid()
    funnelSessionIdRef.current = activeSessionId
    trackedOpenRef.current = false
    trackedClickRef.current = false

    getWorkPromotionStatusServerFn({ data: { workId: work.id } })
      .then((res) => {
        if (cancelled) return
        const existingPromo = res?.activePromotion || null
        const existingPending = res?.pendingFreeRequest || null
        setActivePromo(existingPromo)
        setPendingFreePromo(existingPending)
        setIsFreeFirstEligible(Boolean(res?.isFreeFirstBoostEligible))

        // Level 1 tracking: only record if this story is NOT already boosted or pending
        if (!existingPromo && !existingPending && !trackedOpenRef.current) {
          trackedOpenRef.current = true
          trackGoogleAnalyticsEvent('boost_modal_opened', {
            work_id: work.id,
          })
          void trackPromotionEventServerFn({
            data: {
              funnelSessionId: activeSessionId,
              eventType: 'modal_opened',
              workId: work.id,
            },
          }).catch(() => {})
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsLoadingStatus(false)
      })
    return () => {
      cancelled = true
    }
  }, [isOpen, work?.id, effectiveIsPublished])

  if (!mounted || typeof document === 'undefined' || !isOpen || !work) return null

  const totalChaptersCount = resolveTotalChapterCount(work)
  const publishedChaptersCount = didPublishHere
    ? publishedStepState!.chaptersCount
    : resolvePublishedChapterCount(work)
  const estimate = calculatePlacementEstimate(placement)
  const selectedEligibility = checkPromotionPlacementEligibility(placement, publishedChaptersCount)

  const visibilityLower = didPublishHere ? 'public' : String(work.visibility || 'public').toLowerCase()
  const isUnlistedWork = visibilityLower === 'unlisted' || visibilityLower === 'private'
  const isReligiousBlocked = isReligiousWork(work)
  const canPurchase = effectiveIsPublished && selectedEligibility.eligible && !isUnlistedWork && !isReligiousBlocked

  const handlePublishStoryToPromote = async () => {
    if (!work?.id || isPublishingStory || totalChaptersCount === 0) return
    setIsPublishingStory(true)
    setErrorMessage(null)

    try {
      const res = await updateWriterWorkPublicationServerFn({
        data: {
          workId: work.id,
          publicationStatus: 'published',
          visibility: 'public',
          publishAllChapters: true,
        },
      })

      if (res?.success) {
        clearClientStoryCache(work.id)
        if (work.slug) clearClientStoryCache(work.slug)
        setPublishedStepState({
          workId: work.id,
          chaptersCount: totalChaptersCount,
        })
        if (onStoryPublished) {
          void Promise.resolve(onStoryPublished(totalChaptersCount)).catch(() => {})
        }
      } else {
        setErrorMessage('Could not publish your story. Please try again.')
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to publish story.')
    } finally {
      setIsPublishingStory(false)
    }
  }

  const handleRequestFreeBoost = async () => {
    if (!work?.id || !canPurchase || isSubmitting) return
    setIsSubmitting(true)
    setErrorMessage(null)

    try {
      const res = await requestFreeFirstPromotionServerFn({
        data: { workId: work.id, placement },
      })
      if (res?.success && res.pendingRequest) {
        setPendingFreePromo(res.pendingRequest)
        setIsFreeFirstEligible(false)
        onFreeBoostRequested?.(res.pendingRequest)
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('hatchpen:story-updated', { detail: { workId: work.id } }))
        }
      } else {
        setErrorMessage(res?.message || 'Unable to submit free boost request.')
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to submit free boost request.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleRequestPayment = async () => {
    if (!work?.id || isSubmitting || isCheckoutActive || !canPurchase || activePromo) return

    // Level 2 tracking: non-blocking record when user actually clicks Boost button
    if (!funnelSessionIdRef.current) {
      funnelSessionIdRef.current = createFunnelSessionUuid()
    }
    if (!trackedClickRef.current) {
      trackedClickRef.current = true
      trackGoogleAnalyticsEvent('boost_button_clicked', {
        work_id: work.id,
      })
      void trackPromotionEventServerFn({
        data: {
          funnelSessionId: funnelSessionIdRef.current,
          eventType: 'boost_clicked',
          workId: work.id,
        },
      }).catch(() => {})
    }

    setIsSubmitting(true)
    setErrorMessage(null)

    try {
      const [orderRes] = await Promise.all([
        createPromotionOrderServerFn({
          data: {
            workId: work.id,
            placement,
          },
        }),
        loadRazorpayCheckoutScript(),
      ])

      if (!orderRes?.success || !orderRes.orderId || !orderRes.keyId) {
        setErrorMessage(orderRes?.message || 'Could not initiate Razorpay checkout.')
        setIsSubmitting(false)
        return
      }

      const RazorpayCtor = window.Razorpay
      if (!RazorpayCtor) {
        setErrorMessage('Razorpay Checkout could not initialize in this browser.')
        setIsSubmitting(false)
        return
      }

      setIsCheckoutActive(true)

      const isLiveCheckoutKey = orderRes.keyId.startsWith('rzp_live_')
      const checkoutConfigId = orderRes.checkoutConfigId

      const rzp = new RazorpayCtor({
        key: orderRes.keyId,
        amount: orderRes.amountPaise,
        currency: orderRes.currency || 'INR',
        name: 'HatchPen',
        description: `${PROMOTION_PLACEMENTS[placement].title} • 1 Month`,
        order_id: orderRes.orderId,
        ...(checkoutConfigId
          ? { checkout_config_id: checkoutConfigId }
          : {
              config: {
                display: {
                  blocks: {
                    card_and_qr: {
                      name: 'Pay via UPI / QR or Card',
                      instruments: [
                        isLiveCheckoutKey
                          ? { method: 'upi', flows: ['qr', 'intent'] }
                          : { method: 'upi' },
                        { method: 'card' },
                      ],
                    },
                  },
                  hide: [
                    { method: 'netbanking' },
                    { method: 'wallet' },
                    { method: 'emi' },
                    { method: 'paylater' },
                  ],
                  sequence: ['block.card_and_qr'],
                  preferences: {
                    show_default_blocks: false,
                  },
                },
              },
            }),
        prefill: orderRes.prefillName ? { name: orderRes.prefillName } : undefined,
        notes: {
          workId: work.id,
          placement,
        },
        theme: { color: '#111111' },
        modal: {
          ondismiss: () => {
            setIsCheckoutActive(false)
            setIsSubmitting(false)
          },
        },
        handler: async (response: {
          razorpay_order_id: string
          razorpay_payment_id: string
          razorpay_signature: string
        }) => {
          setIsCheckoutActive(false)
          try {
            const verifyRes = await verifyPromotionPaymentServerFn({
              data: {
                workId: work.id,
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
              },
            })

            if (verifyRes?.success && verifyRes.promotion) {
              setActivePromo(verifyRes.promotion)
              setErrorMessage(null)
              clearClientStoryCache(work.id)
              if (work.slug) clearClientStoryCache(work.slug)
              if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('hatchpen:story-updated', { detail: { workId: work.id } }))
              }
            } else {
              setErrorMessage(
                verifyRes?.message ||
                  'Payment received, awaiting confirmation. Please refresh in a moment.'
              )
            }
          } catch (err: any) {
            setErrorMessage(
              err?.message ||
                'Payment completed, verification timed out. Webhook will auto-activate within a minute.'
            )
          } finally {
            setIsSubmitting(false)
          }
        },
      })

      rzp.on('payment.failed', (failureRes: any) => {
        setIsCheckoutActive(false)
        setIsSubmitting(false)
        setErrorMessage(
          failureRes?.error?.description ||
            failureRes?.error?.reason ||
            'Payment failed or declined. You can retry anytime.'
        )
      })

      rzp.open()
    } catch (err: any) {
      setIsCheckoutActive(false)
      setIsSubmitting(false)
      setErrorMessage(err?.message || 'Unable to start Razorpay Checkout.')
    }
  }

  return createPortal(
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 ${
        isCheckoutActive ? 'pointer-events-none opacity-0' : ''
      }`}
    >
      <div
        onClick={() => {
          if (!isSubmitting && !isCheckoutActive) onClose()
        }}
        className="fixed inset-0 bg-black/60 backdrop-blur-xs touch-none"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="promote-story-modal-title"
        className="relative w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-4 sm:p-5 shadow-2xl text-[var(--ink-primary)] z-10"
      >
        {/* Compact Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
          <div className="min-w-0">
            <h2
              id="promote-story-modal-title"
              className="font-serif text-base sm:text-lg font-bold text-[var(--ink-primary)] truncate"
            >
              {!effectiveIsPublished ? 'Publish Before Promoting' : 'Promote Story on Home'}
            </h2>
            <p className="text-[11px] font-mono text-[var(--ink-muted)] truncate mt-0.5">
              {!effectiveIsPublished
                ? `${work.title} • ${totalChaptersCount} ${totalChaptersCount === 1 ? 'ch' : 'chs'} • Draft`
                : `${work.title} • ${publishedChaptersCount} ${publishedChaptersCount === 1 ? 'ch' : 'chs'} • 1 Month Plan`}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting || isPublishingStory}
            aria-label="Close promote dialog"
            className="p-1 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!effectiveIsPublished ? (
          <div className="mt-4 space-y-3.5">
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 space-y-1.5">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <p className="font-serif text-sm font-bold text-[var(--ink-primary)]">
                  Story must be published first
                </p>
              </div>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                {totalChaptersCount > 0
                  ? `You can only promote a published story. Clicking Publish Story will publish this story and all ${totalChaptersCount} ${totalChaptersCount === 1 ? 'chapter' : 'chapters'}.`
                  : 'You can only promote a published story. Please add at least 1 chapter first.'}
              </p>
            </div>

            {errorMessage && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
                {errorMessage}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={onClose}
                disabled={isPublishingStory}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isPublishingStory || totalChaptersCount === 0}
                onClick={() => void handlePublishStoryToPromote()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-black hover:bg-stone-800 text-white dark:bg-stone-900 dark:hover:bg-stone-800 border border-black dark:border-stone-700 text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-xs"
              >
                {isPublishingStory ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Publishing...</span>
                  </>
                ) : (
                  <span>Publish Story</span>
                )}
              </button>
            </div>
          </div>
        ) : isLoadingStatus ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs font-mono text-[var(--ink-muted)]">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Checking promotion status...</span>
          </div>
        ) : activePromo ? (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="font-serif text-sm font-bold text-[var(--ink-primary)]">
                    Live on Home
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-mono text-[10px] font-semibold text-[var(--ink-primary)]">
                  {activePromo.placement === 'bingeable' ? 'Home • Bingeable' : 'Home • Trending'}
                </span>
              </div>
              <p className="text-xs text-[var(--ink-muted)] leading-snug">
                Active for 1 month (until {new Date(activePromo.endsAt).toLocaleDateString()}).
                {activePromo.isTestMode ? ' (Test mode)' : ''}
              </p>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 rounded-lg bg-black hover:bg-stone-800 text-white dark:bg-stone-900 dark:hover:bg-stone-800 text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : pendingFreePromo ? (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span className="font-serif text-sm font-bold text-[var(--ink-primary)]">
                    Free Boost Pending Approval
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-[var(--bg-surface)] border border-amber-500/30 font-mono text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                  {pendingFreePromo.placement === 'bingeable' ? 'Home • Bingeable' : 'Home • Trending'}
                </span>
              </div>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                Your first-time free boost request is currently <strong>pending review</strong> and will be approved within <strong>24 hours</strong>. We&apos;ve sent a confirmation email, and you&apos;ll get another email as soon as it goes live.
              </p>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 rounded-lg bg-black hover:bg-stone-800 text-white dark:bg-stone-900 dark:hover:bg-stone-800 text-xs font-semibold cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-3.5 space-y-3">
            {isFreeFirstEligible && (
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  Your First Story Boost Is Free
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white font-mono text-[9px] font-bold uppercase shrink-0">
                  ₹0 • 30 Days
                </span>
              </div>
            )}

            {/* Home Section Selection */}
            <div className="space-y-1.5">
              {(Object.values(PROMOTION_PLACEMENTS) as Array<(typeof PROMOTION_PLACEMENTS)['trending']>).map(
                (opt) => {
                  const check = checkPromotionPlacementEligibility(opt.id, publishedChaptersCount)
                  const isSelected = placement === opt.id && check.eligible

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!check.eligible || isSubmitting}
                      onClick={() => {
                        if (!check.eligible) return
                        setPlacement(opt.id)
                      }}
                      className={`w-full px-3 py-2.5 rounded-xl border text-left transition-all flex items-center justify-between gap-3 ${
                        !check.eligible
                          ? 'opacity-60 border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 cursor-not-allowed'
                          : isSelected
                            ? 'border-black dark:border-white bg-[var(--ink-primary)]/5 shadow-2xs cursor-pointer'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)] cursor-pointer'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-serif text-xs sm:text-sm font-bold text-[var(--ink-primary)]">
                            {opt.title}
                          </span>
                          {opt.recommended && (
                            <span className="px-1.5 py-0.5 rounded bg-black text-white dark:bg-white dark:text-black font-mono text-[9px] font-bold uppercase">
                              Recommended
                            </span>
                          )}
                          {opt.comingSoon && (
                            <span className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--ink-muted)] font-mono text-[9px] font-bold uppercase">
                              Coming Soon
                            </span>
                          )}
                          {opt.id === 'bingeable' && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/25 text-amber-800 dark:text-amber-300 font-mono text-[9px] font-semibold">
                              ≤ 2 Chapters
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[var(--ink-muted)] leading-snug mt-0.5">
                          {!check.eligible && check.reason ? check.reason : opt.description}
                        </p>
                      </div>

                      <div className="shrink-0 text-right">
                        {isFreeFirstEligible && !opt.comingSoon ? (
                          <div className="flex flex-col items-end leading-tight">
                            <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                              Free
                            </span>
                            <span className="font-mono text-[10px] text-[var(--ink-muted)] line-through">
                              ₹{opt.monthlyRateInr}
                            </span>
                          </div>
                        ) : (
                          <span className="font-mono text-xs font-bold text-[var(--ink-primary)] whitespace-nowrap">
                            ₹{opt.monthlyRateInr}/mo
                          </span>
                        )}
                      </div>
                    </button>
                  )
                }
              )}
            </div>

            {placement === 'bingeable' && selectedEligibility.eligible && (
              <p className="text-[10px] font-mono text-amber-800 dark:text-amber-300 leading-snug">
                Note: Keep published chapters ≤ 2 during your 1-month boost to stay in Bingeable Reads.
              </p>
            )}

            {(isUnlistedWork || isReligiousBlocked) && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200">
                {isUnlistedWork
                  ? 'Set story visibility to Public before promoting (Unlisted stories do not appear on Home).'
                  : 'Religion & Spirituality works are excluded from Trending and Bingeable Home carousels.'}
              </div>
            )}

            {errorMessage && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
                {errorMessage}
              </div>
            )}

            {/* Compact Footer */}
            <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-[var(--border-subtle)]">
              <div>
                {isFreeFirstEligible ? (
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono text-sm font-extrabold text-emerald-700 dark:text-emerald-400">
                      ₹0
                    </span>
                    <span className="font-mono text-[11px] text-[var(--ink-muted)] line-through">
                      ₹{estimate.totalBudgetInr.toLocaleString()}
                    </span>
                    <span className="text-[10px] font-mono text-[var(--ink-muted)]">
                      / 1 Month (Free)
                    </span>
                  </div>
                ) : (
                  <>
                    <span className="font-mono text-sm font-extrabold text-[var(--ink-primary)]">
                      ₹{estimate.totalBudgetInr.toLocaleString()}
                    </span>
                    <span className="text-[11px] font-mono text-[var(--ink-muted)] ml-1.5">
                      / 1 Month
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSubmitting || isCheckoutActive || !canPurchase}
                  onClick={() => void (isFreeFirstEligible ? handleRequestFreeBoost() : handleRequestPayment())}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-black hover:bg-stone-800 text-white dark:bg-stone-900 dark:hover:bg-stone-800 border border-black dark:border-stone-700 text-xs font-semibold disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{isFreeFirstEligible ? 'Submitting...' : 'Processing...'}</span>
                    </>
                  ) : isFreeFirstEligible ? (
                    <span>Request Free Boost</span>
                  ) : (
                    <span>Boost • ₹{estimate.totalBudgetInr.toLocaleString()}</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}
