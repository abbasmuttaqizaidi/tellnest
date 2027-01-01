import { createFileRoute, Link, useNavigate, notFound } from '@tanstack/react-router'
import React, { useState, useMemo, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { useUser, useClerk } from '@clerk/react'
import { useApp } from '../context/AppContext'
import { clearClientStoryCache } from '../lib/storyClientCache'
import EmptyState from '../components/EmptyState'
import { TellnestLoader } from '../components/TellnestLoader'
import { CompactContestBanner } from '../components/CompactContestBanner'
import { PromoteStoryModal } from '../components/PromoteStoryModal'
import { CardAccordion } from '../design-system/CardAccordion'
import { Button } from '../design-system/Button'
import { Badge } from '../design-system/Badge'
import { AnimatedSearch } from '../design-system/AnimatedSearch'
import { Modal } from '../design-system/Modal'
import { AnimatedTabs, type TabOption } from '../design-system/AnimatedTabs'
import {
  BookOpen,
  Bookmark,
  Share2,
  Clock,
  Star,
  Heart,
  Users,
  Eye,
  CheckCircle2,
  ArrowRight,
  UserPlus,
  UserCheck,
  MessageCircle,
  Tag,
  ChevronRight,
  Edit3,
  Search,
  X,
  Trophy,
  Megaphone,
} from 'lucide-react'
import { getWorkSlug } from '../data/mockData'
import { generateMeta } from '../lib/seo'
import { getStorySocialCardUrl } from '../lib/og'
import { getPublicWorkServerFn, trackWorkImpressionServerFn } from '../server/works'
import { getWorkHeartStatusServerFn, toggleWorkHeartServerFn } from '../server/hearts'
import { getStoryLoreBibleServerFn } from '../server/writer'
import { StoryLoreModal } from '../components/studio/StoryLoreModal'
import type { StoryLoreEntity } from '../lib/lore/loreParser'
import {
  getClientLoreBibleCache,
  setClientLoreBibleCache,
  invalidateClientLoreBibleCache,
} from '../lib/lore/loreClientCache'
import { HeartsBreakdownModal } from '../components/HeartsBreakdownModal'
import { SavesAdjustmentModal } from '../components/SavesAdjustmentModal'
import { AuthorProfileModal } from '../components/AuthorProfileModal'
import { ShareStoryModal } from '../components/ShareStoryModal'
import { formatViewCount, formatHeartCount } from '../lib/utils'
import { slugify } from '../lib/taxonomy'
import { getEntitySameAs } from '../lib/knowledgeGraph'
import CommentsSection from '../components/CommentsSection'
import WorkCard from '../components/WorkCard'
import defaultBookCover from '../assets/default-book-cover.webp'
import { FormattedSynopsis } from '../components/FormattedSynopsis'
import { WorkDetailsSkeleton } from '../components/WorkDetailsSkeleton'
import { getCleanChapterSnippet } from '../lib/lore/loreParser'
import { buildStoryAnalyticsParams, trackAnalyticsEvent } from '../lib/googleAnalytics'
import { getCachedClientStory, setCachedClientStory } from '../lib/storyClientCache'

export const Route = createFileRoute('/works/$workId')({
  // In-Memory SWR (Desktop & Mobile): Keeps story details fresh in RAM for 3m; prevents premature skeleton flash
  staleTime: 180_000,
  gcTime: 1000 * 60 * 10,
  pendingMs: 250,
  pendingComponent: WorkDetailsSkeleton,
  loader: async ({ params }) => {
    const cleanId = (params.workId || '').trim().toLowerCase()
    if (typeof window !== 'undefined') {
      const cached = getCachedClientStory(cleanId)
      if (cached) {
        return { work: cached.work, loreBible: cached.loreBible || null }
      }
    }

    // 1. Fetch full work from Supabase (fast single query, decoupled from lore waterfall for instant TTFB)
    try {
      const dbWork = await getPublicWorkServerFn({ data: params.workId })
      if (dbWork) {
        if (typeof window !== 'undefined') {
          setCachedClientStory([cleanId, dbWork.id, dbWork.slug], {
            work: dbWork,
            loreBible: null,
          })
        }
        return { work: dbWork, loreBible: null }
      }
    } catch (e) {
      console.warn('[Route /works/$workId] Loader DB lookup error:', e)
    }

    throw notFound()
  },
  notFoundComponent: () => (
    <div className="py-20 px-4 max-w-2xl mx-auto">
      <EmptyState
        type="no-works"
        customTitle="Manuscript Not Found"
        customDescription="The requested literary work could not be located in the HatchPen catalog."
        actionLabel="Return to Catalog"
        actionHref="/discover"
      />
    </div>
  ),
  head: ({ params, loaderData }) => {
    const rawParam = (params.workId || '').trim().toLowerCase()
    let work = loaderData?.work

    if (!work && typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('hatchpen_admin_posted_works')
        if (stored) {
          const list = JSON.parse(stored)
          const matched = list.find(
            (w: any) =>
              w.id === params.workId ||
              (w.slug && w.slug.toLowerCase() === rawParam) ||
              getWorkSlug(w) === rawParam
          )
          if (matched) work = matched
        }
      } catch (e) {}
    }

    if (!work) {
      return generateMeta({
        title: 'Manuscript Not Found',
        noindex: true,
      })
    }

    const canonicalSlug = getWorkSlug(work)
    const authorName = work.author?.name || 'Hatchpen Author'
    const authorSlug = work.author?.handle || work.author?.id || 'author-unknown'
    const isPublic = (work.visibility || '').toLowerCase() === 'public'
    const isPublished = (work.publication_status || (work as any).publicationStatus || 'published').toLowerCase() === 'published'
    const rawIndexable = work.is_indexable !== undefined ? work.is_indexable : (work as any).isIndexable
    const isIndexable = isPublic && isPublished && rawIndexable === true

    const totalWords =
      Number(work.word_count || (work as any).wordCount || 0) ||
      (work.chapters || []).reduce((acc: number, c: any) => acc + Number(c.wordCount || c.word_count || 0), 0) ||
      1200
    const totalReadingTime =
      Number(work.reading_time_minutes || (work as any).readingTimeMinutes || 0) ||
      Math.max(1, Math.ceil(totalWords / 220))
    const totalReads = Number(work.total_reads || (work as any).reads || 0)
    const totalSaves = Number(work.total_saves || (work as any).saves || 0)
    const datePublished = work.created_at || (work as any).createdAt || undefined
    const dateModified = work.updated_at || (work as any).updatedAt || datePublished

    const ogImage = getStorySocialCardUrl(work)
    const catName = work.category || 'Novels'
    const catSlug = work.categorySlug || catName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'novels'
    const genreName = work.genre || 'Literary Fiction'
    const genreSlug = work.genreSlug || genreName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'literary-fiction'

    const publishedChapters = (work.chapters || []).filter(
      (c: any) => (c.status || '').toLowerCase() === 'published'
    )
    const firstChapter = publishedChapters[0]
    const firstChapterId = firstChapter?.id || 'first'

    // Chapter deep-links for Google Sitelinks / Rich Results
    const chapterParts = publishedChapters.slice(0, 30).map((ch: any, idx: number) => ({
      '@type': 'Chapter',
      position: ch.number || idx + 1,
      name: ch.title || `Chapter ${ch.number || idx + 1}`,
      url: `https://hatchpen.com/read/${canonicalSlug}/${ch.id}`,
      ...(ch.wordCount ? { wordCount: ch.wordCount } : {}),
      ...(ch.readTimeMinutes ? { timeRequired: `PT${ch.readTimeMinutes}M` } : {}),
    }))

    // Knowledge Graph entity connections for tropes, genres, and themes with Wikidata sameAs
    const genreSameAs = getEntitySameAs(genreSlug)
    const catSameAs = getEntitySameAs(catSlug)
    const aboutEntities = [
      ...(work.genre
        ? [
            {
              '@type': 'Thing',
              name: work.genre,
              url: `https://hatchpen.com/genre/${genreSlug}`,
              ...(genreSameAs.length > 0 ? { sameAs: genreSameAs } : {}),
            },
          ]
        : []),
      ...(work.category
        ? [
            {
              '@type': 'Thing',
              name: work.category,
              url: `https://hatchpen.com/category/${catSlug}`,
              ...(catSameAs.length > 0 ? { sameAs: catSameAs } : {}),
            },
          ]
        : []),
      ...((work.tags || []).map((t: string) => {
        const tagSlug = slugify(t)
        const tagSameAs = getEntitySameAs(tagSlug)
        return {
          '@type': 'Thing',
          name: t,
          url: `https://hatchpen.com/tag/${tagSlug}`,
          ...(tagSameAs.length > 0 ? { sameAs: tagSameAs } : {}),
        }
      })),
    ]

    const rawDescription = work.synopsis || (work.fullDescription ? work.fullDescription.slice(0, 160) : '')
    const pageDescription = rawDescription
      ? `${rawDescription.slice(0, 140)}. Read free serialized chapters online on HatchPen with zero paywalls.`
      : `Read ${work.title} by ${authorName} online on HatchPen. Original serialized fiction and indie literature with zero paywalls.`

    return generateMeta({
      title: `${work.title} by ${authorName} — Read Free Serialized Story Online`,
      description: pageDescription,
      canonicalUrl: `https://hatchpen.com/works/${canonicalSlug}`,
      ogType: 'book',
      ogImage,
      ogImageAlt: `${work.title} by ${authorName} — Read on HatchPen`,
      author: authorName,
      noindex: !isIndexable,
      keywords: [
        work.title,
        work.genre || 'Literature',
        work.category || 'Novels',
        ...(work.tags || []),
        'read online',
        'read serialized story',
        'free web novel',
        'serialized manuscript',
        'serialized fiction',
        'HatchPen',
        'HatchPen original',
        `${work.title} HatchPen`,
        'HatchPen stories',
      ],
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'Book',
        name: work.title,
        isPartOf: {
          '@type': 'WebSite',
          name: 'HatchPen',
          url: 'https://hatchpen.com',
        },
        author: {
          '@type': 'Person',
          '@id': `https://hatchpen.com/author/${authorSlug}#person`,
          name: authorName,
          url: `https://hatchpen.com/author/${authorSlug}`,
        },
        publisher: {
          '@type': 'Organization',
          name: 'HatchPen',
          url: 'https://hatchpen.com',
          logo: {
            '@type': 'ImageObject',
            url: 'https://hatchpen.com/favicon.svg',
          },
        },
        genre: work.genre || 'Fiction',
        description: pageDescription,
        image: work.cover || 'https://hatchpen.com/default-book-cover.webp',
        inLanguage: work.language || 'English',
        numberOfPages: work.publishedChaptersCount || publishedChapters.length || work.chaptersCount || 1,
        wordCount: totalWords,
        timeRequired: `PT${totalReadingTime}M`,
        ...(datePublished ? { datePublished } : {}),
        ...(dateModified ? { dateModified } : {}),
        url: `https://hatchpen.com/works/${canonicalSlug}`,
        ...(aboutEntities.length > 0 ? { about: aboutEntities } : {}),
        ...(chapterParts.length > 0 ? { hasPart: chapterParts } : {}),
        potentialAction: {
          '@type': 'ReadAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `https://hatchpen.com/read/${canonicalSlug}/${firstChapterId}`,
            actionPlatform: [
              'http://schema.org/DesktopWebPlatform',
              'http://schema.org/MobileWebPlatform',
            ],
          },
          expectsAcceptanceOf: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'USD',
            availability: 'https://schema.org/InStock',
            category: 'Free Serialized Fiction',
          },
        },
        ...(totalReads > 0 || totalSaves > 0
          ? {
              interactionStatistic: [
                ...(totalReads > 0
                  ? [
                      {
                        '@type': 'InteractionCounter',
                        interactionType: 'https://schema.org/ReadAction',
                        userInteractionCount: totalReads,
                      },
                    ]
                  : []),
                ...(totalSaves > 0
                  ? [
                      {
                        '@type': 'InteractionCounter',
                        interactionType: 'https://schema.org/BookmarkAction',
                        userInteractionCount: totalSaves,
                      },
                    ]
                  : []),
              ],
            }
          : {}),
      },
      breadcrumbs: [
        { name: 'Home', url: '/' },
        { name: 'Discover', url: '/discover' },
        ...(work.category
          ? [
              {
                name: work.category,
                url: `/category/${catSlug}`,
              },
            ]
          : []),
        ...(work.genre
          ? [
              {
                name: work.genre,
                url: `/genre/${genreSlug}`,
              },
            ]
          : []),
        { name: work.title, url: `/works/${canonicalSlug}` },
      ],
      extraLinks: isIndexable
        ? [
            {
              rel: 'alternate',
              type: 'application/rss+xml',
              title: `${work.title} Chapter Feed`,
              href: `/rss/${canonicalSlug}.xml`,
            },
          ]
        : undefined,
    })
  },
  component: WorkDetailPage,
})

function WorkDetailPage() {
  const { workId } = Route.useParams()
  const loaderData = Route.useLoaderData()
  const {
    getWorkById,
    allWorks,
    isWorksLoading,
    isWorkSaved,
    toggleSaveWork,
    isAuthorFollowed,
    toggleFollowAuthor,
    readingProgress,
    isOwnWork,
    showToast,
    openAuthModal,
  } = useApp()

  const work = useMemo(() => {
    // 0. Route loader result (fastest, SSR-synchronized)
    if (loaderData?.work) return loaderData.work

    // 1. Context lookup (checks allWorks from DB, localStorage)
    const matched = getWorkById(workId)
    if (matched) return matched

    // 2. Direct browser localStorage fallback
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('hatchpen_admin_posted_works')
        if (stored) {
          const rawParam = workId.trim().toLowerCase()
          const list = JSON.parse(stored)
          const localMatch = list.find(
            (w: any) =>
              w.id === workId ||
              (w.slug && w.slug.toLowerCase() === rawParam) ||
              getWorkSlug(w) === rawParam
          )
          if (localMatch) return localMatch
        }
      } catch (e) {}
    }

    return undefined
  }, [workId, loaderData?.work, getWorkById, allWorks])

  const canonicalSlug = work ? getWorkSlug(work) : ''
  const saved = work ? isWorkSaved(work.id) : false
  const { user, isLoaded: isUserLoaded } = useUser()

  const trackedStoryViewWorkIdRef = useRef<string | null>(null)

  // Track GA4 story_view once per story details page load (ignoring re-renders, auth flips, or canonical URL replace)
  useEffect(() => {
    if (!work?.id || !isUserLoaded) return
    if (trackedStoryViewWorkIdRef.current === work.id) return
    trackedStoryViewWorkIdRef.current = work.id

    trackAnalyticsEvent(
      'story_view',
      buildStoryAnalyticsParams(work, Boolean(user?.id)),
      { dedupeKey: `story_view:${work.id}`, dedupeWindowMs: 2500 }
    )
  }, [work?.id, isUserLoaded, user?.id])

  // Track unique story impression strictly in live DB on landing (independent of chapter reads)
  useEffect(() => {
    if (!work) return
    if (!isUserLoaded) return // Wait for Clerk auth state to resolve for cross-device identity
    if (typeof window === 'undefined') return

    let viewerKey: string
    if (user?.id) {
      // Deterministic cross-device identity for authenticated members (prevents duplicate impressions on mobile vs laptop)
      viewerKey = `u-${user.id}`
    } else {
      let stored = localStorage.getItem('hatchpen_viewer_uuid') || localStorage.getItem('tellnest_viewer_uuid')
      if (!stored) {
        stored = 'v-' + Math.random().toString(36).substring(2) + Date.now().toString(36)
        localStorage.setItem('hatchpen_viewer_uuid', stored)
        localStorage.setItem('tellnest_viewer_uuid', stored)
      }
      viewerKey = stored
    }

    trackWorkImpressionServerFn({
      data: {
        viewerKey,
        workId: work.id,
      },
    })
      .then((res) => {
        if (res?.isNewImpression) {
          setWorkImpressionCount((prev) => prev + 1)
        }
      })
      .catch(() => {})
  }, [work?.id, isUserLoaded, user?.id])
  const authorId = work?.author?.id || 'author-unknown'
  const authorName = work?.author?.name || 'Hatchpen Author'
  const authorHandle = work?.author?.handle || 'author'
  const authorSlug = work?.author?.handle || work?.author?.id || 'author-unknown'
  const authorAvatar = work?.author?.avatar || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80'
  const followed = work ? (isAuthorFollowed(authorId) || isAuthorFollowed(authorHandle)) : false
  const isSelf = Boolean(
    (work?.id && isOwnWork(work.id)) ||
    (user && work?.author && (
      work.author.id === user.id ||
      (user.username && work.author.handle && work.author.handle.toLowerCase() === user.username.toLowerCase())
    ))
  )

  const showAuthorAvatar = isSelf || work?.author?.showAvatar !== false
  const showAuthorName = isSelf || work?.author?.showName !== false
  const showAuthorUsername = isSelf || work?.author?.showUsername !== false

  const authorDisplayName = isSelf
    ? authorName
    : showAuthorName
      ? authorName
      : showAuthorUsername
        ? `@${authorHandle}`
        : 'Anonymous Author'
  const authorDisplayAvatar = showAuthorAvatar ? authorAvatar : '/unisex-avatar.svg'
  const progress = work && !isOwnWork(work.id) ? readingProgress[work.id] : undefined

  const isAuthor = isOwnWork(work?.id || '')
  const rawChaptersList = work?.chapters || []
  const chaptersList = useMemo(() => {
    return isAuthor
      ? rawChaptersList
      : rawChaptersList.filter((c) => c.status === 'published')
  }, [rawChaptersList, isAuthor])
  const firstChapterId = chaptersList[0]?.id || ''
  const resumeChapterId = progress ? progress.chapterId : firstChapterId

  const categorySlug = work?.categorySlug || (work?.category ? work.category.toLowerCase().replace(/[^a-z0-9]+/g, '-') : 'novels')
  const genreSlug = work?.genreSlug || (work?.genre ? work.genre.toLowerCase().replace(/[^a-z0-9]+/g, '-') : 'literary-fiction')
  const workTags = Array.isArray(work?.tags) ? work.tags : []

  const moreByAuthor = useMemo(() => {
    if (!work || !Array.isArray(allWorks)) return []
    const aId = work.author?.id
    const aHandle = (work.author?.handle || '').toLowerCase().trim()
    return allWorks
      .filter((w) => {
        if (w.id === work.id) return false
        if (w.visibility !== 'public') return false
        if ((w.publicationStatus || (w as any).publication_status) !== 'published') return false
        const matchId = aId && w.author?.id === aId
        const matchHandle = aHandle && (w.author?.handle || '').toLowerCase().trim() === aHandle
        return matchId || matchHandle
      })
      .slice(0, 4)
  }, [work, allWorks])

  const relatedInGenre = useMemo(() => {
    if (!work || !Array.isArray(allWorks)) return []
    const currentGenre = (work.genre || '').toLowerCase().trim()
    if (!currentGenre) return []
    const aId = work.author?.id
    const aHandle = (work.author?.handle || '').toLowerCase().trim()
    return allWorks
      .filter((w) => {
        if (w.id === work.id) return false
        const matchId = aId && w.author?.id === aId
        const matchHandle = aHandle && (w.author?.handle || '').toLowerCase().trim() === aHandle
        if (matchId || matchHandle) return false
        if (w.visibility !== 'public') return false
        if ((w.publicationStatus || (w as any).publication_status) !== 'published') return false
        const wGenre = (w.genre || '').toLowerCase().trim()
        const wGenres = Array.isArray(w.genres)
          ? w.genres.map((g: any) => (typeof g === 'string' ? g : g.name || '').toLowerCase().trim())
          : []
        return wGenre === currentGenre || wGenres.includes(currentGenre)
      })
      .slice(0, 4)
  }, [work, allWorks])

  const { openSignIn } = useClerk()
  const [adminToken] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return (
        sessionStorage.getItem('hatchpen_admin_session_token') ||
        localStorage.getItem('hatchpen_admin_session_token') ||
        sessionStorage.getItem('tellnest_admin_session_token') ||
        localStorage.getItem('tellnest_admin_session_token')
      )
    }
    return null
  })
  const [showAdminHeartsModal, setShowAdminHeartsModal] = useState<boolean>(false)
  const [showAdminSavesModal, setShowAdminSavesModal] = useState<boolean>(false)
  const [workHearted, setWorkHearted] = useState<boolean>(false)
  const [workHeartCount, setWorkHeartCount] = useState<number>(() => {
    return Number(work?.likeCount ?? (work as any)?.like_count ?? 0)
  })
  const [workImpressionCount, setWorkImpressionCount] = useState<number>(() => {
    return Number(work?.impressionCount ?? (work as any)?.impression_count ?? 0)
  })

  useEffect(() => {
    setWorkImpressionCount(Number(work?.impressionCount ?? (work as any)?.impression_count ?? 0))
  }, [work?.id, work?.impressionCount, (work as any)?.impression_count])
  const [workSaveCount, setWorkSaveCount] = useState<number>(() => {
    return Number(work?.totalSaves ?? (work as any)?.save_count ?? 0)
  })
  const [isHeartSubmitting, setIsHeartSubmitting] = useState<boolean>(false)
  const [isSaveSubmitting, setIsSaveSubmitting] = useState<boolean>(false)
  const [isHeartBouncing, setIsHeartBouncing] = useState<boolean>(false)
  const [showHeartBurst, setShowHeartBurst] = useState<boolean>(false)
  const [authorModalOpen, setAuthorModalOpen] = useState<boolean>(false)
  const [isShareModalOpen, setIsShareModalOpen] = useState<boolean>(false)
  const [isPromoteModalOpen, setIsPromoteModalOpen] = useState<boolean>(false)

  // Story Lore Bible state & interactive entity viewer
  const [storyLore, setStoryLore] = useState<{
    entities: StoryLoreEntity[]
    loreTypes: string[]
    totalChaptersCount?: number
  } | null>(() => {
    if (loaderData?.loreBible) return loaderData.loreBible
    if (work?.id) return getClientLoreBibleCache(work.id)
    return null
  })
  const [isCodexModalOpen, setIsCodexModalOpen] = useState<boolean>(false)
  const [selectedLoreEntity, setSelectedLoreEntity] = useState<StoryLoreEntity | null>(null)
  const [loreFilterType, setLoreFilterType] = useState<string>('all')
  const [loreSearchQuery, setLoreSearchQuery] = useState<string>('')
  const [isAuthorLoreModalOpen, setIsAuthorLoreModalOpen] = useState<boolean>(false)

  const handleCloseCodexModal = () => {
    setIsCodexModalOpen(false)
    setSelectedLoreEntity(null)
    setLoreSearchQuery('')
  }

  // Fetch or sync lore bible on mount or when work changes
  useEffect(() => {
    if (!work?.id) return
    const cached = getClientLoreBibleCache(work.id)
    if (cached) {
      setStoryLore(cached)
      return
    }
    getStoryLoreBibleServerFn({ data: { workId: work.id } })
      .then((res) => {
        if (res && Array.isArray(res.entities)) {
          setStoryLore(res)
          setClientLoreBibleCache(work.id, res)
        }
      })
      .catch(() => {})
  }, [work?.id])

  const refreshLore = async () => {
    if (!work?.id) return
    invalidateClientLoreBibleCache(work.id)
    try {
      const res = await getStoryLoreBibleServerFn({ data: { workId: work.id } })
      if (res && Array.isArray(res.entities)) {
        setStoryLore(res)
        setClientLoreBibleCache(work.id, res)
      }
    } catch {}
  }

  const loreEntities = useMemo(() => {
    return storyLore?.entities || []
  }, [storyLore])

  const availableLoreTypes = useMemo(() => {
    const set = new Set<string>()
    for (const ent of loreEntities) {
      if (ent.entityType) set.add(ent.entityType.trim())
    }
    return Array.from(set)
  }, [loreEntities])

  const hasCharactersButton = Boolean(loreEntities.length > 0 || isAuthor || isSelf)

  const loreTabOptions: TabOption[] = useMemo(() => {
    const options: TabOption[] = [
      { id: 'all', label: 'All', badge: loreEntities.length }
    ]
    for (const type of availableLoreTypes) {
      const count = loreEntities.filter(
        (e) => (e.entityType || '').toLowerCase() === type.toLowerCase()
      ).length
      options.push({
        id: type.toLowerCase(),
        label: type,
        badge: count,
      })
    }
    return options
  }, [loreEntities, availableLoreTypes])

  const filteredLoreEntities = useMemo(() => {
    let list = loreEntities
    if (loreFilterType !== 'all') {
      list = list.filter((e) => (e.entityType || '').toLowerCase() === loreFilterType.toLowerCase())
    }
    if (loreSearchQuery.trim()) {
      const q = loreSearchQuery.toLowerCase().trim()
      list = list.filter((e) =>
        e.name.toLowerCase().includes(q) ||
        (e.description || '').toLowerCase().includes(q)
      )
    }
    return list
  }, [loreEntities, loreFilterType, loreSearchQuery])

  const chaptersMentioningSelectedEntity = useMemo(() => {
    if (!selectedLoreEntity || !Array.isArray(chaptersList)) return []
    const nameLower = selectedLoreEntity.name.toLowerCase().trim()
    return chaptersList.filter((ch: any) => {
      const content = (ch.content || '').toLowerCase()
      const title = (ch.title || '').toLowerCase()
      return content.includes(nameLower) || title.includes(nameLower)
    })
  }, [selectedLoreEntity, chaptersList])

  // Sync heart and save counts if work changes
  useEffect(() => {
    if (work) {
      setWorkHeartCount(Number(work.likeCount ?? (work as any).like_count ?? 0))
      setWorkSaveCount(Number(work.totalSaves ?? (work as any).save_count ?? 0))
    }
  }, [work?.id, work?.likeCount, (work as any)?.like_count, work?.totalSaves, (work as any)?.save_count])

  // Fetch live work heart status
  useEffect(() => {
    if (!work?.id) return
    getWorkHeartStatusServerFn({
      data: {
        workId: work.id,
        clerkUserId: user?.id || null,
      },
    })
      .then((res) => {
        if (res.success) {
          setWorkHearted(res.userHearted)
          setWorkHeartCount(res.heartCount)
        }
      })
      .catch(() => {})
  }, [work?.id, user?.id])

  // Toggle Save Work
  const handleToggleSave = async () => {
    if (!work?.id || isSaveSubmitting) return
    if (!user) {
      void toggleSaveWork(work.id)
      return
    }
    const currentlySaved = isWorkSaved(work.id)
    const prevCount = workSaveCount
    setIsSaveSubmitting(true)
    setWorkSaveCount((prev) => Math.max(0, currentlySaved ? prev - 1 : prev + 1))
    try {
      const res = await toggleSaveWork(work.id)
      if (res && typeof res.saveCount === 'number') {
        setWorkSaveCount(res.saveCount)
      } else if (res && res.success === false) {
        setWorkSaveCount(prevCount)
      }
    } catch {
      setWorkSaveCount(prevCount)
    } finally {
      setIsSaveSubmitting(false)
    }
  }

  // Smooth scroll to comments section (Instagram comment shortcut)
  const scrollToComments = () => {
    const el = document.getElementById('comments-section')
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' })
    }
  }

  // Toggle Story Heart (Instagram-style micro-interaction & feedback)
  const handleToggleWorkHeart = async () => {
    if (!user) {
      showToast('Sign in to heart this story')
      if (openSignIn) openSignIn()
      else openAuthModal()
      return
    }

    if (!work?.id || isHeartSubmitting) return

    // Optimistic UI update
    const prevHearted = workHearted
    const prevCount = workHeartCount
    const nextHearted = !prevHearted
    const nextCount = nextHearted ? prevCount + 1 : Math.max(0, prevCount - 1)

    setWorkHearted(nextHearted)
    setWorkHeartCount(nextCount)
    setIsHeartSubmitting(true)

    if (nextHearted) {
      setIsHeartBouncing(true)
      setShowHeartBurst(true)
      showToast('You hearted this story')
      setTimeout(() => setIsHeartBouncing(false), 500)
      setTimeout(() => setShowHeartBurst(false), 900)
    }

    try {
      const res = await toggleWorkHeartServerFn({
        data: {
          clerkUserId: user.id,
          workId: work.id,
        },
      })
      if (res.success) {
        setWorkHearted(res.hearted)
        setWorkHeartCount(res.heartCount)
      }
    } catch (err: any) {
      setWorkHearted(prevHearted)
      setWorkHeartCount(prevCount)
      showToast(err?.message || 'Failed to update heart')
    } finally {
      setIsHeartSubmitting(false)
    }
  }

  const navigate = useNavigate()

  // SEO Canonical URL Enforcement:
  // If user navigates with raw UUID (or non-canonical identifier), automatically replace URL with canonical slug
  useEffect(() => {
    if (work && canonicalSlug && workId !== canonicalSlug) {
      navigate({
        to: '/works/$workId',
        params: { workId: canonicalSlug },
        replace: true,
      })
    }
  }, [work, canonicalSlug, workId, navigate])

  const handleShare = () => {
    setIsShareModalOpen(true)
  }

  if (!work && isWorksLoading) {
    return (
      <div className="py-24 px-4 max-w-2xl mx-auto flex flex-col items-center justify-center">
        <TellnestLoader message="Loading story..." />
      </div>
    )
  }

  if (!work) {
    return (
      <div className="py-20 px-4 max-w-2xl mx-auto">
        <EmptyState
          type="no-works"
          customTitle="Manuscript Not Found"
          customDescription="The requested literary work could not be located in the HatchPen catalog."
          actionLabel="Return to Catalog"
          actionHref="/discover"
        />
      </div>
    )
  }

  return (
    <div className="min-h-screen py-10 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
      {/* Main Work Header */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-12 pb-12 border-b border-[var(--border-subtle)]">
        
        {/* Cover Column */}
        <div className="md:col-span-4 lg:col-span-4 flex flex-col items-center sm:items-start">
          {/* Book Cover Image */}
          <div className="relative aspect-[512/763] w-full max-w-[280px] sm:max-w-[320px] overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] shadow-md">
            <img
              src={work.cover || defaultBookCover}
              alt={`${work.title} by ${authorDisplayName} — Original ${work.genre || 'Literary'} manuscript cover on HatchPen`}
              width={512}
              height={763}
              fetchPriority="high"
              loading="eager"
              decoding="async"
              onError={(e) => {
                const target = e.currentTarget
                if (!target.src.includes('default-book-cover')) {
                  target.src = defaultBookCover
                }
              }}
              className="h-full w-full object-cover"
            />
            <div className="absolute top-3 left-3 flex flex-col gap-1">
              <span className="rounded bg-black/85 px-2.5 py-0.5 text-[10px] font-mono font-medium text-white uppercase tracking-wider backdrop-blur-xs border border-white/10">
                {work.status}
              </span>
            </div>
          </div>

          {/* Primary Action Button Directly Under Cover Image (Responsive & Single Line) */}
          <div className="mt-4 w-full max-w-[280px] sm:max-w-[320px]">
            <Link
              to="/read/$workId/$chapterId"
              params={{ workId: canonicalSlug, chapterId: resumeChapterId }}
              preload="intent"
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--ink-primary)] bg-[var(--ink-primary)] py-3 px-3.5 text-xs sm:text-sm font-semibold text-[var(--accent-contrast)] hover:opacity-90 transition-all no-underline shadow-sm cursor-pointer whitespace-nowrap select-none"
            >
              <BookOpen className="h-4 w-4 shrink-0" />
              <span suppressHydrationWarning className="truncate tracking-wide text-[11px] sm:text-xs font-mono uppercase">
                {progress ? (
                  <>
                    <span className="sm:hidden">RESUME CH. {progress.chapterNumber || 1}</span>
                    <span className="hidden sm:inline">CONTINUE READING (CH. {progress.chapterNumber || 1})</span>
                  </>
                ) : (
                  <>
                    <span className="sm:hidden">START READING</span>
                    <span className="hidden sm:inline">START READING CHAPTER 01</span>
                  </>
                )}
              </span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </Link>

            {/* Mobile-Only Actions Row: Left Characters (full remaining width), Right Icon Buttons (Heart, Save, Share) */}
            <div className="flex sm:hidden items-center gap-1.5 mt-2 w-full">
              {/* Characters Button (Full Width on Left when present) */}
              {hasCharactersButton && (
                <>
                  {loreEntities.length > 0 ? (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      onClick={() => {
                        setSelectedLoreEntity(null)
                        setIsCodexModalOpen(true)
                      }}
                      className="flex-1 h-8 inline-flex items-center justify-center rounded-lg border border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--accent-contrast)] hover:opacity-90 px-3 text-xs font-mono font-medium shadow-xs select-none whitespace-nowrap cursor-pointer transition-all"
                      title="View Codex & Characters"
                    >
                      <span>Characters</span>
                    </motion.button>
                  ) : (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      onClick={() => setIsAuthorLoreModalOpen(true)}
                      className="flex-1 h-8 inline-flex items-center justify-center rounded-lg border border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--accent-contrast)] hover:opacity-90 px-3 text-xs font-mono font-medium shadow-xs select-none whitespace-nowrap cursor-pointer transition-all"
                      title="Add Characters"
                    >
                      <span>+ Characters</span>
                    </motion.button>
                  )}
                </>
              )}

              {/* Action Buttons: When Characters button is present, render as compact right-aligned icons. When absent, expand across full available space. */}
              <div className={`flex items-center gap-1.5 ${hasCharactersButton ? 'shrink-0' : 'w-full'}`}>
                {/* Heart Button */}
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  onClick={handleToggleWorkHeart}
                  className={`h-8 inline-flex items-center justify-center rounded-lg border transition-all cursor-pointer select-none ${
                    hasCharactersButton ? 'w-8 shrink-0' : 'flex-1 gap-1.5 px-2'
                  } ${
                    workHearted
                      ? 'border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--accent-contrast)] shadow-xs'
                      : 'border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:border-[var(--ink-primary)]'
                  }`}
                  title={workHearted ? 'Remove heart from story' : `Heart this story (${formatHeartCount(workHeartCount, true)})`}
                >
                  <motion.div
                    animate={isHeartBouncing ? { scale: [1, 1.35, 0.9, 1.15, 1] } : { scale: 1 }}
                    transition={{ duration: 0.4 }}
                  >
                    <Heart className={`h-4 w-4 ${workHearted ? 'fill-current' : ''}`} />
                  </motion.div>
                  {!hasCharactersButton && (
                    <span className="text-xs font-mono font-medium truncate">
                      {formatHeartCount(workHeartCount, true)}
                    </span>
                  )}
                </motion.button>

                {/* Save Button */}
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  onClick={handleToggleSave}
                  className={`h-8 inline-flex items-center justify-center rounded-lg border transition-all cursor-pointer select-none ${
                    hasCharactersButton ? 'w-8 shrink-0' : 'flex-1 gap-1.5 px-2'
                  } ${
                    saved
                      ? 'border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--accent-contrast)] shadow-xs'
                      : 'border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:border-[var(--ink-primary)]'
                  }`}
                  title={saved ? 'In Library' : 'Save to Library'}
                >
                  <Bookmark className={`h-4 w-4 ${saved ? 'fill-current' : ''}`} />
                  {!hasCharactersButton && (
                    <span className="text-xs font-mono font-medium truncate">
                      {saved ? 'Saved' : 'Save'}
                    </span>
                  )}
                </motion.button>

                {/* Share Button */}
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  onClick={handleShare}
                  className={`h-8 inline-flex items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--ink-primary)] transition-all cursor-pointer select-none ${
                    hasCharactersButton ? 'w-8 shrink-0' : 'flex-1 gap-1.5 px-2'
                  }`}
                  title="Share Story"
                >
                  <Share2 className="h-4 w-4" />
                  {!hasCharactersButton && (
                    <span className="text-xs font-mono font-medium truncate">
                      Share
                    </span>
                  )}
                </motion.button>
              </div>
            </div>
          </div>
        </div>

        {/* Narrative & Metadata Column */}
        <div className="md:col-span-8 lg:col-span-8 space-y-6">
          
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[var(--ink-muted)]">
              <Link
                to="/category/$slug"
                params={{ slug: categorySlug }}
                preload="intent"
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 uppercase tracking-wider text-inherit no-underline hover:border-[var(--ink-primary)]"
              >
                {work.category || 'Novels'}
              </Link>
              <span>•</span>
              <Link
                to="/genre/$slug"
                params={{ slug: genreSlug }}
                preload="intent"
                className="text-inherit no-underline hover:underline"
              >
                {work.genre || 'Literary Fiction'}
              </Link>
              <span>•</span>
              <span>{work.language || 'English'}</span>
              {work.isMature && (
                <span className="rounded bg-stone-200 dark:bg-stone-800 px-1.5 py-0.5 text-[9px] uppercase font-bold text-stone-700 dark:text-stone-300">
                  Mature 18+
                </span>
              )}
              {work.new_chapters_this_week && (
                <span className="rounded bg-indigo-500/15 border border-indigo-500/30 text-indigo-700 dark:text-indigo-400 px-2 py-0.5 text-[10px] font-mono font-medium tracking-wide">
                  ✦ New Chapters This Week
                </span>
              )}
              {work.new_this_week && (
                <span className="rounded bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-400 px-2 py-0.5 text-[10px] font-mono font-medium tracking-wide">
                  ✦ New This Week
                </span>
              )}
              {isSelf && (work as any).contestEntry && (
                <Link
                  to="/writing-contests"
                  className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-300 px-2.5 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wide no-underline hover:bg-amber-500/25 transition"
                >
                  <Trophy className="h-3 w-3" />
                  <span>Your Contest Entry</span>
                </Link>
              )}
            </div>

            <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-semibold text-[var(--ink-primary)] leading-tight">
              {work.title}
            </h1>
            {work.subtitle && (
              <p className="font-serif text-lg text-[var(--ink-muted)] italic">
                {work.subtitle}
              </p>
            )}
          </div>

          {/* Author Capsule & Social Engagement Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 py-3 border-y border-[var(--border-subtle)]">
            {/* Left: Author Avatar, Name, Follow Button & Handle */}
            <div className="flex items-center gap-3">
              <Link
                to="/author/$authorId"
                params={{ authorId: authorSlug }}
                className="shrink-0 group cursor-pointer focus:outline-none"
                title="View Author Profile"
                aria-label="View Author Profile"
              >
                <img
                  src={authorDisplayAvatar}
                  alt={authorDisplayName}
                  loading="lazy"
                  decoding="async"
                  className="h-10 w-10 rounded-full object-cover grayscale border border-[var(--border-strong)] group-hover:border-[var(--ink-primary)] transition-all"
                />
              </Link>

              <div>
                <div className="flex items-center gap-2">
                  <Link
                    to="/author/$authorId"
                    params={{ authorId: authorSlug }}
                    className="text-inherit no-underline group text-left cursor-pointer focus:outline-none"
                    title="View Author Profile"
                    aria-label="View Author Profile"
                  >
                    <p className="text-sm font-semibold text-[var(--ink-primary)] group-hover:underline">
                      {authorDisplayName}
                    </p>
                  </Link>

                  {/* Follow Button: Compact & Right Next to Author Name */}
                  {!isSelf && (
                    <button
                      type="button"
                      onClick={() => toggleFollowAuthor(authorId)}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium font-mono transition-all cursor-pointer ${
                        followed
                          ? 'border border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]'
                          : 'border border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--accent-contrast)] hover:opacity-90'
                      }`}
                      title={followed ? 'Following Author' : 'Follow Author'}
                    >
                      {followed ? (
                        <>
                          <UserCheck className="h-3 w-3" />
                          <span>Following</span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="h-3 w-3" />
                          <span>Follow</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {(isSelf || showAuthorUsername) && (
                  <Link
                    to="/author/$authorId"
                    params={{ authorId: authorSlug }}
                    className="text-xs font-mono text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer text-left block"
                    title="View Author Profile"
                  >
                    @{authorHandle}
                  </Link>
                )}
              </div>
            </div>

            {/* Right: Characters, Hearts, Save, and Share Action Buttons (Desktop only - mobile shown below CTA) */}
            <div className="hidden sm:flex items-center gap-2">
              {/* Codex & Character Profiles Button */}
              {loreEntities.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedLoreEntity(null)
                    setIsCodexModalOpen(true)
                  }}
                  className="inline-flex items-center justify-center rounded-lg border border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--accent-contrast)] hover:opacity-90 px-3 py-1.5 text-xs font-mono font-medium transition-all cursor-pointer shadow-xs whitespace-nowrap select-none"
                  title="View Codex & Character Profiles"
                >
                  <span className="hidden lg:inline">Codex & Characters</span>
                  <span className="lg:hidden">Characters</span>
                </button>
              )}

              {(isAuthor || isSelf) && loreEntities.length === 0 && (
                <button
                  type="button"
                  onClick={() => setIsAuthorLoreModalOpen(true)}
                  className="inline-flex items-center justify-center rounded-lg border border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--accent-contrast)] hover:opacity-90 px-3 py-1.5 text-xs font-mono font-medium transition-all cursor-pointer shadow-xs whitespace-nowrap select-none"
                  title="Define Story Codex & Characters"
                >
                  <span className="hidden lg:inline">+ Add Codex</span>
                  <span className="lg:hidden">+ Characters</span>
                </button>
              )}

              {/* Heart Story Button */}
              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={handleToggleWorkHeart}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-mono font-medium transition-all cursor-pointer border select-none ${
                  workHearted
                    ? 'border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--accent-contrast)] shadow-xs'
                    : 'border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:border-[var(--ink-primary)]'
                }`}
                title={workHearted ? 'Remove heart from story' : 'Heart this story'}
              >
                <motion.div
                  animate={isHeartBouncing ? { scale: [1, 1.35, 0.9, 1.15, 1] } : { scale: 1 }}
                  transition={{ duration: 0.4 }}
                >
                  <Heart className={`h-3.5 w-3.5 ${workHearted ? 'fill-current' : ''}`} />
                </motion.div>
                <span>{formatHeartCount(workHeartCount, true)}</span>
              </motion.button>

              {/* Save Work Button */}
              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={handleToggleSave}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-mono font-medium transition-all cursor-pointer border select-none ${
                  saved
                    ? 'border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--accent-contrast)] shadow-xs'
                    : 'border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:border-[var(--ink-primary)]'
                }`}
                title={saved ? 'In Library' : 'Save to Library'}
              >
                <Bookmark className={`h-3.5 w-3.5 ${saved ? 'fill-current' : ''}`} />
                <span>{saved ? 'Saved' : 'Save'}</span>
              </motion.button>

              {/* Share Button */}
              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={handleShare}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-mono font-medium border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--ink-primary)] transition-all cursor-pointer select-none"
                title="Share Story"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Share</span>
              </motion.button>
            </div>
          </div>

          {/* Author-Only Promotion Strip (cleanly separated from Heart/Save/Share row) */}
          {isSelf && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 flex items-center justify-between gap-3">
              <span className="text-[11px] sm:text-xs text-[var(--ink-muted)] truncate">
                Promote this story on Home (Trending or Bingeable)
              </span>
              <button
                type="button"
                onClick={() => setIsPromoteModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-mono font-semibold border border-[var(--border-strong)] bg-[var(--bg-subtle)] hover:border-[var(--ink-primary)] text-[var(--ink-primary)] transition-colors cursor-pointer shrink-0"
              >
                <Megaphone className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                <span>Promote</span>
              </button>
            </div>
          )}

          {/* Author-Only Contest Participation Banner (Compact, strictly hidden from public readers/other authors) */}
          {isSelf && (work as any).contestEntry && (
            <CompactContestBanner
              storyTitle={work.title}
              workSlugOrId={getWorkSlug(work)}
              manageWorkId={work.id}
              likeCount={workHeartCount}
            />
          )}

          {/* Full Synopsis */}
          <div className="space-y-2">
            <h3 className="font-mono text-xs uppercase tracking-wider text-[var(--ink-muted)] font-semibold">
              Synopsis
            </h3>
            <div className="max-h-[260px] overflow-y-auto pr-2 overscroll-contain">
              <FormattedSynopsis
                text={work.fullDescription || work.synopsis || (work as any).description || ''}
                className="space-y-2.5"
                paragraphClassName="text-sm leading-relaxed text-[var(--ink-secondary)] font-sans"
              />
            </div>
          </div>

          {/* Tags / Tropes Discovery (Clicks disabled for now while catalog is small; /tag/$slug routes & slugs preserved) */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {workTags.map((tag) => (
              <Link
                key={tag}
                to="/tag/$slug"
                params={{ slug: slugify(tag) }}
                aria-disabled="true"
                tabIndex={-1}
                onClick={(e) => e.preventDefault()}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-mono text-[var(--ink-muted)] no-underline inline-flex items-center gap-1 pointer-events-none select-none"
                title={`#${tag}`}
              >
                <Tag className="w-2.5 h-2.5 opacity-50" />
                <span>#{tag}</span>
              </Link>
            ))}
          </div>

          {/* Reading Statistics Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-t border-[var(--border-subtle)] font-mono text-center">
            <div title={`${formatViewCount(work.totalReads, false)} Total Views (Reads)`}>
              <p className="text-lg font-semibold text-[var(--ink-primary)]">{formatViewCount(work.totalReads, true)}</p>
              <p className="text-[10px] text-[var(--ink-muted)] uppercase tracking-wider">Views</p>
            </div>
            <div title={`${(Number(workSaveCount) || 0).toLocaleString()} Saves`}>
              <p className="text-lg font-semibold text-[var(--ink-primary)]">{formatViewCount(workSaveCount, true)}</p>
              <p className="text-[10px] text-[var(--ink-muted)] uppercase tracking-wider flex items-center justify-center gap-1">
                <span>Library Saves</span>
                {adminToken && (
                  <button
                    type="button"
                    onClick={() => setShowAdminSavesModal(true)}
                    className="text-[9px] font-mono text-[var(--ink-primary)] font-bold underline hover:opacity-75 cursor-pointer ml-0.5"
                    title="Admin: Adjust Library Saves"
                  >
                    (Adjust)
                  </button>
                )}
              </p>
            </div>
            <div>
              <p className="text-lg font-semibold text-[var(--ink-primary)]">{chaptersList.length || work.publishedChaptersCount || work.chaptersCount || 0}</p>
              <p className="text-[10px] text-[var(--ink-muted)] uppercase tracking-wider">Chapters</p>
            </div>
            <div title={`${formatHeartCount(workHeartCount, false)} Total Likes (Hearts)`}>
              <p className="text-lg font-semibold text-[var(--ink-primary)] flex items-center justify-center gap-1.5">
                <Heart className="h-3.5 w-3.5 fill-current text-[var(--ink-primary)]" />
                {formatHeartCount(workHeartCount, true)}
              </p>
              <p className="text-[10px] text-[var(--ink-muted)] uppercase tracking-wider flex items-center justify-center gap-1">
                <span>Likes</span>
                {adminToken && (
                  <button
                    type="button"
                    onClick={() => setShowAdminHeartsModal(true)}
                    className="text-[9px] font-mono text-[var(--ink-primary)] font-bold underline hover:opacity-75 cursor-pointer ml-0.5"
                    title="Admin: Adjust Hearts"
                  >
                    (Adjust)
                  </button>
                )}
              </p>
            </div>
          </div>

          {/* Private Creator Metrics Indicator (Strictly visible to the author & admin) */}
          {(isAuthor || isSelf || adminToken) && (
            <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-muted)]">
              <span className="flex items-center gap-1.5">
                <Eye className="h-3.5 w-3.5 text-[var(--ink-faint)]" />
                <span className="font-semibold text-[var(--ink-primary)]">
                  {workImpressionCount.toLocaleString()}
                </span>
                <span>impressions</span>
              </span>
              <span className="flex items-center gap-2 text-[10px] text-[var(--ink-faint)] uppercase tracking-wider">
                <Link
                  to="/story-metrics-guide"
                  className="underline hover:text-[var(--ink-primary)] transition-colors normal-case tracking-normal"
                  title="Learn the difference between Likes, Views, and Impressions on HatchPen"
                >
                  How metrics work
                </Link>
                <span>•</span>
                <span>Private to Author & Admin</span>
              </span>
            </div>
          )}

        </div>
      </div>

      {/* CHAPTER INDEX LIST */}
      <section className="py-12" style={{ contentVisibility: 'auto', containIntrinsicSize: '600px' }}>
        <div className="mb-6 pb-4 border-b border-[var(--border-subtle)]">
          <h2 className="font-serif text-2xl font-semibold text-[var(--ink-primary)]">
            Table of Contents
          </h2>
          <p className="text-xs text-[var(--ink-muted)] mt-0.5">
            {chaptersList.length} of {work.publishedChaptersCount} published chapters in this edition
          </p>
        </div>

        {chaptersList.length === 0 ? (
          <div className="text-center py-12 border border-dashed border-[var(--border-subtle)] rounded-lg">
            <p className="text-xs font-mono text-[var(--ink-muted)]">No published chapters yet in this edition.</p>
          </div>
        ) : (
          <CardAccordion
            defaultOpenId={resumeChapterId}
            items={chaptersList.map((chapter) => {
            const isRead = progress && progress.chapterNumber > chapter.number
            const isCurrent = progress && progress.chapterId === chapter.id
            const isDraft = chapter.status === 'draft'
            const badgeLabel = isDraft
              ? 'Draft (Unpublished)'
              : chapter.isNew
              ? 'New'
              : chapter.isUpdated
              ? 'Updated'
              : isCurrent
              ? (
                <>
                  <span className="sm:hidden">Resume</span>
                  <span className="hidden sm:inline">Resume Here</span>
                </>
              )
              : isRead
              ? 'Read'
              : undefined

            return {
              id: chapter.id,
              title: `${String(chapter.number).padStart(2, '0')}. ${chapter.title || 'Chapter ' + chapter.number}`,
              subtitle: chapter.subtitle 
                ? `${chapter.subtitle} • ${chapter.readTimeMinutes || 1} min read • ${(chapter.wordCount || 0).toLocaleString()} words`
                : `${chapter.readTimeMinutes || 1} min read • ${(chapter.wordCount || 0).toLocaleString()} words`,
              badge: badgeLabel,
              content: (
                <div className="space-y-3 pt-2">
                  <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                    {chapter.excerpt || getCleanChapterSnippet(chapter.content || '', 220)}
                  </p>
                  <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)]/50">
                    <div className="flex items-center gap-2 font-mono text-[11px] text-[var(--ink-muted)] whitespace-nowrap">
                      <span className="flex items-center gap-1 shrink-0">
                        <Clock className="h-3 w-3 shrink-0" />
                        {chapter.readTimeMinutes || 1} min read
                      </span>
                      <span className="shrink-0">•</span>
                      <span className="shrink-0">{(chapter.wordCount || 0).toLocaleString()} words</span>
                      {/* {chapter.publishedAt && (
                        <>
                          <span className="hidden sm:inline shrink-0">•</span>
                          <span className="hidden sm:inline shrink-0">Published {chapter.publishedAt}</span>
                        </>
                      )} */}
                    </div>

                    <Link
                      to="/read/$workId/$chapterId"
                      params={{ workId: canonicalSlug, chapterId: chapter.id }}
                      preload="intent"
                      className="no-underline w-full sm:w-auto"
                    >
                      <Button size="sm" variant="primary" className="w-full sm:w-auto justify-center" rightIcon={<ArrowRight className="h-3.5 w-3.5" />}>
                        {isCurrent ? 'Continue Reading' : 'Read Chapter'}
                      </Button>
                    </Link>
                  </div>
                </div>
              ),
            }
          })}
        />
        )}
      </section>

      {/* READER REFLECTIONS ON MANUSCRIPT */}
      <section id="comments-section" className="py-8 scroll-mt-20">
        <CommentsSection
          workId={work.id}
          workAuthorId={work.author?.id}
          workAuthorHandle={work.author?.handle}
          title="Manuscript Reflections"
          subtitle="Community reviews, critique, and literary discourse on this complete work"
        />
      </section>

      {/* MORE BY THIS AUTHOR SECTION (Internal Link Equity) */}
      {moreByAuthor.length > 0 && (
        <section className="py-8 sm:py-10 border-t border-[var(--border-subtle)] scroll-mt-20">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="font-serif text-xl sm:text-2xl font-bold text-[var(--ink-primary)]">
                More by {authorDisplayName}
              </h2>
              <p className="text-xs text-[var(--ink-secondary)] mt-1">
                Explore other published manuscripts from this author
              </p>
            </div>
            {authorSlug && (
              <Link
                to="/author/$authorId"
                params={{ authorId: authorSlug }}
                className="text-xs font-mono font-medium text-[var(--ink-primary)] hover:underline inline-flex items-center gap-1 shrink-0"
              >
                <span>View Author Profile</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
            {moreByAuthor.map((relatedWork) => (
              <WorkCard key={relatedWork.id} work={relatedWork} layout="portrait" />
            ))}
          </div>
        </section>
      )}

      {/* SIMILAR STORIES IN GENRE (Crawl Depth & Engagement) */}
      {relatedInGenre.length > 0 && (
        <section className="py-8 sm:py-10 border-t border-[var(--border-subtle)] scroll-mt-20">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="font-serif text-xl sm:text-2xl font-bold text-[var(--ink-primary)]">
                Explore {work.genre}
              </h2>
              <p className="text-xs text-[var(--ink-secondary)] mt-1">
                Readers who enjoyed this manuscript also read
              </p>
            </div>
            {genreSlug && (
              <Link
                to="/genre/$slug"
                params={{ slug: genreSlug }}
                className="text-xs font-mono font-medium text-[var(--ink-primary)] hover:underline inline-flex items-center gap-1 shrink-0"
              >
                <span>All {work.genre} Stories</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
            {relatedInGenre.map((genreWork) => (
              <WorkCard key={genreWork.id} work={genreWork} layout="portrait" />
            ))}
          </div>
        </section>
      )}

      {/* ADMIN HEARTS ADJUSTMENT MODAL */}
      {showAdminHeartsModal && work && (
        <HeartsBreakdownModal
          isOpen={showAdminHeartsModal}
          onClose={() => setShowAdminHeartsModal(false)}
          work={work}
          adminToken={adminToken}
          allowAdminAdjust={true}
          onHeartsUpdated={(newTotal) => {
            setWorkHeartCount(newTotal)
            showToast(`Story hearts updated to ${newTotal.toLocaleString()}!`)
          }}
        />
      )}

      {/* ADMIN SAVES ADJUSTMENT MODAL */}
      {showAdminSavesModal && work && (
        <SavesAdjustmentModal
          isOpen={showAdminSavesModal}
          onClose={() => setShowAdminSavesModal(false)}
          work={work}
          adminToken={adminToken}
          onSavesUpdated={(newTotal) => {
            setWorkSaveCount(newTotal)
            showToast(`Story library saves updated to ${newTotal.toLocaleString()}!`)
          }}
        />
      )}

      {/* AUTHOR PROFILE POPUP / MOBILE BOTTOM SHEET DRAWER */}
      {work?.author && (
        <AuthorProfileModal
          isOpen={authorModalOpen}
          onClose={() => setAuthorModalOpen(false)}
          author={work.author}
        />
      )}

      {/* SHARE STORY MODAL */}
      {work && (
        <ShareStoryModal
          isOpen={isShareModalOpen}
          onClose={() => setIsShareModalOpen(false)}
          title={work.title}
          authorName={authorDisplayName}
          url={typeof window !== 'undefined' ? window.location.href : `https://hatchpen.com/works/${canonicalSlug}`}
          cover={work.cover}
        />
      )}

      {/* STORY CODEX & CHARACTER PROFILES MODAL */}
      {isCodexModalOpen && (
        <Modal
          isOpen={isCodexModalOpen}
          onClose={handleCloseCodexModal}
          size="md"
          className="h-[560px] max-h-[90vh] flex flex-col"
          bodyClassName="flex-1 min-h-0 flex flex-col overflow-hidden p-4"
          title={selectedLoreEntity ? selectedLoreEntity.name : "Story Codex & Characters"}
          description={
            selectedLoreEntity
              ? `${selectedLoreEntity.entityType || 'Lore'} Profile • ${work.title}`
              : `Explore world lore and character profiles for ${work.title}`
          }
          footer={
            <div className="flex items-center justify-between w-full">
              <div className="text-xs font-mono text-[var(--ink-muted)]">
                {selectedLoreEntity ? (
                  'Codex Profile'
                ) : (
                  `${filteredLoreEntities.length} of ${loreEntities.length} entries shown`
                )}
              </div>
              <div className="flex items-center gap-2">
                {selectedLoreEntity && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setSelectedLoreEntity(null)}
                  >
                    ← Back to Codex
                  </Button>
                )}
                {(isAuthor || isSelf) && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setIsCodexModalOpen(false)
                      setIsAuthorLoreModalOpen(true)
                    }}
                  >
                    <Edit3 className="w-3.5 h-3.5 mr-1" />
                    Manage in Studio
                  </Button>
                )}
                <Button size="sm" variant="primary" onClick={handleCloseCodexModal}>
                  Done
                </Button>
              </div>
            </div>
          }
        >
          {selectedLoreEntity ? (
            /* DRILL-DOWN: ENTITY DETAIL VIEW */
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              {/* Back navigation & Type header */}
              <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)] shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedLoreEntity(null)}
                  className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
                >
                  <ArrowRight className="w-3 h-3 rotate-180" />
                  <span>Back to all entries</span>
                </button>
                <span className="rounded-full bg-black text-white dark:bg-white dark:text-black px-2.5 py-0.5 text-[10px] font-mono font-medium uppercase tracking-wider shrink-0 select-none">
                  {selectedLoreEntity.entityType || 'LORE'}
                </span>
              </div>

              {/* Scrollable Detail Body */}
              <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pt-3 pr-1 overscroll-contain">
                {/* Full Bio / Lore Description */}
                <div className="p-3.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
                  <h4 className="text-[11px] font-mono uppercase tracking-wider text-[var(--ink-muted)] font-semibold mb-1.5">
                    Description & Notes
                  </h4>
                  <p className="text-sm leading-relaxed text-[var(--ink-primary)] font-serif whitespace-pre-line select-text">
                    {selectedLoreEntity.description || 'No detailed background notes provided for this entity yet.'}
                  </p>
                </div>

                {/* Chapters where this entity appears */}
                {chaptersMentioningSelectedEntity.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <h4 className="text-[11px] font-mono uppercase tracking-wider text-[var(--ink-muted)] font-semibold">
                      Featured in Chapters ({chaptersMentioningSelectedEntity.length})
                    </h4>
                    <div className="space-y-1.5">
                      {chaptersMentioningSelectedEntity.map((ch: any) => (
                        <Link
                          key={ch.id}
                          to="/read/$workId/$chapterId"
                          params={{ workId: canonicalSlug, chapterId: ch.id }}
                          onClick={handleCloseCodexModal}
                          className="flex items-center justify-between p-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] text-inherit no-underline transition-all group"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <BookOpen className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
                            <span className="text-xs font-medium text-[var(--ink-primary)] truncate group-hover:underline">
                              Ch. {ch.number}: {ch.title || `Chapter ${ch.number}`}
                            </span>
                          </div>
                          <span className="text-[11px] font-mono text-[var(--ink-muted)] group-hover:text-[var(--ink-primary)] shrink-0 flex items-center gap-1">
                            <span>Read</span>
                            <ArrowRight className="w-3 h-3" />
                          </span>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* LIST VIEW: TABS, SEARCH, AND COMPACT LISTING */
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              {/* Header Controls: AnimatedTabs & Improved Search Field */}
              <div className="shrink-0 space-y-2.5 pb-3 border-b border-[var(--border-subtle)]">
                {loreTabOptions.length > 1 && (
                  <div className="overflow-x-auto no-scrollbar">
                    <AnimatedTabs
                      id="codex-modal-tabs"
                      tabs={loreTabOptions}
                      activeId={loreFilterType}
                      onChange={setLoreFilterType}
                      variant="pill"
                      size="xs"
                      className="shrink-0"
                    />
                  </div>
                )}

                {/* Improved Sleek Search Bar */}
                <div className="relative w-full">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Search by name or keyword..."
                    value={loreSearchQuery}
                    onChange={(e) => setLoreSearchQuery(e.target.value)}
                    className="w-full h-8 pl-8.5 pr-8 text-xs rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 hover:bg-[var(--bg-surface)] focus:bg-[var(--bg-surface)] text-[var(--ink-primary)] placeholder-[var(--ink-muted)] focus:outline-none focus:border-[var(--ink-primary)] transition-all font-sans"
                  />
                  {loreSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setLoreSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] p-0.5 rounded cursor-pointer transition-colors"
                      title="Clear search"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              {/* Scrollable Compact Vertical Listing */}
              <div className="flex-1 min-h-0 overflow-y-auto pt-2.5 pr-1 overscroll-contain">
                {filteredLoreEntities.length === 0 ? (
                  <div className="py-12 text-center border border-dashed border-[var(--border-subtle)] rounded-xl">
                    <p className="text-xs font-mono text-[var(--ink-muted)]">No entities found matching your filter</p>
                    {(loreSearchQuery || loreFilterType !== 'all') && (
                      <button
                        type="button"
                        onClick={() => {
                          setLoreFilterType('all')
                          setLoreSearchQuery('')
                        }}
                        className="mt-2 text-xs font-mono text-[var(--ink-primary)] underline hover:opacity-80 cursor-pointer"
                      >
                        Reset filters
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {filteredLoreEntities.map((entity) => (
                      <div
                        key={entity.id || entity.name}
                        onClick={() => setSelectedLoreEntity(entity)}
                        className="py-2 px-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] hover:border-[var(--ink-primary)] transition-all cursor-pointer group text-left"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <h4 className="font-serif font-medium text-sm text-[var(--ink-primary)] group-hover:underline truncate">
                            {entity.name}
                          </h4>
                          <span className="rounded-full bg-black text-white dark:bg-white dark:text-black px-2.5 py-0.5 text-[10px] font-mono font-medium uppercase tracking-wider shrink-0 select-none">
                            {entity.entityType || 'LORE'}
                          </span>
                        </div>

                        {entity.description && (
                          <p className="mt-1 text-xs text-[var(--ink-secondary)] line-clamp-1 leading-relaxed font-sans">
                            {entity.description}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </Modal>
      )}

      {/* AUTHOR STUDIO LORE MODAL */}
      {isAuthorLoreModalOpen && work && (
        <StoryLoreModal
          isOpen={isAuthorLoreModalOpen}
          onClose={() => {
            setIsAuthorLoreModalOpen(false)
            refreshLore()
          }}
          workId={work.id}
          initialTab="bible"
        />
      )}

      {isSelf && work && (
        <PromoteStoryModal
          isOpen={isPromoteModalOpen}
          onClose={() => setIsPromoteModalOpen(false)}
          work={work}
          onStoryPublished={async () => {
            work.publicationStatus = 'Published'
            ;(work as any).publication_status = 'published'
            work.visibility = 'Public'
            clearClientStoryCache(work.id)
            if (work.slug) clearClientStoryCache(work.slug)
            showToast('Story and all chapters published! Choose a boost package.')
          }}
        />
      )}

    </div>
  )
}
