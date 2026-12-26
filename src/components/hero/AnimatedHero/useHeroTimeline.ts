import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { MorphSVGPlugin } from 'gsap/MorphSVGPlugin'

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

const SEARCH_QUERY = 'Underrated novels'
export const HERO_TIMELINE_DURATION_SEC = 8.0

let pluginsRegistered = false
function ensureGsapPlugins() {
  if (!pluginsRegistered && typeof window !== 'undefined') {
    gsap.registerPlugin(MorphSVGPlugin)
    pluginsRegistered = true
  }
}

interface UseHeroTimelineProps {
  stageRef: React.RefObject<HTMLDivElement | null>
  queryTextRef: React.RefObject<HTMLSpanElement | null>
}

/**
 * Orchestrates the 8,000ms single-stage GSAP timeline:
 * - 0.0–1.5s: Search
 * - 1.5–3.5s: For Readers
 * - 3.5–5.5s: For Writers
 * - 5.5–6.5s: Connection
 * - 6.5–8.0s: HatchPen Brand Reveal
 */
export function useHeroTimeline({ stageRef, queryTextRef }: UseHeroTimelineProps) {
  const tlRef = useRef<gsap.core.Timeline | null>(null)
  const [isSettled, setIsSettled] = useState(false)

  const markSettled = useCallback(() => {
    setIsSettled(true)
  }, [])

  useIsomorphicLayoutEffect(() => {
    if (typeof window === 'undefined' || !stageRef.current) return
    ensureGsapPlugins()

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const vw = window.innerWidth
    const isMobile = vw < 768
    const isTablet = vw >= 768 && vw < 1024

    // Responsive shared-vessel dimensions & displacements (captured once, never restarts on resize)
    const searchW = isMobile ? Math.min(312, vw - 40) : isTablet ? 400 : 440
    const searchH = isMobile ? 52 : 56
    const coverW = isMobile ? 148 : isTablet ? 176 : 198
    const coverH = isMobile ? 218 : isTablet ? 260 : 294
    const msW = isMobile ? 260 : isTablet ? 276 : 300
    const msH = isMobile ? 206 : isTablet ? 208 : 226

    const sideOffset = isMobile ? 74 : isTablet ? 86 : 108
    const clusterShiftX = isMobile ? 0 : isTablet ? -Math.round(vw * 0.16) : -220
    const clusterShiftY = isMobile ? -76 : 0

    const ctx = gsap.context(() => {
      const w = window as any
      if (typeof w.__ahStopPreType === 'function') {
        w.__ahStopPreType()
      }
      const root = stageRef.current!
      const q = gsap.utils.selector(root)

      const vessel = q('[data-ah-vessel]')[0] as HTMLElement | undefined
      const cluster = q('[data-ah-cluster]')[0] as HTMLElement | undefined
      const searchLayer = q('[data-ah-search-layer]')[0] as HTMLElement | undefined
      const searchChrome = q('[data-ah-search-chrome]')
      const searchSubmit = q('[data-ah-search-submit]')[0] as HTMLElement | undefined

      const coverMain = q('[data-ah-cover-main]')[0] as HTMLElement | undefined
      const coverLeft = q('[data-ah-cover-left]')[0] as HTMLElement | undefined
      const coverRight = q('[data-ah-cover-right]')[0] as HTMLElement | undefined

      const copyReadersBlock = q('[data-ah-copy-readers]')[0] as HTMLElement | undefined
      const readersReveal = q('[data-ah-readers-reveal]')

      const manuscriptLayer = q('[data-ah-manuscript]')[0] as HTMLElement | undefined
      const msSpine = q('[data-ah-ms-spine]')[0] as HTMLElement | undefined
      const msHeading = q('[data-ah-ms-heading]')[0] as HTMLElement | undefined
      const msCaret = q('[data-ah-ms-caret]')[0] as HTMLElement | undefined
      const msLines = q('[data-ah-ms-line]')
      const msDot = q('[data-ah-ms-dot]')[0] as HTMLElement | undefined
      const msPublished = q('[data-ah-ms-published]')[0] as HTMLElement | undefined
      const msReady = q('[data-ah-ms-ready]')[0] as HTMLElement | undefined

      const copyWritersBlock = q('[data-ah-copy-writers]')[0] as HTMLElement | undefined
      const writersReveal = q('[data-ah-writers-reveal]')

      const readerNodes = q('[data-ah-reader-node]')
      const connPaths = q('[data-ah-conn-path]') as unknown as SVGPathElement[]

      const bridge = q('[data-ah-bridge]')[0] as HTMLElement | undefined
      const bridgeCircle = q('[data-ah-bridge-circle]')[0] as unknown as SVGCircleElement | undefined
      const shapeLeft = q('[data-ah-shape-left]')[0] as unknown as SVGPathElement | undefined
      const shapeRight = q('[data-ah-shape-right]')[0] as unknown as SVGPathElement | undefined
      const nibStrokes = q('[data-ah-nib-stroke]') as unknown as SVGPathElement[]
      const bridgeSpine = q('[data-ah-bridge-spine]')[0] as unknown as SVGGElement | undefined

      const brandEmblem = q('[data-ah-brand-emblem]')[0] as HTMLElement | undefined
      const brandWordmark = q('[data-ah-brand-wordmark]')[0] as HTMLElement | undefined
      const brandH1 = q('[data-ah-brand-h1]')[0] as HTMLElement | undefined
      const brandSub = q('[data-ah-brand-sub]')[0] as HTMLElement | undefined
      const brandCtas = q('[data-ah-brand-ctas]')[0] as HTMLElement | undefined
      const progressFill = q('[data-ah-progress-fill]')[0] as HTMLElement | undefined

      // Prepare SVG stroke dash offsets for connecting lines & emblem nib lines
      connPaths.forEach((p) => {
        const len = p.getTotalLength ? p.getTotalLength() : 200
        gsap.set(p, { strokeDasharray: len, strokeDashoffset: len, opacity: 0 })
      })
      nibStrokes.forEach((p) => {
        const len = p.getTotalLength ? p.getTotalLength() : 100
        gsap.set(p, { strokeDasharray: len, strokeDashoffset: len, opacity: 0 })
      })

      const cs = getComputedStyle(root)
      const surfaceHex = cs.getPropertyValue('--ah-surface').trim() || '#ffffff'
      const borderHex = cs.getPropertyValue('--ah-border').trim() || '#e5e1de'
      const inkHex = cs.getPropertyValue('--ah-ink').trim() || '#191919'

      // Initial baseline state at t = 0 (preserve pre-typed query if pre-hydration already started)
      const preBootElapsedSec =
        !prefersReducedMotion && typeof w.__ahStartTs === 'number'
          ? Math.min(0.88, Math.max(0.24, 0.24 + (performance.now() - w.__ahStartTs) / 1000))
          : null
      if (!preBootElapsedSec && queryTextRef.current) {
        queryTextRef.current.textContent = ''
      }
      gsap.set(vessel!, {
        width: 64,
        height: searchH,
        borderRadius: 999,
        scaleX: 0.45,
        opacity: 0,
        backgroundColor: surfaceHex,
        borderColor: borderHex,
      })
      gsap.set(cluster!, { x: 0, y: 0, scale: 1 })
      gsap.set(searchLayer!, { opacity: 1 })
      gsap.set([searchChrome, searchSubmit], { opacity: 0, scale: 0.85 })
      gsap.set([coverMain, coverLeft, coverRight, manuscriptLayer, msPublished, bridge], {
        opacity: 0,
      })
      gsap.set([coverLeft, coverRight], { x: 0, y: 0, scale: 0.86, rotationY: 0, rotationZ: 0 })
      gsap.set([copyReadersBlock, copyWritersBlock], { opacity: 0 })
      gsap.set([readersReveal, writersReveal], {
        y: 18,
        opacity: 0,
        clipPath: 'inset(0 0 100% 0)',
      })
      gsap.set(msHeading!, { opacity: 0, y: 10 })
      if (msSpine) gsap.set(msSpine, { scaleY: 0 })
      if (msCaret) gsap.set(msCaret, { opacity: 0 })
      if (msReady) gsap.set(msReady, { opacity: 0 })
      gsap.set(msLines, { scaleX: 0 })
      gsap.set(readerNodes, { opacity: 0, scale: 0.4, x: 0, y: 0 })
      gsap.set(bridgeCircle!, { scale: 0.25, opacity: 0, transformOrigin: '70px 70px' })
      gsap.set(bridgeSpine!, { opacity: 0 })
      gsap.set([brandEmblem, brandWordmark, brandH1, brandSub, brandCtas], { opacity: 0 })
      gsap.set(brandEmblem!, { y: 8, scale: 0.9 })
      gsap.set(brandWordmark!, { clipPath: 'inset(0 100% 0 0)' })
      gsap.set([brandH1, brandSub], { y: 16 })
      gsap.set(brandCtas!, { y: 12 })
      if (progressFill) gsap.set(progressFill, { scaleX: 0 })

      const tl = gsap.timeline({
        paused: true,
        onComplete: () => {
          markSettled()
        },
      })

      tl.addLabel('search', 0)
      tl.addLabel('readers', 1.25)
      tl.addLabel('writers', 3.42)
      tl.addLabel('connection', 5.55)
      tl.addLabel('brand', 6.7)

      // Progress bar tracks exact 8.0s timeline
      if (progressFill) {
        tl.to(progressFill, { scaleX: 1, duration: 8.0, ease: 'none' }, 0)
      }

      // ======================================================================
      // SCENE 01 — The Search (0.00s – 1.40s -> 1.40s frame)
      // ======================================================================
      tl.to(
        vessel!,
        {
          width: searchW,
          scaleX: 1,
          opacity: 1,
          duration: 0.22,
          ease: 'power3.out',
        },
        0.0
      )
      tl.to(
        [searchChrome, searchSubmit],
        {
          opacity: 1,
          scale: 1,
          duration: 0.18,
          stagger: 0.03,
          ease: 'power3.out',
        },
        0.12
      )

      const typeState = { chars: 0 }
      tl.to(
        typeState,
        {
          chars: SEARCH_QUERY.length,
          duration: 0.62,
          ease: 'none',
          onUpdate: () => {
            if (queryTextRef.current) {
              queryTextRef.current.textContent = SEARCH_QUERY.slice(
                0,
                Math.round(typeState.chars)
              )
            }
          },
        },
        0.24
      )

      tl.to(
        searchSubmit!,
        { scale: 0.88, duration: 0.07, ease: 'power2.inOut' },
        0.9
      )
      tl.to(
        searchSubmit!,
        { scale: 1, duration: 0.08, ease: 'power3.out' },
        0.97
      )

      tl.to(
        searchLayer!,
        { opacity: 0, duration: 0.18, ease: 'power2.in' },
        1.22
      )

      // ======================================================================
      // SCENE 02 — For Readers (1.25s – 3.45s -> 2.20s frame, 1.07s settled hold)
      // ======================================================================
      tl.to(
        vessel!,
        {
          width: coverW,
          height: coverH,
          borderRadius: 12,
          duration: 0.44,
          ease: 'power2.inOut',
        },
        1.24
      )
      tl.to(
        coverMain!,
        { opacity: 1, duration: 0.28, ease: 'power3.out' },
        1.42
      )

      tl.to(
        coverLeft!,
        {
          opacity: 1,
          x: -sideOffset,
          y: 10,
          rotationY: 10,
          rotationZ: -6,
          scale: 0.9,
          duration: 0.34,
          ease: 'power3.out',
        },
        1.6
      )
      tl.to(
        coverRight!,
        {
          opacity: 1,
          x: sideOffset,
          y: 10,
          rotationY: -10,
          rotationZ: 6,
          scale: 0.9,
          duration: 0.34,
          ease: 'power3.out',
        },
        1.64
      )

      tl.to(
        cluster!,
        {
          x: clusterShiftX,
          y: clusterShiftY,
          duration: 0.34,
          ease: 'power2.inOut',
        },
        1.76
      )

      tl.set(copyReadersBlock!, { opacity: 1 }, 1.84)
      tl.to(
        readersReveal,
        {
          y: 0,
          opacity: 1,
          clipPath: 'inset(0 0 0% 0)',
          duration: 0.3,
          stagger: 0.04,
          ease: 'power3.out',
        },
        1.84
      )

      // 2.18s – 3.22s (~1.04s calm settled hold), then exit
      tl.to(
        [coverLeft, coverRight],
        {
          x: 0,
          y: 0,
          rotationY: 0,
          rotationZ: 0,
          scale: 0.86,
          opacity: 0,
          duration: 0.26,
          ease: 'power2.in',
        },
        3.18
      )
      tl.to(
        readersReveal,
        {
          y: -14,
          opacity: 0,
          duration: 0.24,
          stagger: 0.03,
          ease: 'power2.in',
        },
        3.18
      )

      // ======================================================================
      // SCENE 03 — For Writers (3.42s – 5.65s -> 2.23s frame, 1.17s settled hold)
      // ======================================================================
      tl.to(coverMain!, { opacity: 0, duration: 0.2, ease: 'power2.in' }, 3.38)
      tl.to(
        vessel!,
        {
          width: msW,
          height: msH,
          borderRadius: 14,
          duration: 0.32,
          ease: 'power2.inOut',
        },
        3.42
      )
      tl.to(
        cluster!,
        { y: clusterShiftY, duration: 0.28, ease: 'power2.inOut' },
        3.42
      )
      tl.to(manuscriptLayer!, { opacity: 1, duration: 0.22, ease: 'power3.out' }, 3.52)

      // Reveal "FOR WRITERS — Share your stories with real readers." immediately (finishes by 3.84s)
      tl.set(copyWritersBlock!, { opacity: 1 }, 3.5)
      tl.to(
        writersReveal,
        {
          y: 0,
          opacity: 1,
          clipPath: 'inset(0 0 0% 0)',
          duration: 0.3,
          stagger: 0.04,
          ease: 'power3.out',
        },
        3.5
      )

      // Manuscript heading & studio ink strokes reveal left-to-right
      tl.to(msHeading!, { opacity: 1, y: 0, duration: 0.22, ease: 'power3.out' }, 3.56)
      tl.to(
        msLines,
        {
          scaleX: 1,
          duration: 0.26,
          stagger: 0.035,
          ease: 'power3.out',
        },
        3.62
      )
      if (msCaret) {
        tl.to(msCaret, { opacity: 1, duration: 0.12, ease: 'power2.out' }, 3.78)
      }

      // Published Story state: vertical accent spine draws, dark Published pill locks in
      if (msSpine) {
        tl.to(msSpine, { scaleY: 1, duration: 0.24, ease: 'power3.out' }, 3.82)
      }
      tl.to(msPublished!, { opacity: 1, duration: 0.22, ease: 'power3.out' }, 3.84)
      if (msReady) {
        tl.to(msReady, { opacity: 1, duration: 0.22, ease: 'power3.out' }, 3.86)
      }
      if (msDot) {
        tl.to(msDot, { scale: 1.15, duration: 0.18, ease: 'power3.out' }, 3.86)
      }

      tl.to(
        readerNodes,
        {
          opacity: 1,
          scale: 1,
          duration: 0.28,
          stagger: 0.04,
          ease: 'power3.out',
        },
        3.92
      )
      tl.to(
        connPaths,
        {
          opacity: 0.78,
          strokeDashoffset: 0,
          duration: 0.3,
          stagger: 0.04,
          ease: 'power3.out',
        },
        3.98
      )

      // Settled hold: 4.32s -> 5.45s (1.13s completely settled reading time!)
      tl.to(
        writersReveal,
        {
          y: -14,
          opacity: 0,
          duration: 0.24,
          ease: 'power2.in',
        },
        5.45
      )
      tl.to(
        cluster!,
        {
          x: 0,
          y: 0,
          duration: 0.3,
          ease: 'power2.inOut',
        },
        5.45
      )

      // ======================================================================
      // SCENE 04 — Continuous Convergence into HatchPen Book Emblem (5.55s – 6.72s -> 1.17s frame)
      // ======================================================================
      tl.to(
        connPaths,
        { opacity: 0, duration: 0.2, ease: 'power2.in' },
        5.55
      )
      tl.to(
        readerNodes,
        {
          x: (i: number) => (i === 0 ? (isMobile ? 96 : 152) : -(isMobile ? 96 : 152)),
          y: (i: number) => (i < 2 ? (isMobile ? 74 : 96) : -(isMobile ? 74 : 96)),
          scale: 0.35,
          opacity: 0,
          duration: 0.28,
          stagger: 0.02,
          ease: 'power2.inOut',
        },
        5.55
      )
      tl.to(
        manuscriptLayer!,
        { opacity: 0, duration: 0.16, ease: 'power2.in' },
        5.58
      )
      tl.to(
        vessel!,
        {
          width: 104,
          height: 104,
          borderRadius: 999,
          backgroundColor: inkHex,
          borderColor: inkHex,
          duration: 0.28,
          ease: 'power2.inOut',
        },
        5.6
      )
      tl.set(bridge!, { opacity: 1 }, 5.76)
      tl.set(bridgeCircle!, { scale: 0.94, opacity: 1 }, 5.76)
      tl.to(vessel!, { opacity: 0, duration: 0.14, ease: 'power2.out' }, 5.78)

      tl.fromTo(
        [shapeLeft, shapeRight],
        { opacity: 0, scale: 0.88, transformOrigin: '70px 70px' },
        { opacity: 1, scale: 1, duration: 0.16, ease: 'power3.out' },
        5.76
      )

      tl.to(
        shapeLeft!,
        {
          morphSVG: 'M28 50 L58 38 L58 90 L28 102 Z',
          duration: 0.28,
          ease: 'power2.inOut',
        },
        5.84
      )
      tl.to(
        shapeRight!,
        {
          morphSVG: 'M88 50 L118 38 L118 90 L88 102 Z',
          duration: 0.28,
          ease: 'power2.inOut',
        },
        5.84
      )
      tl.to(
        bridgeCircle!,
        {
          scale: 1,
          duration: 0.26,
          ease: 'expo.out',
        },
        5.92
      )
      tl.to(
        nibStrokes,
        {
          opacity: 1,
          strokeDashoffset: 0,
          duration: 0.24,
          stagger: 0.018,
          ease: 'power3.out',
        },
        6.0
      )
      tl.to(bridgeSpine!, { opacity: 1, duration: 0.16, ease: 'power3.out' }, 6.06)

      // Emblem holds cleanly at center from 6.18s -> 6.72s (~0.54s pure hold inside 1.17s frame!)

      // ======================================================================
      // SCENE 05 — HatchPen Brand Reveal (6.72s – 8.00s -> 1.28s + settled permanently)
      // ======================================================================
      tl.to(
        bridge!,
        {
          y: isMobile ? -96 : -106,
          scale: 0.44,
          opacity: 0,
          duration: 0.34,
          ease: 'power2.inOut',
        },
        6.72
      )
      tl.to(
        brandEmblem!,
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.34,
          ease: 'expo.out',
        },
        6.76
      )

      tl.to(
        brandWordmark!,
        {
          opacity: 1,
          clipPath: 'inset(0 0% 0 0)',
          duration: 0.38,
          ease: 'power3.out',
        },
        6.92
      )

      tl.to(
        brandH1!,
        { opacity: 1, y: 0, duration: 0.3, ease: 'power3.out' },
        7.18
      )
      tl.to(
        brandSub!,
        { opacity: 1, y: 0, duration: 0.28, ease: 'power3.out' },
        7.28
      )

      tl.to(
        brandCtas!,
        { opacity: 1, y: 0, duration: 0.32, ease: 'power3.out' },
        7.42
      )

      // Hold final frame cleanly at 8.00s
      tl.to({}, { duration: 0.01 }, 8.0)

      tlRef.current = tl

      if (prefersReducedMotion) {
        tl.progress(1)
        markSettled()
      } else {
        // Seamless handoff from pre-hydration typer without blinking or restarting!
        tl.play(preBootElapsedSec ?? 0.22)
      }
    }, stageRef)

    return () => {
      tlRef.current?.kill()
      tlRef.current = null
      ctx.revert()
    }
  }, [markSettled, queryTextRef, stageRef])

  const skipToEnd = useCallback(() => {
    if (tlRef.current) {
      tlRef.current.progress(1).pause()
    }
    markSettled()
  }, [markSettled])

  const replay = useCallback(() => {
    if (!tlRef.current) return
    setIsSettled(false)
    if (queryTextRef.current) queryTextRef.current.textContent = ''
    tlRef.current.restart()
  }, [queryTextRef])

  return {
    isSettled,
    skipToEnd,
    replay,
  }
}
