import { Link } from '@tanstack/react-router'
import { lazy, Suspense, useState, useMemo, useRef, useCallback } from 'react'
import { useApp } from '../../context/AppContext'
import { useUser } from '@clerk/react'
import {
  ArrowRight,
  ChevronRight,
  ChevronLeft,
  Sparkles,
  Shield,
  Sprout,
  Users,
} from 'lucide-react'
const ContestDetailsModal = lazy(() =>
  import('../ContestDetailsModal').then((m) => ({ default: m.ContestDetailsModal }))
)
import { PublicMobileStories } from '../PublicMobileStories'
import { TrendingSection } from './TrendingSection'
import { BingeableSection } from './BingeableSection'
import { TopShelfSection } from './TopShelfSection'
import { AnimatedHero } from '../hero/AnimatedHero'
import type { HomeLoaderData } from './LoggedInHome'
import { isReligiousWork } from '../../lib/discover/filters'

import principle1Img from '../../assets/principles/card1_photo.png'
import principle2Img from '../../assets/principles/card2_photo.png'
import principle3Img from '../../assets/principles/card3_photo.png'

import calmMoodImg from '../../assets/moods/Calm.webp'
import thoughtfulMoodImg from '../../assets/moods/thoughtful.webp'
import intenseMoodImg from '../../assets/moods/intense.webp'
import romanticMoodImg from '../../assets/moods/romantic.webp'
import adventurousMoodImg from '../../assets/moods/adventurous.webp'
import mysteriousMoodImg from '../../assets/moods/Mysterious.webp'
import melancholicMoodImg from '../../assets/moods/melancholic.webp'
import upliftingMoodImg from '../../assets/moods/Uplifting.webp'
import whimsicalMoodImg from '../../assets/moods/whimsical.webp'
import eerieMoodImg from '../../assets/moods/Eerie.webp'
import wittyMoodImg from '../../assets/moods/witty.webp'

const MOOD_DATA = [
  {
    id: 'calm',
    title: 'Calm',
    description: 'Quiet prose for unhurried minds.',
    tags: ['Comforting', 'Slice of life', 'Healing'],
    image: calmMoodImg,
    link: '/genre/slice-of-life',
  },
  {
    id: 'thoughtful',
    title: 'Thoughtful',
    description: 'Deep, philosophical reflections.',
    tags: ['Literary', 'Philosophical', 'Character-driven'],
    image: thoughtfulMoodImg,
    link: '/category/essays',
  },
  {
    id: 'intense',
    title: 'Intense',
    description: 'High stakes and psychological grit.',
    tags: ['Psychological', 'Dark fiction', 'High tension'],
    image: intenseMoodImg,
    link: '/genre/thriller',
  },
  {
    id: 'romantic',
    title: 'Romantic',
    description: 'Tender, bittersweet connections.',
    tags: ['Emotional', 'Slow burn', 'Heartfelt'],
    image: romanticMoodImg,
    link: '/genre/romance',
  },
  {
    id: 'adventurous',
    title: 'Adventurous',
    description: 'Expansive journeys and uncharted worlds.',
    tags: ['Discovery', 'Wild frontiers', 'New worlds'],
    image: adventurousMoodImg,
    link: '/genre/fantasy',
  },
  {
    id: 'mysterious',
    title: 'Mysterious',
    description: 'Nocturnal tension, secrets, and urban shadows.',
    tags: ['Noir', 'Suspense', 'Secrets'],
    image: mysteriousMoodImg,
    link: '/genre/crime',
  },
  {
    id: 'nostalgic',
    title: 'Nostalgic',
    description: 'Poetic longing, quiet rain, and bittersweet memories.',
    tags: ['Bittersweet', 'Nostalgia', 'Quiet grief'],
    image: melancholicMoodImg,
    link: '/genre/literary-fiction',
  },
  {
    id: 'uplifting',
    title: 'Uplifting',
    description: 'Luminous tales of quiet resilience and hope.',
    tags: ['Uplifting', 'New beginnings', 'Comfort'],
    image: upliftingMoodImg,
    link: '/genre/contemporary-fiction',
  },
  {
    id: 'whimsical',
    title: 'Whimsical',
    description: 'Surreal edges, playful wonder, and magical realism.',
    tags: ['Surreal', 'Magical realism', 'Wonder'],
    image: whimsicalMoodImg,
    link: '/genre/magical-realism',
  },
  {
    id: 'eerie',
    title: 'Eerie',
    description: 'Chilling atmosphere and creeping secrets.',
    tags: ['Suspense', 'Paranoid', 'Unsettling'],
    image: eerieMoodImg,
    link: '/genre/mystery',
  },
  {
    id: 'witty',
    title: 'Witty',
    description: 'Sharp humor and acute human observation.',
    tags: ['Humor', 'Sharp dialogue', 'Social satire'],
    image: wittyMoodImg,
    link: '/discover?genre=satire',
  },
]

const CARD_ROTATIONS = [
  'rotate-[0deg]',
  'rotate-[1.2deg] translate-y-1',
  '-rotate-[1deg] -translate-y-1',
  'rotate-[1.4deg] translate-y-0.5',
  '-rotate-[1.2deg] -translate-y-0.5',
  'rotate-[0.8deg] translate-y-1',
  '-rotate-[1.5deg] -translate-y-1',
  'rotate-[1.1deg] translate-y-0.5',
  '-rotate-[0.9deg] -translate-y-0.5',
  'rotate-[1.3deg] translate-y-1',
]

import { PublicHomeSkeleton } from './HomeSkeletons'
export { PublicHomeSkeleton }

interface PublicHomeProps {
  loaderData?: HomeLoaderData
}

export default function PublicHome({ loaderData }: PublicHomeProps = {}) {
  const { openAuthModal, openPublicWriteModal, allWorks } = useApp()
  const { isSignedIn } = useUser()

  // Merge initialWorks from loaderData if available to ensure instant DB stories hydration
  // Strictly filter out any religious works from home page display
  const works = useMemo(() => {
    let pool: any[] = allWorks
    const initialList =
      loaderData?.initialWorks && Array.isArray(loaderData.initialWorks) && loaderData.initialWorks.length > 0
        ? loaderData.initialWorks
        : [
            ...(loaderData?.initialTopShelf || []),
            ...(loaderData?.initialTrending || []),
            ...(loaderData?.initialBingeable || []),
          ]

    if (Array.isArray(initialList) && initialList.length > 0) {
      const mergedMap = new Map<string, any>()
      for (const w of initialList) mergedMap.set(w.id, w)
      for (const w of allWorks) {
        if (!mergedMap.has(w.id)) mergedMap.set(w.id, w)
      }
      pool = Array.from(mergedMap.values())
    }
    return pool.filter((w) => !isReligiousWork(w))
  }, [
    allWorks,
    loaderData?.initialWorks,
    loaderData?.initialTopShelf,
    loaderData?.initialTrending,
    loaderData?.initialBingeable,
  ])

  const [isContestModalOpen, setIsContestModalOpen] = useState(false)

  // Carousel refs & state for Mood discovery
  const [activeMoodIndex, setActiveMoodIndex] = useState(0)
  const moodScrollRef = useRef<HTMLDivElement>(null)

  const scrollToMoodIndex = useCallback((index: number) => {
    if (!moodScrollRef.current) return
    const container = moodScrollRef.current
    const cardElement = container.children[index] as HTMLElement
    if (cardElement) {
      const cardLeft = cardElement.offsetLeft
      container.scrollTo({
        left: Math.max(0, cardLeft - 12),
        behavior: 'smooth',
      })
    }
  }, [])

  const handleMoodStep = useCallback((step: number) => {
    setActiveMoodIndex((prev) => {
      const total = MOOD_DATA.length
      const nextIndex = (prev + step + total) % total
      scrollToMoodIndex(nextIndex)
      return nextIndex
    })
  }, [scrollToMoodIndex])

  return (
    <>
      {/* =========================================================================
          1. HERO REGION — 8.0s Single-Stage Motion Graphics Experience (All Viewports)
          ========================================================================= */}
      <AnimatedHero
        works={works}
        isSignedIn={Boolean(isSignedIn)}
        onOpenWriteModal={openPublicWriteModal}
      />

      {/* Mobile-First Dedicated Public Experience (Header, Mood Explorer, Surprise Book, Feeds) */}
      <PublicMobileStories
        onOpenAuth={openAuthModal}
        onOpenWriteModal={openPublicWriteModal}
        works={works}
        initialTopShelfWorks={loaderData?.initialTopShelf || undefined}
        initialTrendingWorks={loaderData?.initialTrending || undefined}
        initialBingeableWorks={loaderData?.initialBingeable || undefined}
      />

      {/* Desktop Editorial Homepage (md and above) */}
      <div className="hidden md:block bg-[#FDFBF7] dark:bg-[#121316] text-[#201F1D] dark:text-[#F4F4F5] selection:bg-[#B94F37] selection:text-white transition-colors duration-200">
      
      {/* =========================================================================
          2. MOOD DISCOVERY CAROUSEL
          ========================================================================= */}
      <section className="relative w-full bg-[#0B0C0E] text-white py-10 sm:py-12 lg:py-14 overflow-hidden border-t border-neutral-900 select-none">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_50%_-10%,rgba(200,90,50,0.06),rgba(0,0,0,0))] pointer-events-none" />
        <div className="absolute inset-x-0 bottom-0 h-48 bg-[radial-gradient(ellipse_80%_60%_at_50%_100%,rgba(200,90,50,0.08),rgba(0,0,0,0))] pointer-events-none" />

        <div className="w-full pl-5 sm:pl-8 lg:pl-10 xl:pl-14 pr-0">
          <div className="flex flex-col lg:flex-row lg:items-center gap-6 lg:gap-6 xl:gap-8">
            
            {/* Left Editorial Text Column */}
            <div className="w-full lg:w-[275px] xl:w-[305px] shrink-0 flex flex-col justify-between z-10 pr-4 lg:pr-0">
              <div>
                <span className="text-[11px] sm:text-[12px] font-bold tracking-[0.22em] uppercase text-[#C85A32] mb-2 sm:mb-3 block">
                  DISCOVER BY FEELING
                </span>

                <h2 className="text-[32px] sm:text-[36px] lg:text-[40px] xl:text-[44px] font-extrabold tracking-[-0.035em] leading-[1.04] text-white mb-3 sm:mb-4">
                  Stories for<br className="hidden sm:inline" />
                  {' '}every <span className="text-[#C85A32]">mood.</span>
                </h2>

                <p className="text-[13.5px] sm:text-[14px] leading-relaxed text-[#A1A1AA] max-w-xs font-normal mb-6 sm:mb-7">
                  Not just genres. Explore stories that match how you feel right now.
                </p>

                <Link
                  to="/discover"
                  className="inline-flex items-center justify-between w-full max-w-[220px] sm:max-w-[240px] px-6 py-2.5 sm:py-3 rounded-full bg-[#F5F2EB] hover:bg-white text-[#0B0C0E] text-[13px] sm:text-[14px] font-semibold transition-all duration-200 shadow-md group no-underline focus:outline-none focus:ring-2 focus:ring-[#C85A32]"
                >
                  <span>Explore by mood</span>
                  <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
                </Link>
              </div>

              {/* Counter and Progress Track below CTA */}
              <div className="flex items-center gap-3.5 mt-6 sm:mt-8 pt-0.5">
                <div className="flex items-baseline gap-1 font-mono">
                  <span className="text-white text-[14px] sm:text-[15px] font-bold tracking-tight">
                    {String(activeMoodIndex + 1).padStart(2, '0')}
                  </span>
                  <span className="text-neutral-500 text-xs font-light">/</span>
                  <span className="text-neutral-500 text-xs font-light">
                    {String(MOOD_DATA.length).padStart(2, '0')}
                  </span>
                </div>

                <div className="w-24 sm:w-32 h-[2px] bg-neutral-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#C85A32] transition-all duration-300 ease-out"
                    style={{
                      width: `${((activeMoodIndex + 1) / MOOD_DATA.length) * 100}%`,
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Right Horizontal Card Carousel */}
            <div className="w-full flex-1 min-w-0 relative">
              <div
                ref={moodScrollRef}
                className="flex gap-4 sm:gap-5 overflow-x-auto pb-4 pt-2 pr-6 scrollbar-none snap-x snap-mandatory"
                style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
              >
                {MOOD_DATA.map((mood, index) => {
                  const isActive = index === activeMoodIndex
                  return (
                    <Link
                      key={mood.id}
                      to={mood.link}
                      onClick={() => setActiveMoodIndex(index)}
                      className="group block relative shrink-0 w-[240px] sm:w-[260px] h-[340px] sm:h-[370px] rounded-2xl overflow-hidden snap-start no-underline border border-white/10 hover:border-white/25 transition-all duration-300"
                    >
                      <img
                        src={mood.image}
                        alt={mood.title}
                        width={260}
                        height={370}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
                      
                      <div className="absolute inset-0 p-5 flex flex-col justify-between">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-mono uppercase tracking-wider text-white/70">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <span className={`w-2 h-2 rounded-full transition-colors ${isActive ? 'bg-[#C85A32]' : 'bg-white/20'}`} />
                        </div>

                        <div>
                          <h3 className="text-2xl font-bold text-white mb-1.5 group-hover:text-[#F5F2EB] transition-colors">
                            {mood.title}
                          </h3>
                          <p className="text-xs text-neutral-300 leading-relaxed mb-3">
                            {mood.description}
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {mood.tags.map((tag) => (
                              <span
                                key={tag}
                                className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] text-white/90 backdrop-blur-xs font-medium"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </Link>
                  )
                })}
              </div>

              {/* Navigation Arrows */}
              <div className="flex items-center gap-2 mt-3 pl-1">
                <button
                  type="button"
                  onClick={() => handleMoodStep(-1)}
                  className="p-2 rounded-full bg-neutral-900 border border-neutral-800 text-white hover:bg-neutral-800 transition-colors cursor-pointer"
                  aria-label="Previous mood"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleMoodStep(1)}
                  className="p-2 rounded-full bg-neutral-900 border border-neutral-800 text-white hover:bg-neutral-800 transition-colors cursor-pointer"
                  aria-label="Next mood"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

          </div>
        </div>
      </section>

      {/* =========================================================================
          3. TRENDING SERIALS TODAY (LEADERBOARDS BENTO GRID)
          ========================================================================= */}
      <div className="py-12 sm:py-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 border-b border-[#D7CFC3]/50 dark:border-neutral-800">
        <TrendingSection
          works={works}
          initialTrendingWorks={loaderData?.initialTrending || undefined}
          id="trending-serials"
          showSkeleton={false}
        />
      </div>

      {/* =========================================================================
          4. BINGEABLE READS (SINGLE-SITTING COMPLETE & 2-CHAPTER ARCS)
          ========================================================================= */}
      <div className="py-12 sm:py-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 border-b border-[#D7CFC3]/50 dark:border-neutral-800">
        <BingeableSection
          works={works}
          initialBingeableWorks={loaderData?.initialBingeable || undefined}
          id="bingeable-reads"
          showSkeleton={false}
        />
      </div>

      {/* =========================================================================
          5. TOP SHELF (COMMUNITY'S TOP 10 MOST-SAVED MASTERPIECES)
          ========================================================================= */}
      <div className="py-12 sm:py-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 border-b border-[#D7CFC3]/50 dark:border-neutral-800">
        <TopShelfSection
          works={works}
          initialTopShelfWorks={loaderData?.initialTopShelf || undefined}
          id="top-shelf"
          showSkeleton={false}
        />
      </div>

      {/* =========================================================================
          4. THREE PRINCIPLES SECTION
          ========================================================================= */}
      <section className="py-16 sm:py-20 lg:py-24 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8" style={{ contentVisibility: 'auto', containIntrinsicSize: '600px' }}>
        <div className="text-center max-w-2xl mx-auto mb-12 sm:mb-16">
          <span className="text-[11px] sm:text-[12px] font-bold tracking-[0.2em] uppercase text-[#B94F37] mb-3 block">
            HOW WE DO THINGS DIFFERENTLY
          </span>
          <h2 className="text-[32px] sm:text-[40px] font-black tracking-tight text-[#201F1D] dark:text-[#F4F4F5]">
            Built for writers. Crafted for readers.
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
          {/* Card 1 */}
          <div className="rounded-2xl border border-[#D7CFC3] dark:border-neutral-800 bg-[#FAF7F0] dark:bg-[#18191C] p-6 flex flex-col justify-between">
            <div>
              <div className="aspect-[4/3] rounded-xl overflow-hidden mb-6 bg-[#EAE3D6] dark:bg-neutral-800">
                <img
                  src={principle1Img}
                  alt="Quiet focus"
                  width={400}
                  height={300}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex items-center gap-2 mb-2">
                <Sparkles className="w-4 h-4 text-[#B94F37]" />
                <h3 className="text-lg font-bold text-[#201F1D] dark:text-[#F4F4F5]">A Quieter Feed</h3>
              </div>
              <p className="text-sm text-[#5A544C] dark:text-[#A1A1AA] leading-relaxed">
                No algorithmic outrage or doomscrolling. Just chapter-by-chapter serials with space to breathe.
              </p>
            </div>
          </div>

          {/* Card 2 */}
          <div className="rounded-2xl border border-[#D7CFC3] dark:border-neutral-800 bg-[#FAF7F0] dark:bg-[#18191C] p-6 flex flex-col justify-between">
            <div>
              <div className="aspect-[4/3] rounded-xl overflow-hidden mb-6 bg-[#EAE3D6] dark:bg-neutral-800">
                <img
                  src={principle2Img}
                  alt="Audience discovery"
                  width={400}
                  height={300}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex items-center gap-2 mb-2">
                <Users className="w-4 h-4 text-[#B94F37]" />
                <h3 className="text-lg font-bold text-[#201F1D] dark:text-[#F4F4F5]">Genuine Readers, Not Vanity Counts</h3>
              </div>
              <p className="text-sm text-[#5A544C] dark:text-[#A1A1AA] leading-relaxed">
                New writers get real audience engagement from chapter one. Discovery is driven by story quality, never pay-to-play algorithms or view counts.
              </p>
            </div>
          </div>

          {/* Card 3 */}
          <div className="rounded-2xl border border-[#D7CFC3] dark:border-neutral-800 bg-[#FAF7F0] dark:bg-[#18191C] p-6 flex flex-col justify-between">
            <div>
              <div className="aspect-[4/3] rounded-xl overflow-hidden mb-6 bg-[#EAE3D6] dark:bg-neutral-800">
                <img
                  src={principle3Img}
                  alt="Sustainable craft"
                  width={400}
                  height={300}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex items-center gap-2 mb-2">
                <Sprout className="w-4 h-4 text-[#B94F37]" />
                <h3 className="text-lg font-bold text-[#201F1D] dark:text-[#F4F4F5]">Respect for the Craft</h3>
              </div>
              <p className="text-sm text-[#5A544C] dark:text-[#A1A1AA] leading-relaxed">
                Clean typographic reader with marginalia notes, zero ads, and full writer ownership.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          4. COMMUNITY VOICE & FINAL CTA
          ========================================================================= */}
      <section className="py-16 sm:py-24 border-t border-[#D7CFC3]/50 dark:border-neutral-800" style={{ contentVisibility: 'auto', containIntrinsicSize: '400px' }}>
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F8ECE8] text-[#B94F37] text-xs font-bold uppercase tracking-wider mb-6">
            <Shield className="w-3.5 h-3.5" />
            <span>Join the Community</span>
          </div>

          <h2 className="text-3xl sm:text-5xl font-black tracking-tight text-[#201F1D] dark:text-[#F4F4F5] mb-5">
            Ready to find your next obsession?
          </h2>

          <p className="text-base sm:text-lg text-[#5A544C] dark:text-[#A1A1AA] max-w-xl mx-auto mb-8 font-normal">
            Whether reading in quiet coffee breaks or serializing your debut novel, HatchPen is your literary home. Read in any browser across desktop, tablet, and mobile.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-4">
            <Link
              to="/discover"
              className="inline-flex items-center justify-center gap-2 px-8 py-4 rounded-full bg-[#201F1D] text-[#F2EDE3] text-sm font-semibold hover:bg-black transition-colors shadow-sm no-underline"
            >
              <span>Start reading now</span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            <button
              type="button"
              onClick={openAuthModal}
              className="inline-flex items-center justify-center px-8 py-4 rounded-full border border-[#201F1D]/30 hover:border-[#201F1D] text-[#201F1D] dark:text-[#F4F4F5] text-sm font-semibold transition-colors cursor-pointer"
            >
              Create free account
            </button>
          </div>
        </div>
      </section>

      {/* Active Contest Quick Details Modal */}
      {isContestModalOpen && (
        <Suspense fallback={null}>
          <ContestDetailsModal
            isOpen={isContestModalOpen}
            onClose={() => setIsContestModalOpen(false)}
          />
        </Suspense>
      )}

    </div>
    </>
  )
}
