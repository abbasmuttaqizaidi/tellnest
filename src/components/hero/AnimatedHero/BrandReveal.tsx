import React from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowRight, PenLine } from 'lucide-react'
import { HatchpenLogo } from '../../HatchpenLogo'

interface BrandRevealProps {
  isSignedIn?: boolean
  onOpenWriteModal?: () => void
  isSettled: boolean
}

/**
 * Scene 04: Geometric Writer + Reader shapes converge & morph into HatchPen's
 * exact open-book emblem geometry (from public/hatchpen-logo-kit/svg/hatchpen-icon.svg).
 */
export function ConnectionBridge() {
  return (
    <div className="ah-connection-bridge" data-ah-bridge aria-hidden="true">
      <svg
        className="ah-connection-svg"
        viewBox="0 0 140 140"
        fill="none"
      >
        <defs>
          <clipPath id="ahBookCenterClip">
            <polygon points="58,38 88,50 88,102 58,90" />
          </clipPath>
        </defs>

        {/* Official HatchPen emblem circle backing */}
        <circle
          cx="70"
          cy="70"
          r="66"
          fill="var(--ah-ink)"
          data-ah-bridge-circle
        />

        <g transform="translate(70 70) scale(1.08) translate(-72.9 -69.9)">
          {/* Left shape: begins folded inside central manuscript spine -> opens to HatchPen left book page */}
          <path
            d="M 50 40 L 68 40 L 68 100 L 50 100 Z"
            fill="#FFFFFF"
            data-ah-shape-left
          />

          {/* Right shape: begins folded inside central manuscript spine -> opens to HatchPen right book page */}
          <path
            d="M 74 40 L 92 40 L 92 100 L 74 100 Z"
            fill="#FFFFFF"
            data-ah-shape-right
          />

          {/* Diagonal HatchPen quill/nib strokes clipped to the book center bridge */}
          <g
            stroke="var(--ah-bg)"
            strokeWidth="2.4"
            fill="none"
            clipPath="url(#ahBookCenterClip)"
            data-ah-bridge-nibs
          >
            <path d="M20 104L86 38" data-ah-nib-stroke />
            <path d="M28 104L94 38" data-ah-nib-stroke />
            <path d="M36 104L102 38" data-ah-nib-stroke />
            <path d="M44 104L110 38" data-ah-nib-stroke />
            <path d="M52 104L118 38" data-ah-nib-stroke />
            <path d="M60 104L126 38" data-ah-nib-stroke />
            <path d="M68 104L134 38" data-ah-nib-stroke />
          </g>

          {/* Spine edge strokes */}
          <g stroke="var(--ah-bg)" strokeWidth="2.6" fill="none" data-ah-bridge-spine>
            <path d="M58 38L88 50" />
            <path d="M58 90L88 102" />
          </g>
        </g>
      </svg>
    </div>
  )
}

/**
 * Scene 05: Official HatchPen Emblem + Horizontal Masked Wordmark +
 * Tagline ("Where stories find their people.") + Functional CTAs.
 */
export function BrandReveal({
  isSignedIn = false,
  onOpenWriteModal,
  isSettled,
}: BrandRevealProps) {
  const navigate = useNavigate()

  const handleStartWriting = () => {
    if (isSignedIn) {
      navigate({ to: '/write' })
    } else if (onOpenWriteModal) {
      onOpenWriteModal()
    } else {
      navigate({ to: '/login' })
    }
  }

  return (
    <div
      className="ah-brand-stage"
      data-ah-brand-stage
      style={{ pointerEvents: isSettled ? 'auto' : 'none' }}
    >
      {/* Horizontal Mask Reveal of Official Brand Lockup (Emblem + Wordmark) */}
      <div className="ah-brand-wordmark-mask" data-ah-brand-emblem>
        <div className="ah-brand-wordmark" data-ah-brand-wordmark>
          <HatchpenLogo size="lg" variant="compact" showTagline={false} />
        </div>
      </div>

      {/* Canonical Homepage H1 */}
      <h1 className="ah-brand-h1" data-ah-brand-h1>
        Where stories find <br className="hidden sm:inline" />
        <span className="ah-accent-text">their people.</span>
      </h1>

      <p className="ah-brand-sub" data-ah-brand-sub>
        Discover underrated novels and share original serialized fiction with a genuine audience of interested readers.
      </p>

      <div className="ah-brand-ctas" data-ah-brand-ctas>
        <Link to="/discover" className="ah-btn-primary">
          <span>Explore Stories</span>
          <ArrowRight className="w-4 h-4" />
        </Link>

        <button
          type="button"
          onClick={handleStartWriting}
          className="ah-btn-secondary"
        >
          <PenLine className="w-4 h-4" />
          <span>Start Writing</span>
        </button>
      </div>
    </div>
  )
}
