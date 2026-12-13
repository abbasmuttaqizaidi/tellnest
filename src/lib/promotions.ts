export type PromotionPlacement = 'trending' | 'bingeable' | 'featured'

export const MAX_BINGEABLE_CHAPTERS = 2
export const DAYS_PER_MONTH = 30
export const MAX_PROMOTION_MONTHS = 1

export interface PromotionPlacementOption {
  id: PromotionPlacement
  title: string
  description: string
  monthlyRateInr: number
  available: boolean
  recommended?: boolean
  comingSoon?: boolean
  maxChapters?: number
}

export const PROMOTION_PLACEMENTS: Record<PromotionPlacement, PromotionPlacementOption> = {
  trending: {
    id: 'trending',
    title: 'Home • Trending',
    description: 'Feature your story in Trending Serials Today.',
    monthlyRateInr: 499,
    available: true,
    recommended: true,
  },
  bingeable: {
    id: 'bingeable',
    title: 'Home • Bingeable',
    description: 'Feature in Bingeable Reads (max 2 chapters).',
    monthlyRateInr: 299,
    available: true,
    maxChapters: MAX_BINGEABLE_CHAPTERS,
  },
  featured: {
    id: 'featured',
    title: 'Home • Featured',
    description: 'Hero spotlight placement on the Home page.',
    monthlyRateInr: 899,
    available: false,
    comingSoon: true,
  },
}

export interface PlacementEligibility {
  eligible: boolean
  reason?: string
}

/**
 * Checks whether a story satisfies placement rules (e.g., Bingeable requires 1-2 published chapters).
 */
export function checkPromotionPlacementEligibility(
  placement: PromotionPlacement,
  publishedChaptersCount: number
): PlacementEligibility {
  const cfg = PROMOTION_PLACEMENTS[placement]
  if (!cfg || !cfg.available || cfg.comingSoon) {
    return {
      eligible: false,
      reason: 'Featured section is coming soon and not ready for promotions yet.',
    }
  }

  if (placement === 'bingeable') {
    if (publishedChaptersCount < 1) {
      return {
        eligible: false,
        reason: 'Bingeable requires at least 1 published chapter.',
      }
    }
    if (publishedChaptersCount > MAX_BINGEABLE_CHAPTERS) {
      return {
        eligible: false,
        reason: `Bingeable is limited to stories with at most ${MAX_BINGEABLE_CHAPTERS} chapters (yours has ${publishedChaptersCount}).`,
      }
    }
  }

  return { eligible: true }
}

export interface PromotionEstimate {
  placement: PromotionPlacementOption
  durationMonths: number
  durationDays: number
  totalBudgetInr: number
}

/**
 * Computes canonical monthly budget capped at MAX_PROMOTION_MONTHS (1 month = 30 days).
 */
export function calculatePlacementEstimate(rawPlacement: string): PromotionEstimate {
  const placementKey: PromotionPlacement =
    rawPlacement === 'bingeable'
      ? 'bingeable'
      : rawPlacement === 'featured'
        ? 'featured'
        : 'trending'
  const placement = PROMOTION_PLACEMENTS[placementKey]
  const durationMonths = MAX_PROMOTION_MONTHS
  const durationDays = durationMonths * DAYS_PER_MONTH

  return {
    placement,
    durationMonths,
    durationDays,
    totalBudgetInr: placement.monthlyRateInr * durationMonths,
  }
}
