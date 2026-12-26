import React from 'react'

export interface HeroCoverItem {
  id: string
  title: string
  authorName?: string
  coverUrl?: string | null
  category?: string
}

interface CoverPlateProps {
  item: HeroCoverItem
  accentFallback?: boolean
}

function CoverPlate({ item, accentFallback = false }: CoverPlateProps) {
  if (item.coverUrl) {
    return (
      <>
        <img
          src={item.coverUrl}
          alt=""
          className="ah-cover-img"
          loading="eager"
          decoding="async"
        />
        <span className="ah-cover-spine" />
        <div className="ah-cover-scrim">
          {item.category && <span className="ah-cover-kicker">{item.category}</span>}
          <span className="ah-cover-title">{item.title}</span>
        </div>
      </>
    )
  }

  return (
    <div className={`ah-cover-editorial-plate ${accentFallback ? 'is-accent' : ''}`}>
      <span className="ah-cover-kicker">{item.category || 'Original Serial'}</span>
      <div>
        <span className="ah-cover-title">{item.title}</span>
        {item.authorName && (
          <span className="block text-[10px] opacity-65 mt-1">{item.authorName}</span>
        )}
      </div>
    </div>
  )
}

/**
 * Central cover lives inside the shared morphing vessel;
 * two flanking covers emerge smoothly from behind it in Scene 02.
 */
export function CentralCoverLayer({ item }: { item: HeroCoverItem }) {
  return (
    <div className="ah-cover-main-layer" data-ah-cover-main aria-hidden="true">
      <CoverPlate item={item} />
    </div>
  )
}

export function FlankingCovers({
  leftCover,
  rightCover,
}: {
  leftCover: HeroCoverItem
  rightCover: HeroCoverItem
}) {
  return (
    <>
      <div className="ah-cover-side" data-ah-cover-left aria-hidden="true">
        <CoverPlate item={leftCover} accentFallback />
      </div>
      <div className="ah-cover-side" data-ah-cover-right aria-hidden="true">
        <CoverPlate item={rightCover} />
      </div>
    </>
  )
}

export function ReadersCopy() {
  return (
    <div className="ah-copy-block" data-ah-copy-readers>
      <div className="ah-mask-wrap">
        <p className="ah-eyebrow" data-ah-readers-reveal>
          FOR READERS
        </p>
      </div>
      <div className="ah-mask-wrap">
        <h2 className="ah-scene-headline" data-ah-readers-reveal>
          Discover <span className="ah-accent-text">underrated novels.</span>
        </h2>
      </div>
    </div>
  )
}
