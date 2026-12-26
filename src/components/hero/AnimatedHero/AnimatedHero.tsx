import { useMemo, useRef } from 'react'
import { RotateCcw, SkipForward } from 'lucide-react'
import defaultCoverImg from '../../../assets/default-book-cover.webp'
import genericCoverImg from '../../../assets/home-screen/generic-image.webp'
import sanctuaryCoverImg from '../../../assets/home-screen/sanctuary-woman.jpg'
import { SearchObject } from './SearchObject'
import {
  CentralCoverLayer,
  FlankingCovers,
  ReadersCopy,
  type HeroCoverItem,
} from './NovelComposition'
import { ManuscriptObject, WritersCopy } from './ManuscriptObject'
import { AudienceComposition } from './AudienceComposition'
import { BrandReveal, ConnectionBridge } from './BrandReveal'
import { useHeroTimeline } from './useHeroTimeline'
import './AnimatedHero.styles.css'

export interface AnimatedHeroProps {
  works?: Array<{
    id: string
    title: string
    cover?: string | null
    category?: string | null
    author?: { name?: string | null } | null
  }>
  isSignedIn?: boolean
  onOpenWriteModal?: () => void
}

const FALLBACK_COVERS: HeroCoverItem[] = [
  {
    id: 'fallback-1',
    title: 'The Quiet Cartographer',
    category: 'Literary Fiction',
    coverUrl: sanctuaryCoverImg,
  },
  {
    id: 'fallback-2',
    title: 'Letters Before Dawn',
    category: 'Drama',
    coverUrl: defaultCoverImg,
  },
  {
    id: 'fallback-3',
    title: 'After the Monsoon',
    category: 'Original Serial',
    coverUrl: genericCoverImg,
  },
]

export function AnimatedHero({
  works = [],
  isSignedIn = false,
  onOpenWriteModal,
}: AnimatedHeroProps) {
  const stageRef = useRef<HTMLDivElement | null>(null)
  const queryTextRef = useRef<HTMLSpanElement | null>(null)

  const featuredCovers = useMemo<HeroCoverItem[]>(() => {
    const withCovers: HeroCoverItem[] = works
      .filter((w) => w && w.title && typeof w.cover === 'string' && w.cover.trim().length > 0)
      .slice(0, 3)
      .map((w) => ({
        id: w.id,
        title: w.title,
        authorName: w.author?.name || undefined,
        coverUrl: w.cover,
        category: w.category || undefined,
      }))

    const merged = [...withCovers]
    for (const fb of FALLBACK_COVERS) {
      if (merged.length >= 3) break
      if (!merged.some((item) => item.id === fb.id)) merged.push(fb)
    }
    return merged
  }, [works])

  const { isSettled, skipToEnd, replay } = useHeroTimeline({
    stageRef,
    queryTextRef,
  })

  return (
    <section
      id="home"
      className="ah-hero"
      aria-label="HatchPen Hero"
    >
      <div ref={stageRef} className="ah-stage">
        {/* Discreet Playback Control (never blocks nav or scrolling) */}
        <div className="ah-controls">
          {!isSettled ? (
            <button
              type="button"
              onClick={skipToEnd}
              className="ah-ctrl-btn"
              aria-label="Skip intro animation"
            >
              <span>Skip</span>
              <SkipForward className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={replay}
              className="ah-ctrl-btn"
              aria-label="Replay intro animation"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Replay</span>
            </button>
          )}
        </div>

        {/* Shared Coordinate Visual Cluster (0.0s – 5.8s) */}
        <div className="ah-visual-cluster" data-ah-cluster aria-hidden="true">
          <FlankingCovers
            leftCover={featuredCovers[1]}
            rightCover={featuredCovers[2]}
          />

          <AudienceComposition />

          {/* Single Persistent Morphing Vessel: Search -> Cover -> Manuscript */}
          <div className="ah-vessel" data-ah-vessel>
            <SearchObject queryTextRef={queryTextRef} />
            <CentralCoverLayer item={featuredCovers[0]} />
            <ManuscriptObject />
          </div>
        </div>

        {/* Narrative Masked Copy for Scene 02 (Readers) & Scene 03 (Writers) */}
        <div className="ah-copy-panel" aria-live="off">
          <ReadersCopy />
          <WritersCopy />
        </div>

        {/* Scene 04 Visual Bridge (Writer + Reader convergence -> HatchPen symbol) */}
        <ConnectionBridge />

        {/* Scene 05 Final Hero Composition (Logo, H1 Tagline, CTAs) */}
        <BrandReveal
          isSignedIn={isSignedIn}
          onOpenWriteModal={onOpenWriteModal}
          isSettled={isSettled}
        />

        {/* Hairline 8s Progress Indicator */}
        {!isSettled && (
          <div className="ah-progress-track" aria-hidden="true">
            <div className="ah-progress-fill" data-ah-progress-fill />
          </div>
        )}
      </div>

      {/* Instant pre-hydration typewriter so Scene 01 begins immediately on first paint */}
      <script
        suppressHydrationWarning
        dangerouslySetInnerHTML={{
          __html: `(function(){try{var r=document.documentElement;if(r.classList.contains('ah-seen')||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;var el=document.querySelector('[data-ah-query-text]');if(!el||window.__ahBootStarted)return;window.__ahBootStarted=true;window.__ahStartTs=performance.now();var q='Underrated novels',i=0;var t=window.setInterval(function(){if(!document.contains(el)){window.clearInterval(t);return;}i++;el.textContent=q.slice(0,i);if(i>=q.length)window.clearInterval(t);},38);window.__ahStopPreType=function(){window.clearInterval(t);};}catch(e){}})();`,
        }}
      />
    </section>
  )
}
