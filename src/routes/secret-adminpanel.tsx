import { createFileRoute, Link } from '@tanstack/react-router'
import { useState, useEffect, useMemo } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { useUser } from '@clerk/react'
import { useApp } from '../context/AppContext'
import {
  adminLoginServerFn,
  verifyAdminSessionServerFn,
  getAdminUsersServerFn,
  getAdminWorksServerFn,
  getAdminWorkActsAnalyticsServerFn,
  purgeUserServerFn,
  adminPostWorkServerFn,
  adminPostChapterServerFn,
  adminUpdateUserProfileServerFn,
  adminSendEmailServerFn,
  adminUpdateWorkCoverServerFn,
  adminToggleWorkTrendingServerFn,
  adminToggleWorkHatchpenHitServerFn,
  adminReassignWorkServerFn,
  type AdminUser,
  type AdminDashboardData,
  type AdminWorkRow,
  type WorkActAnalytics,
  type AdminSendEmailInput,
  type AdminReassignWorkPayload,
} from '../server/admin'
import {
  adminGetInspectletSettingsServerFn,
  adminToggleInspectletExclusionServerFn,
  adminUpdateInspectletConfigServerFn,
  type InspectletAdminSettings,
} from '../server/inspectlet'
import {
  submitCatalogToIndexNowServerFn,
  getIndexNowAdminStatusServerFn,
  triggerIndexingPingServerFn,
} from '../server/indexing'
import {
  getAdminContestOverviewServerFn,
  saveAdminContestConfigServerFn,
} from '../server/contests'
import {
  adminListCompanyAccessRequestsServerFn,
  adminReviewCompanyAccessRequestServerFn,
  type AdminCompanyAccessRequestRow,
} from '../server/companyAccess'
import { isLocalhostEnvironment } from '../components/InspectletTracker'
import { Badge, Button, Modal } from '../design-system'
import { UnisexAvatar } from '../components/UnisexAvatar'
import { HeartsBreakdownModal } from '../components/HeartsBreakdownModal'
import { SavesAdjustmentModal } from '../components/SavesAdjustmentModal'
import { ImpressionsAdjustmentModal } from '../components/ImpressionsAdjustmentModal'
import { AdminWorkDetailsModal } from '../components/AdminWorkDetailsModal'
import { CloudinaryImageUpload } from '../components/CloudinaryImageUpload'
import { formatAdminDateTime, formatRelativeTimeShort } from '../lib/adminWorkHelpers'
import {
  ShieldAlert,
  Trash2,
  Users,
  BookOpen,
  Bookmark,
  Clock,
  Search,
  RefreshCw,
  AlertTriangle,
  Copy,
  Check,
  Database,
  KeyRound,
  LogOut,
  Lock,
  Eye,
  EyeOff,
  ShieldCheck,
  Plus,
  FileText,
  User,
  X,
  Sparkles,
  CheckCircle2,
  Edit,
  Heart,
  Sliders,
  TrendingUp,
  Globe,
  Mail,
  Send,
  Inbox,
  AtSign,
  HelpCircle,
  Info,
  Camera,
  ExternalLink,
  AlertCircle,
  Video,
  VideoOff,
  UserCheck,
  ArrowRight,
  Radio,
  Zap,
  Trophy,
  Flame,
  Building2,
  FileSearch,
  BarChart3,
  Edit3,
} from 'lucide-react'

import { generateMeta } from '../lib/seo'
import { formatHeartCount, formatRelativeTimestamp } from '../lib/utils'

export const Route = createFileRoute('/secret-adminpanel')({
  head: () =>
    generateMeta({
      title: 'Restricted Administration',
      noindex: true,
    }),
  component: SecretAdminPanelPage,
})

const ADMIN_TOKEN_KEY = 'hatchpen_admin_session_token'
const LEGACY_ADMIN_TOKEN_KEY = 'tellnest_admin_session_token'

import { CATEGORIES, GENRES, AUTHORS } from '../data/mockData'
import type { Work, Author } from '../data/mockData'

const PRESET_MOCK_AVATARS = [
  { label: 'Elena (Noir)', url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80' },
  { label: 'Marcus (Sci-Fi)', url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80' },
  { label: 'Alistair (Scholar)', url: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=400&q=80' },
  { label: 'Maya (Poet)', url: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=400&q=80' },
]

const PRESET_WORK_COVERS = [
  { label: 'Perimeter Architecture', url: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=800&q=80' },
  { label: 'Monochrome Coast', url: 'https://images.unsplash.com/photo-1509316975850-ff9c5deb0cd9?auto=format&fit=crop&w=800&q=80' },
  { label: 'Atmospheric Fog', url: 'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=800&q=80' },
  { label: 'Cosmic Static', url: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=800&q=80' },
]

function SecretAdminPanelPage() {
  const { user: currentClerkUser } = useUser()
  const { allWorks, writerWorks, savedWorkIds, readingProgress: localReadingProgress, showToast, addAdminPostedWork, addAdminPostedChapter, reloadWorksFromDb, updateWork, categories, genres } = useApp()

  // Authentication State
  const [adminToken, setAdminToken] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return (
        sessionStorage.getItem(ADMIN_TOKEN_KEY) ||
        localStorage.getItem(ADMIN_TOKEN_KEY) ||
        sessionStorage.getItem(LEGACY_ADMIN_TOKEN_KEY) ||
        localStorage.getItem(LEGACY_ADMIN_TOKEN_KEY)
      )
    }
    return null
  })
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false)
  const [isVerifyingSession, setIsVerifyingSession] = useState<boolean>(true)

  // Login Form State
  const [passkeyInput, setPasskeyInput] = useState('')
  const [showPasskey, setShowPasskey] = useState(false)
  const [isLoggingIn, setIsLoggingIn] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)

  // Dashboard Navigation & Data State
  const [activeAdminSection, setActiveAdminSection] = useState<'works' | 'users' | 'mailer' | 'inspectlet' | 'indexing' | 'contests' | 'company-requests'>('works')
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  // Company Access Requests State
  const [companyRequests, setCompanyRequests] = useState<AdminCompanyAccessRequestRow[]>([])
  const [loadingCompanyRequests, setLoadingCompanyRequests] = useState(false)
  const [reviewingCompanyReqId, setReviewingCompanyReqId] = useState<string | null>(null)

  // IndexNow & Real-Time Search Engine Indexing State
  const [indexNowStatus, setIndexNowStatus] = useState<{
    key: string
    verificationUrl: string
    isKeyAccessible: boolean
    participatingEngines: string[]
    totalIndexedUrlsInSitemap: number
    sampleUrls: string[]
  } | null>(null)
  const [isLoadingIndexNow, setIsLoadingIndexNow] = useState(false)
  const [isSubmittingCatalogIndexNow, setIsSubmittingCatalogIndexNow] = useState(false)
  const [indexNowSubmitResult, setIndexNowSubmitResult] = useState<{
    success: boolean
    totalUrls: number
    message?: string
    results?: any
  } | null>(null)
  const [customPingUrlInput, setCustomPingUrlInput] = useState('')
  const [isPingingCustomUrl, setIsPingingCustomUrl] = useState(false)
  const [customPingResult, setCustomPingResult] = useState<{ success: boolean; message: string } | null>(null)
  const [dashboardData, setDashboardData] = useState<AdminDashboardData | null>(null)
  const [inspectletSettings, setInspectletSettings] = useState<InspectletAdminSettings | null>(null)
  const [isInspectletLoading, setIsInspectletLoading] = useState(false)
  const [manualExclusionInput, setManualExclusionInput] = useState('')
  const [manualExclusionReason, setManualExclusionReason] = useState('')
  const [inspectletWidInput, setInspectletWidInput] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [activeFilter, setActiveFilter] = useState<'all' | 'online' | 'today' | 'this_week' | 'real' | 'mock' | 'authors' | 'readers' | 'saved'>('all')
  const [activeTabByUser, setActiveTabByUser] = useState<Record<string, 'works' | 'reading' | 'interests'>>({})
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [selectedWorkForHearts, setSelectedWorkForHearts] = useState<any | null>(null)
  const [selectedWorkForSaves, setSelectedWorkForSaves] = useState<any | null>(null)
  const [selectedWorkForImpressions, setSelectedWorkForImpressions] = useState<any | null>(null)
  const [selectedWorkForDetails, setSelectedWorkForDetails] = useState<AdminWorkRow | null>(null)

  // Contests Administration State
  const [adminContestData, setAdminContestData] = useState<{
    contest: any
    entries: any[]
    activeEntriesCount?: number
    totalEntriesCount?: number
    boostCount?: number
    totalContestants?: number
  } | null>(null)
  const [isLoadingContest, setIsLoadingContest] = useState(false)
  const [isSavingContest, setIsSavingContest] = useState(false)
  const [contestTitleInput, setContestTitleInput] = useState('')
  const [contestThemeInput, setContestThemeInput] = useState('')
  const [contestGenreInput, setContestGenreInput] = useState('All Genres')
  const [contestCategoryInput, setContestCategoryInput] = useState('all')
  const [contestPrizeInput, setContestPrizeInput] = useState('2000')
  const [contestBoostInput, setContestBoostInput] = useState('0')
  const [contestRulesInput, setContestRulesInput] = useState('')
  const [contestStartDateInput, setContestStartDateInput] = useState('')
  const [contestEndDateInput, setContestEndDateInput] = useState('')
  const [contestStatusInput, setContestStatusInput] = useState<'upcoming' | 'active' | 'evaluating' | 'completed'>('active')
  const [contestUpdateNotice, setContestUpdateNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null)

  // Direct Mailer / Email Broadcast State (Anti-Spam Hardened)
  const [mailRecipientsMode, setMailRecipientsMode] = useState<'custom' | 'all'>('custom')
  const [mailCustomRecipients, setMailCustomRecipients] = useState('')
  const [mailFromPreset, setMailFromPreset] = useState<'editorial' | 'team' | 'welcome' | 'notifications' | 'custom'>('editorial')
  const [mailCustomPrefix, setMailCustomPrefix] = useState('editorial')
  const [mailCustomName, setMailCustomName] = useState('HatchPen Editorial')
  const [mailReplyTo, setMailReplyTo] = useState('zaidi.yam5@gmail.com')
  const [mailSubject, setMailSubject] = useState('')
  const [mailHeadline, setMailHeadline] = useState('')
  const [mailBody, setMailBody] = useState('')
  const [mailCtaText, setMailCtaText] = useState('')
  const [mailCtaUrl, setMailCtaUrl] = useState('')
  const [mailLayoutMode, setMailLayoutMode] = useState<'personal' | 'newsletter'>('personal')
  const [showFormatsModal, setShowFormatsModal] = useState(false)
  const [copiedSnippet, setCopiedSnippet] = useState<string | null>(null)

  const handleCopySnippet = (text: string, id: string) => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text)
      setCopiedSnippet(id)
      setTimeout(() => setCopiedSnippet(null), 2000)
    }
  }

  const [isSendingMail, setIsSendingMail] = useState(false)
  const [isSendingTestMail, setIsSendingTestMail] = useState(false)
  const [mailSendResult, setMailSendResult] = useState<{ success: boolean; message: string; count?: number; id?: string } | null>(null)
  const [mailPreviewTab, setMailPreviewTab] = useState<'compose' | 'preview'>('compose')

  // Works Table (50 per page, lightweight fetch)
  const [adminWorks, setAdminWorks] = useState<AdminWorkRow[]>([])
  const [worksTotalCount, setWorksTotalCount] = useState<number>(0)
  const [worksPage, setWorksPage] = useState<number>(1)
  const [worksTotalPages, setWorksTotalPages] = useState<number>(1)
  const [loadingWorks, setLoadingWorks] = useState(false)
  const [worksSearchQuery, setWorksSearchQuery] = useState('')
  const [worksFilter, setWorksFilter] = useState<'all' | 'real' | 'mock'>('all')
  const [worksVisibilityFilter, setWorksVisibilityFilter] = useState<'all' | 'public' | 'unlisted' | 'draft'>('all')
  const [worksStatusFilter, setWorksStatusFilter] = useState<'all' | 'ongoing' | 'completed'>('all')
  const [worksSortBy, setWorksSortBy] = useState<
    'default' | 'published_desc' | 'edited_desc' | 'views_desc' | 'impressions_desc' | 'saves_desc' | 'hearts_desc'
  >('default')

  // Acts Views Analytics Popup State
  const [selectedWorkForActs, setSelectedWorkForActs] = useState<AdminWorkRow | null>(null)
  const [actsAnalyticsData, setActsAnalyticsData] = useState<WorkActAnalytics[]>([])
  const [loadingActsAnalytics, setLoadingActsAnalytics] = useState(false)

  // Change Story Cover Modal State
  const [coverTargetWork, setCoverTargetWork] = useState<AdminWorkRow | null>(null)
  const [newCoverUrl, setNewCoverUrl] = useState<string>('')
  const [isCoverUploading, setIsCoverUploading] = useState<boolean>(false)
  const [isSavingCover, setIsSavingCover] = useState<boolean>(false)

  // Reassign Work Ownership Modal State
  const [reassignTargetWork, setReassignTargetWork] = useState<AdminWorkRow | null>(null)
  const [selectedAuthorProfileId, setSelectedAuthorProfileId] = useState<string>('')
  const [reassignAuthorSearch, setReassignAuthorSearch] = useState<string>('')
  const [reassignAuthorFilter, setReassignAuthorFilter] = useState<'all' | 'real' | 'mock'>('all')
  const [isReassigningWork, setIsReassigningWork] = useState<boolean>(false)
  const [reassignWorkError, setReassignWorkError] = useState<string | null>(null)

  // Purge Modal State
  const [purgeTarget, setPurgeTarget] = useState<AdminUser | null>(null)
  const [purgeConfirmText, setPurgeConfirmText] = useState('')
  const [isPurging, setIsPurging] = useState(false)
  const [purgeResult, setPurgeResult] = useState<{ success: boolean; message: string } | null>(null)

  // Customize User Profile & Visibility Modal State
  const [showCustomizeUserModal, setShowCustomizeUserModal] = useState(false)
  const [customizeTargetUser, setCustomizeTargetUser] = useState<AdminUser | null>(null)
  const [customizeDisplayName, setCustomizeDisplayName] = useState('')
  const [customizeUsername, setCustomizeUsername] = useState('')
  const [customizeAvatarUrl, setCustomizeAvatarUrl] = useState('')
  const [customizeBio, setCustomizeBio] = useState('')
  const [customizeLocation, setCustomizeLocation] = useState('')
  const [customizeIsPublic, setCustomizeIsPublic] = useState(false)
  const [customizeWorksVisibility, setCustomizeWorksVisibility] = useState<'public' | 'hidden'>('public')
  const [customizeShowAvatar, setCustomizeShowAvatar] = useState(true)
  const [customizeShowName, setCustomizeShowName] = useState(true)
  const [customizeShowUsername, setCustomizeShowUsername] = useState(true)
  const [customizeShowReads, setCustomizeShowReads] = useState(false)
  const [customizeShowFollowers, setCustomizeShowFollowers] = useState(false)
  const [customizeShowWorksCount, setCustomizeShowWorksCount] = useState(false)
  const [customizeShowReadingHistory, setCustomizeShowReadingHistory] = useState(false)
  const [isSavingUserCustomization, setIsSavingUserCustomization] = useState(false)
  const [customizeUserError, setCustomizeUserError] = useState<string | null>(null)

  // Post Work Modal State
  const [showPostWorkModal, setShowPostWorkModal] = useState(false)
  const [postWorkAuthorMode, setPostWorkAuthorMode] = useState<'mock' | 'existing'>('mock')
  const [postWorkExistingUserId, setPostWorkExistingUserId] = useState('')
  const [postWorkExistingProfileId, setPostWorkExistingProfileId] = useState('')
  const [postWorkExistingName, setPostWorkExistingName] = useState('')
  const [postWorkExistingHandle, setPostWorkExistingHandle] = useState('')
  const [postWorkUserSearch, setPostWorkUserSearch] = useState('')

  // Mock author fields
  const [mockAuthorName, setMockAuthorName] = useState('')
  const [mockAuthorHandle, setMockAuthorHandle] = useState('')
  const [mockAuthorAvatar, setMockAuthorAvatar] = useState('')
  const [mockAuthorBio, setMockAuthorBio] = useState('')
  const [mockAuthorLocation, setMockAuthorLocation] = useState('')

  // Work fields
  const [postWorkTitle, setPostWorkTitle] = useState('')
  const [postWorkSubtitle, setPostWorkSubtitle] = useState('')
  const [postWorkCover, setPostWorkCover] = useState('')
  const [postWorkCategory, setPostWorkCategory] = useState('Novels')
  const [postWorkGenre, setPostWorkGenre] = useState('Literary Fiction')
  const [postWorkSynopsis, setPostWorkSynopsis] = useState('')
  const [postWorkFullDesc, setPostWorkFullDesc] = useState('')
  const [postWorkTags, setPostWorkTags] = useState('')
  const [postWorkStatus, setPostWorkStatus] = useState<'Ongoing' | 'Completed'>('Ongoing')
  const [postWorkVisibility, setPostWorkVisibility] = useState<'Public' | 'Unlisted'>('Public')
  const [postWorkChapterTitle, setPostWorkChapterTitle] = useState('Chapter One')
  const [postWorkChapterContent, setPostWorkChapterContent] = useState('')
  const [isPostingWork, setIsPostingWork] = useState(false)
  const [postWorkError, setPostWorkError] = useState<string | null>(null)

  // Post Part / Chapter Modal State
  const [showPostChapterModal, setShowPostChapterModal] = useState(false)
  const [targetWorkForChapter, setTargetWorkForChapter] = useState<{
    id: string
    title: string
    authorName: string
    currentChaptersCount: number
    category?: string
    genre?: string
  } | null>(null)
  const [postChapterTitle, setPostChapterTitle] = useState('')
  const [postChapterSubtitle, setPostChapterSubtitle] = useState('')
  const [postChapterNumber, setPostChapterNumber] = useState<number>(2)
  const [postChapterActNumber, setPostChapterActNumber] = useState<number>(1)
  const [postChapterGenre, setPostChapterGenre] = useState('Literary Fiction')
  const [postChapterCategory, setPostChapterCategory] = useState('Novels')
  const [postChapterMoodTag, setPostChapterMoodTag] = useState('')
  const [postChapterStatus, setPostChapterStatus] = useState<'published' | 'draft'>('published')
  const [postChapterContent, setPostChapterContent] = useState('')
  const [isPostingChapter, setIsPostingChapter] = useState(false)
  const [postChapterError, setPostChapterError] = useState<string | null>(null)

  // 1. Check existing session on mount
  useEffect(() => {
    async function checkSession() {
      if (!adminToken) {
        setIsVerifyingSession(false)
        setIsAuthenticated(false)
        return
      }

      try {
        const verifyRes = await verifyAdminSessionServerFn({ data: { token: adminToken } })
        if (verifyRes.valid) {
          setIsAuthenticated(true)
          fetchDashboard(adminToken)
        } else {
          sessionStorage.removeItem(ADMIN_TOKEN_KEY)
          setAdminToken(null)
          setIsAuthenticated(false)
        }
      } catch (e) {
        sessionStorage.removeItem(ADMIN_TOKEN_KEY)
        setAdminToken(null)
        setIsAuthenticated(false)
      } finally {
        setIsVerifyingSession(false)
      }
    }

    checkSession()
  }, [])

  // 2. Fetch Admin Data with Token
  const fetchWorks = async (token: string, pageNum = 1) => {
    setLoadingWorks(true)
    try {
      const res = await getAdminWorksServerFn({
        data: {
          adminToken: token,
          page: pageNum,
          limit: 50,
        },
      })
      setAdminWorks(res.works)
      setWorksTotalCount(res.totalCount)
      setWorksPage(res.page)
      setWorksTotalPages(res.totalPages)
    } catch (err: any) {
      console.error('[SecretAdminPanel] Error fetching works table:', err)
    } finally {
      setLoadingWorks(false)
    }
  }

  // Fetch Acts Analytics for a work
  const openActsAnalyticsModal = async (work: AdminWorkRow) => {
    setSelectedWorkForActs(work)
    setLoadingActsAnalytics(true)
    setActsAnalyticsData([])

    // Check if it's a mocked/local work first
    const mockMatch = allWorks.find((mw) => mw.id === work.id || mw.title.toLowerCase().trim() === work.title.toLowerCase().trim())
    if (mockMatch) {
      // Build mock acts hierarchy from mock chapters
      const chapters = mockMatch.chapters || []
      // Group by actNumber if available or generate Act I & Act II
      const actsMap = new Map<number, typeof chapters>()
      chapters.forEach((ch) => {
        const actNum = ch.actNumber || 1
        if (!actsMap.has(actNum)) actsMap.set(actNum, [])
        actsMap.get(actNum)!.push(ch)
      })

      if (actsMap.size === 0) {
        actsMap.set(1, chapters)
      }

      const totalWorkViews = work.viewCount || 1000
      const calculatedActs: WorkActAnalytics[] = Array.from(actsMap.entries()).map(([actNum, actChapters], idx) => {
        const actShare = Math.round(totalWorkViews * (idx === 0 ? 0.65 : 0.35))
        return {
          id: `mock-act-${mockMatch.id}-${actNum}`,
          actNumber: actNum,
          title: `Act ${actNum === 1 ? 'I' : actNum === 2 ? 'II' : actNum === 3 ? 'III' : actNum}: ${actNum === 1 ? 'The Exposition' : 'The Climax'}`,
          description: actNum === 1 ? 'Foundational movement' : 'Secondary movement',
          viewCount: actShare,
          chaptersCount: actChapters.length,
          chapters: actChapters.map((ch, chIdx) => ({
            id: ch.id,
            chapterNumber: ch.number,
            title: ch.title,
            viewCount: Math.round(actShare * Math.pow(0.9, chIdx)),
          })),
        }
      })

      setActsAnalyticsData(calculatedActs)
      setLoadingActsAnalytics(false)
      return
    }

    // Otherwise, fetch from Supabase server function
    if (adminToken) {
      try {
        const res = await getAdminWorkActsAnalyticsServerFn({
          data: {
            adminToken,
            workId: work.id,
          },
        })
        setActsAnalyticsData(res.acts)
      } catch (err: any) {
        console.error('[openActsAnalyticsModal] Error:', err)
        // Fallback default single act
        setActsAnalyticsData([
          {
            id: `act-1-${work.id}`,
            actNumber: 1,
            title: 'Act I: The Opening Movement',
            viewCount: work.viewCount,
            chaptersCount: 1,
            chapters: [
              {
                id: `ch-1-${work.id}`,
                chapterNumber: 1,
                title: 'Part 1',
                viewCount: work.viewCount,
              },
            ],
          },
        ])
      } finally {
        setLoadingActsAnalytics(false)
      }
    } else {
      setLoadingActsAnalytics(false)
    }
  }

  // Open Change Story Cover Modal
  const openChangeCoverModal = (work: AdminWorkRow) => {
    setCoverTargetWork(work)
    setNewCoverUrl(work.cover || '')
  }

  // Handle Save Cover Action
  const handleSaveCover = async () => {
    if (!coverTargetWork || !adminToken) return
    if (!newCoverUrl.trim()) {
      showToast('Please upload or specify a cover image URL')
      return
    }

    setIsSavingCover(true)
    try {
      // 1. Call server function to update cover image in Supabase
      await adminUpdateWorkCoverServerFn({
        data: {
          adminToken,
          workId: coverTargetWork.id,
          coverImageUrl: newCoverUrl.trim(),
        },
      })

      // 2. Update local adminWorks state
      setAdminWorks((prev) =>
        prev.map((w) =>
          w.id === coverTargetWork.id ? { ...w, cover: newCoverUrl.trim() } : w
        )
      )

      // 3. Update global AppContext so everywhere in the platform reflects the new cover
      updateWork(coverTargetWork.id, { cover: newCoverUrl.trim() })

      showToast(`Cover image for "${coverTargetWork.title}" updated successfully!`)
      setCoverTargetWork(null)
    } catch (err: any) {
      console.error('[handleSaveCover] Error:', err)
      showToast(err?.message || 'Failed to update story cover image')
    } finally {
      setIsSavingCover(false)
    }
  }

  // Open Reassign Manuscript Ownership Modal
  const openReassignModal = (work: AdminWorkRow) => {
    setReassignTargetWork(work)
    setSelectedAuthorProfileId('')
    setReassignAuthorSearch('')
    setReassignAuthorFilter('all')
    setReassignWorkError(null)
  }

  // Handle Confirm Reassignment Action
  const handleConfirmReassignment = async () => {
    if (!reassignTargetWork || !selectedAuthorProfileId || !adminToken) return
    if (selectedAuthorProfileId === reassignTargetWork.author.id) {
      setReassignWorkError('Please select a different author to transfer this manuscript to.')
      return
    }

    setIsReassigningWork(true)
    setReassignWorkError(null)

    try {
      const res = await adminReassignWorkServerFn({
        data: {
          adminToken,
          workId: reassignTargetWork.id,
          targetProfileId: selectedAuthorProfileId,
        },
      })

      if (!res.success) {
        throw new Error(res.message || 'Failed to reassign manuscript')
      }

      // 1. Update local adminWorks state with new author details
      setAdminWorks((prev) =>
        prev.map((w) => {
          if (w.id !== reassignTargetWork.id) return w
          return {
            ...w,
            author: {
              id: res.newAuthor.id,
              name: res.newAuthor.name,
              handle: res.newAuthor.handle,
              avatar: res.newAuthor.avatar || null,
              isMock: res.newAuthor.isMock,
            },
          }
        })
      )

      // 2. Update global AppContext so platform views reflect the new author immediately
      updateWork(reassignTargetWork.id, {
        author: {
          id: res.newAuthor.id,
          name: res.newAuthor.name,
          handle: res.newAuthor.handle,
          avatar: res.newAuthor.avatar || undefined,
          bio: '',
        },
      })

      // 3. Update dashboardData.users works arrays
      if (dashboardData) {
        const oldAuthId = res.previousAuthor.id
        const newAuthId = res.newAuthor.id
        let movedWorkItem: any = null

        const updatedUsers = dashboardData.users.map((u) => {
          const matchOld = u.profileId === oldAuthId || u.username.toLowerCase() === res.previousAuthor.handle.toLowerCase()
          if (matchOld) {
            movedWorkItem = u.works.find((w) => w.id === reassignTargetWork.id) || null
            return {
              ...u,
              works: u.works.filter((w) => w.id !== reassignTargetWork.id),
            }
          }
          return u
        }).map((u) => {
          const matchNew = u.profileId === newAuthId || u.username.toLowerCase() === res.newAuthor.handle.toLowerCase()
          if (matchNew && movedWorkItem) {
            return {
              ...u,
              works: [movedWorkItem, ...u.works.filter((w) => w.id !== movedWorkItem.id)],
            }
          }
          return u
        })

        setDashboardData({
          ...dashboardData,
          users: updatedUsers,
        })
      }

      showToast(res.message || `Manuscript transferred to @${res.newAuthor.handle}!`)
      setReassignTargetWork(null)
      reloadWorksFromDb()
    } catch (err: any) {
      console.error('[handleConfirmReassignment] Error:', err)
      setReassignWorkError(err?.message || 'Failed to reassign manuscript')
    } finally {
      setIsReassigningWork(false)
    }
  }

  const [togglingTrendingWorkId, setTogglingTrendingWorkId] = useState<string | null>(null)
  const [togglingHitWorkId, setTogglingHitWorkId] = useState<string | null>(null)

  const handleToggleHatchpenHit = async (work: AdminWorkRow) => {
    if (!adminToken) return
    const nextVal = !work.isHatchpenHit
    setTogglingHitWorkId(work.id)
    try {
      await adminToggleWorkHatchpenHitServerFn({
        data: {
          adminToken,
          workId: work.id,
          isHit: nextVal,
        },
      })
      setAdminWorks((prev) =>
        prev.map((w) => (w.id === work.id ? { ...w, isHatchpenHit: nextVal } : w))
      )
      reloadWorksFromDb()
      showToast(nextVal ? `"${work.title}" marked as HatchPen Hit!` : `"${work.title}" removed from HatchPen Hits`)
    } catch (err: any) {
      console.error('[handleToggleHatchpenHit] Error:', err)
      showToast(err?.message || 'Failed to update HatchPen Hit status')
    } finally {
      setTogglingHitWorkId(null)
    }
  }

  const handleToggleTrending = async (work: AdminWorkRow) => {
    if (!adminToken) return
    const nextVal = !work.trendingMarkedByAdmin
    setTogglingTrendingWorkId(work.id)
    try {
      await adminToggleWorkTrendingServerFn({
        data: {
          adminToken,
          workId: work.id,
          isTrending: nextVal,
        },
      })
      // 1. Optimistically update local adminWorks state
      setAdminWorks((prev) =>
        prev.map((w) => (w.id === work.id ? { ...w, trendingMarkedByAdmin: nextVal } : w))
      )
      // 2. Also reload works in AppContext so home page updates immediately
      reloadWorksFromDb()
      showToast(nextVal ? `"${work.title}" pinned to Trending!` : `"${work.title}" unpinned from Trending`)
    } catch (err: any) {
      console.error('[handleToggleTrending] Error:', err)
      showToast(err?.message || 'Failed to update trending status')
    } finally {
      setTogglingTrendingWorkId(null)
    }
  }

  const fetchDashboard = async (token: string, isManual = false) => {
    if (isManual) setRefreshing(true)
    else setLoading(true)

    try {
      const [userData, , inspSettings, companyReqsRes, contestRes] = await Promise.all([
        getAdminUsersServerFn({ data: { adminToken: token } }),
        fetchWorks(token, 1),
        adminGetInspectletSettingsServerFn({ data: { adminToken: token } }).catch(() => null),
        adminListCompanyAccessRequestsServerFn({ data: { adminToken: token } }).catch(() => null),
        getAdminContestOverviewServerFn({ data: { adminToken: token } }).catch(() => null),
      ])
      setDashboardData(userData)
      if (inspSettings) {
        setInspectletSettings(inspSettings)
        setInspectletWidInput(inspSettings.wid || '')
      }
      if (companyReqsRes?.requests) {
        setCompanyRequests(companyReqsRes.requests)
      }
      if (contestRes) {
        applyAdminContestOverview(contestRes)
      }
    } catch (err: any) {
      console.error('[SecretAdminPanel] Error fetching registry data:', err)
      if (err?.message?.includes('Unauthorized')) {
        handleLogout()
        showToast('Admin session expired. Please log in again.')
      } else {
        showToast('Failed to load user registry')
      }
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  // IndexNow Real-Time SEO Automation Handlers
  const loadCompanyAccessRequests = async (overrideToken?: string) => {
    const activeTok = overrideToken || adminToken
    if (!activeTok) return
    setLoadingCompanyRequests(true)
    try {
      const res = await adminListCompanyAccessRequestsServerFn({
        data: { adminToken: activeTok },
      })
      setCompanyRequests(res.requests || [])
    } catch (err: any) {
      showToast(err?.message || 'Failed to load company access requests')
    } finally {
      setLoadingCompanyRequests(false)
    }
  }

  const handleReviewCompanyAccessRequest = async (
    requestId: string,
    action: 'approve' | 'reject'
  ) => {
    if (!adminToken) return
    setReviewingCompanyReqId(requestId)
    try {
      const res = await adminReviewCompanyAccessRequestServerFn({
        data: { adminToken, requestId, action },
      })
      setCompanyRequests((prev) =>
        prev.map((item) =>
          item.id === requestId ? { ...item, ...res.request } : item
        )
      )
      showToast(
        action === 'approve'
          ? `Approved company URL /company/${res.request.companySlug}`
          : `Rejected request for ${res.request.companyName}`
      )
    } catch (err: any) {
      showToast(err?.message || 'Failed to update company access request')
    } finally {
      setReviewingCompanyReqId(null)
    }
  }

  const loadIndexNowStatus = async () => {
    if (!adminToken) return
    setIsLoadingIndexNow(true)
    try {
      const res = await getIndexNowAdminStatusServerFn({ data: { adminToken } })
      setIndexNowStatus(res)
    } catch (err: any) {
      console.error('[loadIndexNowStatus] error:', err)
    } finally {
      setIsLoadingIndexNow(false)
    }
  }

  const handleBulkSubmitCatalogToIndexNow = async () => {
    if (!adminToken) return
    setIsSubmittingCatalogIndexNow(true)
    setIndexNowSubmitResult(null)
    try {
      const res = await submitCatalogToIndexNowServerFn({ data: { adminToken } })
      setIndexNowSubmitResult({
        success: res.success,
        totalUrls: res.totalUrls,
        message: res.indexNow?.message || `Submitted ${res.totalUrls} URLs to IndexNow network.`,
        results: res,
      })
      void loadIndexNowStatus()
    } catch (err: any) {
      setIndexNowSubmitResult({
        success: false,
        totalUrls: 0,
        message: err?.message || 'Failed to submit catalog to IndexNow.',
      })
    } finally {
      setIsSubmittingCatalogIndexNow(false)
    }
  }

  const handleCustomPingUrl = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!adminToken || !customPingUrlInput.trim()) return
    setIsPingingCustomUrl(true)
    setCustomPingResult(null)
    try {
      const res = await triggerIndexingPingServerFn({
        data: { urls: [customPingUrlInput.trim()] },
      })
      const isOk = res.some((r) => r.status === 'success')
      setCustomPingResult({
        success: isOk,
        message: isOk
          ? `Successfully pinged search engines for: ${customPingUrlInput.trim()}`
          : 'Search engines received notice with warnings. Check server logs.',
      })
      setCustomPingUrlInput('')
    } catch (err: any) {
      setCustomPingResult({
        success: false,
        message: err?.message || 'Failed to ping search engines.',
      })
    } finally {
      setIsPingingCustomUrl(false)
    }
  }

  // Writing Contests Management Handlers
  const applyAdminContestOverview = (res: any) => {
    setAdminContestData(res)
    if (res?.contest) {
      setContestTitleInput(res.contest.title || '')
      setContestThemeInput(res.contest.theme || '')
      setContestGenreInput(res.contest.genre || 'All Genres')
      setContestCategoryInput(res.contest.category_restriction || 'all')
      setContestPrizeInput(String(res.contest.prize_inr || 2000))
      setContestBoostInput(String(res.contest.participant_boost_count || 0))
      setContestRulesInput(res.contest.rules_notes || '')
      setContestStartDateInput(res.contest.start_date ? String(res.contest.start_date).slice(0, 10) : '')
      setContestEndDateInput(res.contest.end_date ? String(res.contest.end_date).slice(0, 10) : '')
      setContestStatusInput(res.contest.status || 'active')
    }
  }

  const loadAdminContest = async () => {
    if (!adminToken) return
    setIsLoadingContest(true)
    try {
      const res = await getAdminContestOverviewServerFn({ data: { adminToken } })
      applyAdminContestOverview(res)
    } catch (e) {
      console.warn('Failed to load contest overview:', e)
    } finally {
      setIsLoadingContest(false)
    }
  }

  const handleSaveContest = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!adminToken) return
    setIsSavingContest(true)
    setContestUpdateNotice(null)
    try {
      await saveAdminContestConfigServerFn({
        data: {
          adminToken,
          config: {
            id: adminContestData?.contest?.id,
            title: contestTitleInput.trim() || undefined,
            theme: contestThemeInput.trim() || 'Open Theme',
            genre: contestGenreInput.trim() || 'All Genres',
            category_restriction: contestCategoryInput === 'all' ? null : contestCategoryInput,
            prize_inr: Number(contestPrizeInput) || 2000,
            participant_boost_count: Math.max(0, Number(contestBoostInput) || 0),
            rules_notes: contestRulesInput.trim() || null,
            start_date: contestStartDateInput ? new Date(`${contestStartDateInput}T00:00:00.000Z`).toISOString() : undefined,
            end_date: contestEndDateInput ? new Date(`${contestEndDateInput}T23:59:59.999Z`).toISOString() : undefined,
            status: contestStatusInput,
          },
        },
      })
      setContestUpdateNotice({ type: 'success', message: 'Contest settings updated successfully and synced to the live site.' })
      await loadAdminContest()
    } catch (err: any) {
      setContestUpdateNotice({ type: 'error', message: err?.message || 'Failed to update contest.' })
    } finally {
      setIsSavingContest(false)
    }
  }

  const handleSelectWinner = async (workId: string) => {
    if (!adminToken || !adminContestData?.contest) return
    if (!confirm('Are you sure you want to declare this manuscript as the official winner?')) return
    setIsSavingContest(true)
    try {
      await saveAdminContestConfigServerFn({
        data: {
          adminToken,
          config: {
            id: adminContestData.contest.id,
            winnerWorkId: workId,
            status: 'completed',
          },
        },
      })
      void loadAdminContest()
    } catch (err: any) {
      alert(err?.message || 'Failed to mark winner.')
    } finally {
      setIsSavingContest(false)
    }
  }

  // Inspectlet Management Handlers
  const handleToggleInspectletExclusion = async (
    identifier: string,
    exclude: boolean,
    reason?: string
  ) => {
    if (!adminToken) return
    try {
      setIsInspectletLoading(true)
      await adminToggleInspectletExclusionServerFn({
        data: {
          adminToken,
          identifier,
          exclude,
          reason,
        },
      })
      const updated = await adminGetInspectletSettingsServerFn({ data: { adminToken } })
      setInspectletSettings(updated)
      showToast(
        exclude
          ? `Account "${identifier}" excluded from Inspectlet recording`
          : `Account "${identifier}" recording re-enabled`
      )
    } catch (err: any) {
      showToast(err?.message || 'Failed to update Inspectlet exclusion')
    } finally {
      setIsInspectletLoading(false)
    }
  }

  const handleSaveInspectletConfig = async (newWid?: string, newEnabled?: boolean) => {
    if (!adminToken) return
    try {
      setIsInspectletLoading(true)
      const res = await adminUpdateInspectletConfigServerFn({
        data: {
          adminToken,
          wid: newWid !== undefined ? newWid : inspectletWidInput,
          enabled: newEnabled !== undefined ? newEnabled : inspectletSettings?.enabled,
        },
      })
      setInspectletSettings((prev) =>
        prev
          ? {
              ...prev,
              wid: res.config.wid,
              enabled: res.config.enabled,
              excludeAdmin: res.config.excludeAdmin,
            }
          : null
      )
      showToast('Inspectlet configuration updated successfully')
    } catch (err: any) {
      showToast(err?.message || 'Failed to update Inspectlet configuration')
    } finally {
      setIsInspectletLoading(false)
    }
  }

  const handleAddManualExclusion = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!manualExclusionInput.trim()) return
    await handleToggleInspectletExclusion(
      manualExclusionInput.trim(),
      true,
      manualExclusionReason.trim() || 'Direct administrator exclusion'
    )
    setManualExclusionInput('')
    setManualExclusionReason('')
  }

  // 3. Handle Admin Login
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!passkeyInput.trim()) {
      setLoginError('Please enter the administration access key')
      return
    }

    setIsLoggingIn(true)
    setLoginError(null)

    try {
      const res = await adminLoginServerFn({ data: { passkey: passkeyInput.trim() } })
      if (res.success && res.token) {
        sessionStorage.setItem(ADMIN_TOKEN_KEY, res.token)
        localStorage.setItem(ADMIN_TOKEN_KEY, res.token)
        sessionStorage.setItem(LEGACY_ADMIN_TOKEN_KEY, res.token)
        localStorage.setItem(LEGACY_ADMIN_TOKEN_KEY, res.token)
        setAdminToken(res.token)
        setIsAuthenticated(true)
        setPasskeyInput('')
        showToast('Admin authority verified')
        fetchDashboard(res.token)
      }
    } catch (err: any) {
      setLoginError(err?.message || 'Invalid administrative access key')
    } finally {
      setIsLoggingIn(false)
    }
  }

  // 4. Handle Admin Logout
  const handleLogout = () => {
    sessionStorage.removeItem(ADMIN_TOKEN_KEY)
    localStorage.removeItem(ADMIN_TOKEN_KEY)
    sessionStorage.removeItem(LEGACY_ADMIN_TOKEN_KEY)
    localStorage.removeItem(LEGACY_ADMIN_TOKEN_KEY)
    setAdminToken(null)
    setIsAuthenticated(false)
    setDashboardData(null)
    setPurgeTarget(null)
    showToast('Logged out of Admin Registry')
  }

  // 5. Merge client-side session info for current logged-in user if available
  const unifiedUsers = useMemo(() => {
    if (!dashboardData) return []
    return dashboardData.users.map((u) => {
      const isCurrentUser = currentClerkUser?.id === u.clerkId
      if (!isCurrentUser) return u

      const clientWorks = writerWorks.map((ww) => ({
        id: ww.id,
        title: ww.title,
        slug: ww.title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        description: 'Manuscript in active writer studio',
        status: ww.status,
        visibility: 'private',
        chapterCount: ww.chaptersCount || 1,
        wordCount: 1250,
        viewCount: parseInt(ww.totalReads) || 0,
        saveCount: ww.totalSaves || 0,
        createdAt: ww.lastUpdated,
        categoryName: ww.category || 'Literary Fiction',
      }))

      const clientReading = Object.entries(localReadingProgress).map(([workId, rp]) => {
        const matchingWork = allWorks.find((w) => w.id === workId)
        return {
          workId,
          workTitle: matchingWork?.title || rp.chapterTitle || 'Active Manuscript',
          workSlug: matchingWork?.categorySlug,
          chapterId: rp.chapterId,
          chapterNumber: rp.chapterNumber,
          chapterTitle: rp.chapterTitle,
          progressPercent: rp.progressPercent,
          lastReadAt: rp.lastReadAt,
        }
      })

      const combinedWorks = [...u.works]
      for (const cw of clientWorks) {
        if (!combinedWorks.some((w) => w.title.toLowerCase() === cw.title.toLowerCase())) {
          combinedWorks.push(cw)
        }
      }

      const combinedReading = [...u.readingProgress]
      for (const cr of clientReading) {
        if (!combinedReading.some((r) => r.workId === cr.workId)) {
          combinedReading.push(cr)
        }
      }

      const combinedSaved = [...u.savedWorks]
      for (const swId of savedWorkIds) {
        const found = allWorks.find((w) => w.id === swId)
        if (found && !combinedSaved.some((s) => s.workId === swId)) {
          combinedSaved.push({
            workId: swId,
            workTitle: found.title,
            coverImage: found.cover,
            savedAt: 'Recent',
          })
        }
      }

      const interests = Array.from(
        new Set([
          ...u.interests,
          ...combinedWorks.map((w) => w.categoryName || 'Fiction'),
          ...combinedSaved.map(() => 'Curated Library'),
        ])
      )

      return {
        ...u,
        works: combinedWorks,
        readingProgress: combinedReading,
        savedWorks: combinedSaved,
        interests,
      }
    })
  }, [dashboardData, currentClerkUser, writerWorks, localReadingProgress, savedWorkIds, allWorks])

  // Filtered and searched users
  const filteredUsers = useMemo(() => {
    return unifiedUsers.filter((u) => {
      const q = searchQuery.toLowerCase().trim()
      const matchesSearch =
        !q ||
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.clerkId.toLowerCase().includes(q)

      if (!matchesSearch) return false

      if (activeFilter === 'online') {
        return u.activeStatus === 'online'
      }
      if (activeFilter === 'today') {
        return u.activeStatus === 'online' || u.activeStatus === 'today'
      }
      if (activeFilter === 'this_week') {
        return u.activeStatus === 'online' || u.activeStatus === 'today' || u.activeStatus === 'this_week'
      }
      if (activeFilter === 'real') {
        return !u.isMock
      }
      if (activeFilter === 'mock') {
        return Boolean(u.isMock)
      }
      if (activeFilter === 'authors') {
        return u.works.length > 0
      }
      if (activeFilter === 'readers') {
        return u.readingProgress.length > 0
      }
      if (activeFilter === 'saved') {
        return u.savedWorks.length > 0
      }
      return true
    })
  }, [unifiedUsers, searchQuery, activeFilter])

  // Combined lightweight works list (DB works + Mock works)
  const combinedAdminWorks = useMemo(() => {
    // Convert client/mock allWorks to lightweight AdminWorkRow format
    const mockRows: AdminWorkRow[] = allWorks.map((w) => {
      // Parse totalReads string like '215K' into number
      let parsedViews = 0
      if (typeof w.totalReads === 'string') {
        const cleaned = w.totalReads.replace(/,/g, '').trim().toUpperCase()
        if (cleaned.endsWith('K')) {
          parsedViews = Math.round(parseFloat(cleaned) * 1000)
        } else if (cleaned.endsWith('M')) {
          parsedViews = Math.round(parseFloat(cleaned) * 1000000)
        } else {
          parsedViews = parseInt(cleaned) || 0
        }
      } else if (typeof (w as any).view_count === 'number') {
        parsedViews = (w as any).view_count
      }

      const rawImpressions = Number((w as any).impressionCount ?? (w as any).impression_count ?? 0)
      const impressionCount = rawImpressions

      const saveCount = Number(
        (w as any).saveCount ??
        (w as any).totalSaves ??
        (w as any).save_count ??
        (parsedViews > 0 ? Math.max(12, Math.round(parsedViews * 0.045)) : 0)
      )

      return {
        id: w.id,
        title: w.title,
        slug: w.slug || '',
        cover: w.cover || (w as any).cover_image_path || null,
        author: {
          id: w.author.id,
          name: w.author.name,
          handle: w.author.handle,
          avatar: w.author.avatar,
          isMock: true,
        },
        postedAt: w.createdAt,
        createdAt: w.createdAt,
        publishedAt: (w as any).publishedAt || null,
        lastPublishedAt: (w as any).lastPublishedAt || null,
        lastEditedAt: (w as any).lastEditedAt || (w as any).updatedAt || w.createdAt,
        lastEditSummary: null,
        isPublished: (w.visibility || 'Public').toLowerCase() !== 'draft',
        visibility: (w.visibility || 'public').toLowerCase(),
        publicationStatus: ((w as any).publicationStatus || ((w.visibility || '').toLowerCase() === 'draft' ? 'draft' : 'published')).toLowerCase(),
        wordCount: Number((w as any).wordCount ?? (w as any).word_count ?? 0),
        chapterCount: Array.isArray(w.chapters) ? w.chapters.length : 0,
        categoryName: w.category || null,
        contentRating: (w as any).isMature ? 'mature' : 'general',
        contentWarningRequired: Boolean((w as any).isMature),
        viewCount: parsedViews,
        impressionCount,
        likeCount: Number((w as any).likeCount ?? (w as any).like_count ?? 0),
        saveCount,
        status: w.status,
        trendingMarkedByAdmin: Boolean((w as any).trendingMarkedByAdmin || (w as any).trending_marked_by_admin),
        isHatchpenHit: Boolean(
          (w as any).isHatchpenHit ||
          (Array.isArray((w as any).curated_collections) && (w as any).curated_collections.includes('hatchpen_hits')) ||
          (Array.isArray((w as any).collections) && (w as any).collections.includes('hatchpen_hits'))
        ),
      }
    })

    // Merge without duplicates (DB works take precedence, then mock works that aren't already listed)
    const existingIds = new Set(adminWorks.map((w) => w.id))
    const existingTitles = new Set(adminWorks.map((w) => w.title.toLowerCase().trim()))

    const uniqueMockRows = mockRows.filter(
      (m) => !existingIds.has(m.id) && !existingTitles.has(m.title.toLowerCase().trim())
    )

    return [...adminWorks, ...uniqueMockRows]
  }, [adminWorks, allWorks])

  // Filtered, searched, and sorted works (for Works Directory table)
  const filteredAdminWorks = useMemo(() => {
    const filtered = combinedAdminWorks.filter((w) => {
      const q = worksSearchQuery.toLowerCase().trim()
      const matchesSearch =
        !q ||
        w.title.toLowerCase().includes(q) ||
        w.id.toLowerCase().includes(q) ||
        (w.slug || '').toLowerCase().includes(q) ||
        (w.categoryName || '').toLowerCase().includes(q) ||
        w.author.name.toLowerCase().includes(q) ||
        w.author.handle.toLowerCase().includes(q) ||
        w.status.toLowerCase().includes(q)

      if (!matchesSearch) return false

      if (worksFilter === 'real' && w.author.isMock) {
        return false
      }
      if (worksFilter === 'mock' && !w.author.isMock) {
        return false
      }
      if (worksVisibilityFilter !== 'all') {
        const vis = (w.visibility || 'public').toLowerCase()
        if (vis !== worksVisibilityFilter) return false
      }
      if (worksStatusFilter !== 'all') {
        const st = (w.status || 'ongoing').toLowerCase()
        if (st !== worksStatusFilter) return false
      }
      return true
    })

    if (worksSortBy === 'default') return filtered

    const ts = (iso?: string | null) => {
      if (!iso) return 0
      const ms = new Date(iso).getTime()
      return Number.isFinite(ms) ? ms : 0
    }

    return [...filtered].sort((a, b) => {
      switch (worksSortBy) {
        case 'published_desc':
          return ts(b.publishedAt || b.postedAt) - ts(a.publishedAt || a.postedAt)
        case 'edited_desc':
          return ts(b.lastEditedAt || b.postedAt) - ts(a.lastEditedAt || a.postedAt)
        case 'views_desc':
          return (b.viewCount || 0) - (a.viewCount || 0)
        case 'impressions_desc':
          return (b.impressionCount || 0) - (a.impressionCount || 0)
        case 'saves_desc':
          return (b.saveCount || 0) - (a.saveCount || 0)
        case 'hearts_desc':
          return (b.likeCount || 0) - (a.likeCount || 0)
        default:
          return 0
      }
    })
  }, [combinedAdminWorks, worksSearchQuery, worksFilter, worksVisibilityFilter, worksStatusFilter, worksSortBy])

  const worksDirectorySummary = useMemo(() => {
    const publicCount = combinedAdminWorks.filter((w) => (w.visibility || 'public').toLowerCase() === 'public').length
    const draftCount = combinedAdminWorks.filter((w) => (w.visibility || '').toLowerCase() === 'draft' || !w.publishedAt).length
    const totalReads = combinedAdminWorks.reduce((s, w) => s + (w.viewCount || 0), 0)
    const totalImpr = combinedAdminWorks.reduce((s, w) => s + (w.impressionCount || 0), 0)
    const totalHearts = combinedAdminWorks.reduce((s, w) => s + (w.likeCount || 0), 0)
    const totalSaves = combinedAdminWorks.reduce((s, w) => s + (w.saveCount || 0), 0)
    const pinnedCount = combinedAdminWorks.filter((w) => w.trendingMarkedByAdmin).length
    const hitsCount = combinedAdminWorks.filter((w) => w.isHatchpenHit).length
    return { publicCount, draftCount, totalReads, totalImpr, totalHearts, totalSaves, pinnedCount, hitsCount }
  }, [combinedAdminWorks])

  // Candidate Authors for Manuscript Reassignment
  const candidateAuthors = useMemo(() => {
    if (!dashboardData?.users) return []
    return dashboardData.users.filter((u) => {
      // Tab filter
      if (reassignAuthorFilter === 'real' && u.isMock) return false
      if (reassignAuthorFilter === 'mock' && !u.isMock) return false

      // Search query
      if (!reassignAuthorSearch.trim()) return true
      const q = reassignAuthorSearch.trim().toLowerCase()
      return (
        u.displayName?.toLowerCase().includes(q) ||
        u.username?.toLowerCase().includes(q)
      )
    })
  }, [dashboardData?.users, reassignAuthorFilter, reassignAuthorSearch])

  // Selected Target Author for Reassignment Preview Card
  const selectedTargetAuthor = useMemo(() => {
    if (!selectedAuthorProfileId || !dashboardData?.users) return null
    return (
      dashboardData.users.find(
        (u) =>
          u.profileId === selectedAuthorProfileId ||
          u.username.toLowerCase() === selectedAuthorProfileId.toLowerCase()
      ) || null
    )
  }, [selectedAuthorProfileId, dashboardData?.users])

  // Copy ID to clipboard
  const handleCopyId = (id: string) => {
    navigator.clipboard.writeText(id)
    setCopiedId(id)
    showToast('User ID copied to clipboard')
    setTimeout(() => setCopiedId(null), 2000)
  }

  // Handle Purge Action
  const executePurge = async () => {
    if (!purgeTarget || !adminToken) return
    if (purgeConfirmText.trim().toUpperCase() !== 'PURGE') {
      showToast('Please type PURGE to confirm')
      return
    }

    setIsPurging(true)
    setPurgeResult(null)

    try {
      const result = await purgeUserServerFn({
        data: {
          adminToken,
          clerkUserId: purgeTarget.clerkId,
          profileId: purgeTarget.profileId,
        },
      })

      if (result.success || result.clerkDeleted || result.supabaseDeleted) {
        showToast(`User ${purgeTarget.displayName} successfully purged`)
        setPurgeResult({
          success: true,
          message: `Flushed: Clerk (${result.clerkMessage}) • Supabase (${result.supabaseMessage})`,
        })

        // Instantly remove user from active view
        setDashboardData((prev) => {
          if (!prev) return null
          const nextUsers = prev.users.filter((u) => u.clerkId !== purgeTarget.clerkId)
          return {
            ...prev,
            users: nextUsers,
            totalCount: nextUsers.length,
            stats: {
              ...prev.stats,
              totalUsers: nextUsers.length,
            },
          }
        })

        setTimeout(() => {
          setPurgeTarget(null)
          setPurgeConfirmText('')
          setPurgeResult(null)
        }, 2200)
      } else {
        setPurgeResult({
          success: false,
          message: `Purge warning: ${result.clerkMessage || ''} ${result.supabaseMessage || ''}`,
        })
      }
    } catch (err: any) {
      console.error('[SecretAdminPanel] Purge failed:', err)
      setPurgeResult({
        success: false,
        message: err?.message || 'Purge failed due to server authorization error',
      })
    } finally {
      setIsPurging(false)
    }
  }

  // ── Unified Selectable Author Identities ───────────────────────────
  const selectableIdentities = useMemo(() => {
    const list: Array<{
      id: string
      clerkId?: string
      profileId?: string
      displayName: string
      username: string
      avatarUrl: string | null
      bio?: string
      location?: string
      manuscriptCount: number
      source: 'registered' | 'platform'
    }> = []

    // 1. Registered users from unified list
    unifiedUsers.forEach((u) => {
      list.push({
        id: u.clerkId,
        clerkId: u.clerkId,
        profileId: u.profileId || undefined,
        displayName: u.displayName,
        username: u.username,
        avatarUrl: u.avatarUrl,
        bio: u.interests?.join(', ') || 'Registered platform author/reader',
        manuscriptCount: u.works.length,
        source: 'registered',
      })
    })

    // 2. Platform canonical authors
    AUTHORS.forEach((a) => {
      if (!list.some((existing) => existing.username.toLowerCase() === a.handle.toLowerCase())) {
        list.push({
          id: a.id,
          displayName: a.name,
          username: a.handle,
          avatarUrl: a.avatar,
          bio: a.bio,
          location: a.location,
          manuscriptCount: a.worksCount,
          source: 'platform',
        })
      }
    })

    return list
  }, [unifiedUsers])

  // Random persona generator for testing mock author creations
  const generateRandomPersona = () => {
    const randomFirstNames = ['Julian', 'Cassandra', 'Silas', 'Evelyn', 'Rowan', 'Genevieve', 'Arthur', 'Valerie']
    const randomLastNames = ['Vane', 'Mercer', 'Blackwood', 'Holloway', 'St. Clair', 'Winter', 'Moran', 'Thorne']
    const randomCities = ['Prague, Czechia', 'Edinburgh, UK', 'Kyoto, Japan', 'Vienna, Austria', 'Seattle, USA', 'Valparaíso, Chile']
    const first = randomFirstNames[Math.floor(Math.random() * randomFirstNames.length)]
    const last = randomLastNames[Math.floor(Math.random() * randomLastNames.length)]
    const fullName = `${first} ${last}`
    const handle = `${first.toLowerCase()}${last.toLowerCase()}`
    const avatar = PRESET_MOCK_AVATARS[Math.floor(Math.random() * PRESET_MOCK_AVATARS.length)].url
    const loc = randomCities[Math.floor(Math.random() * randomCities.length)]

    setMockAuthorName(fullName)
    setMockAuthorHandle(handle)
    setMockAuthorAvatar(avatar)
    setMockAuthorLocation(loc)
    setMockAuthorBio(`Resident essayist and author of serialized speculative prose based in ${loc.split(',')[0]}.`)
  }

  // ── Post Work Helpers ────────────────────────────────────────────────
  const resetPostWorkForm = () => {
    setPostWorkAuthorMode('mock')
    setPostWorkExistingUserId('')
    setPostWorkExistingProfileId('')
    setPostWorkExistingName('')
    setPostWorkExistingHandle('')
    setPostWorkUserSearch('')
    setMockAuthorName('')
    setMockAuthorHandle('')
    setMockAuthorAvatar(PRESET_MOCK_AVATARS[0].url)
    setMockAuthorBio('')
    setMockAuthorLocation('')
    setPostWorkTitle('')
    setPostWorkSubtitle('')
    setPostWorkCover(PRESET_WORK_COVERS[0].url)
    setPostWorkCategory('Novels')
    setPostWorkGenre('Literary Fiction')
    setPostWorkSynopsis('')
    setPostWorkFullDesc('')
    setPostWorkTags('')
    setPostWorkStatus('Ongoing')
    setPostWorkVisibility('Public')
    setPostWorkChapterTitle('Chapter One: The Crossing')
    setPostWorkChapterContent('')
    setPostWorkError(null)
  }

  const openCustomizeUserModal = (target: AdminUser) => {
    setCustomizeTargetUser(target)
    setCustomizeDisplayName(target.displayName || '')
    setCustomizeUsername(target.username || '')
    setCustomizeAvatarUrl(target.avatarUrl || '')
    setCustomizeBio(target.bio || '')
    setCustomizeLocation(target.location || '')
    setCustomizeIsPublic(Boolean(target.isPublic))
    setCustomizeWorksVisibility(target.worksVisibility || 'public')
    setCustomizeShowAvatar(target.showAvatar !== false)
    setCustomizeShowName(target.showName !== false)
    setCustomizeShowUsername(target.showUsername !== false)
    setCustomizeShowReads(Boolean(target.showReads))
    setCustomizeShowFollowers(Boolean(target.showFollowers))
    setCustomizeShowWorksCount(Boolean(target.showWorksCount))
    setCustomizeShowReadingHistory(Boolean(target.showReadingHistory))
    setCustomizeUserError(null)
    setShowCustomizeUserModal(true)
  }

  const handleSaveUserCustomization = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!adminToken || !customizeTargetUser) return
    setIsSavingUserCustomization(true)
    setCustomizeUserError(null)

    try {
      const res = await adminUpdateUserProfileServerFn({
        data: {
          adminToken,
          clerkUserId: customizeTargetUser.clerkId,
          profileId: customizeTargetUser.profileId || undefined,
          displayName: customizeDisplayName.trim(),
          username: customizeUsername.trim(),
          avatarUrl: customizeAvatarUrl.trim() || null,
          bio: customizeBio.trim() || null,
          location: customizeLocation.trim() || null,
          isPublic: customizeIsPublic,
          worksVisibility: customizeWorksVisibility,
          showAvatar: customizeShowAvatar,
          showName: customizeShowName,
          showUsername: customizeShowUsername,
          showReads: customizeShowReads,
          showFollowers: customizeShowFollowers,
          showWorksCount: customizeShowWorksCount,
          showReadingHistory: customizeShowReadingHistory,
        },
      })

      if (!res.success) {
        throw new Error('Failed to update profile.')
      }

      showToast(`Profile & privacy settings saved for @${customizeUsername}`, 'success')
      setShowCustomizeUserModal(false)

      // Refresh dashboard registry
      fetchDashboard(adminToken, true)
    } catch (err: any) {
      console.error('[Admin] Error customizing user profile:', err)
      setCustomizeUserError(err?.message || 'Failed to update user profile and privacy.')
    } finally {
      setIsSavingUserCustomization(false)
    }
  }

  const openPostWorkModal = (preselectedUser?: AdminUser | typeof AUTHORS[0]) => {
    resetPostWorkForm()
    if (preselectedUser) {
      setPostWorkAuthorMode('existing')
      if ('clerkId' in preselectedUser) {
        setPostWorkExistingUserId(preselectedUser.clerkId)
        setPostWorkExistingProfileId(preselectedUser.profileId || '')
        setPostWorkExistingName(preselectedUser.displayName)
        setPostWorkExistingHandle(preselectedUser.username)
      } else {
        setPostWorkExistingUserId(preselectedUser.id)
        setPostWorkExistingName(preselectedUser.name)
        setPostWorkExistingHandle(preselectedUser.handle)
      }
    }
    setShowPostWorkModal(true)
  }

  const handlePostWork = async () => {
    setPostWorkError(null)

    // Client-side validation & resolution
    let resolvedExistingName = postWorkExistingName.trim()
    let resolvedExistingHandle = postWorkExistingHandle.trim()
    let resolvedExistingAvatar = ''
    let resolvedExistingBio = ''

    if (postWorkAuthorMode === 'mock') {
      if (!mockAuthorName.trim()) { setPostWorkError('Mock author display name is required'); return }
      if (!mockAuthorHandle.trim()) {
        const generatedHandle = mockAuthorName.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '')
        setMockAuthorHandle(generatedHandle)
      }
    } else {
      if (!postWorkExistingUserId && !postWorkExistingProfileId && !resolvedExistingName) {
        setPostWorkError('Please enter an existing user name or pick a registered user'); return
      }

      // Try to find in selectable identities for rich details
      const matched = selectableIdentities.find(
        (i) =>
          (postWorkExistingUserId && i.id === postWorkExistingUserId) ||
          (resolvedExistingName && i.displayName.toLowerCase() === resolvedExistingName.toLowerCase()) ||
          (resolvedExistingHandle && i.username.toLowerCase() === resolvedExistingHandle.toLowerCase())
      )

      if (matched) {
        resolvedExistingName = matched.displayName
        resolvedExistingHandle = matched.username
        resolvedExistingAvatar = matched.avatarUrl || ''
        resolvedExistingBio = matched.bio || ''
      }
    }

    if (!postWorkTitle.trim()) { setPostWorkError('Manuscript title is required'); return }
    if (!postWorkSynopsis.trim()) { setPostWorkError('Manuscript synopsis is required'); return }
    const finalChapterTitle = postWorkChapterTitle.trim() || 'Chapter One'
    if (!postWorkChapterContent.trim()) { setPostWorkError('Initial chapter content is required'); return }

    if (!adminToken) { setPostWorkError('Administrative session expired. Please re-enter access key.'); return }

    setIsPostingWork(true)
    try {
      const finalMockHandle = (
        mockAuthorHandle.trim() ||
        mockAuthorName.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '')
      )

      const result = await adminPostWorkServerFn({
        data: {
          adminToken,
          authorMode: postWorkAuthorMode,
          existingUserClerkId: postWorkAuthorMode === 'existing' && postWorkExistingUserId ? postWorkExistingUserId : undefined,
          existingUserProfileId: postWorkAuthorMode === 'existing' && postWorkExistingProfileId ? postWorkExistingProfileId : undefined,
          existingUserName: postWorkAuthorMode === 'existing' ? (resolvedExistingName || undefined) : undefined,
          existingUserHandle: postWorkAuthorMode === 'existing' ? (resolvedExistingHandle || undefined) : undefined,
          existingUserAvatar: postWorkAuthorMode === 'existing' ? (resolvedExistingAvatar || undefined) : undefined,
          existingUserBio: postWorkAuthorMode === 'existing' ? (resolvedExistingBio || undefined) : undefined,
          mockAuthor: postWorkAuthorMode === 'mock' ? {
            name: mockAuthorName.trim(),
            handle: finalMockHandle,
            avatar: mockAuthorAvatar.trim() || PRESET_MOCK_AVATARS[0].url,
            bio: mockAuthorBio.trim() || 'Resident essayist and serialized storyteller on Stories by Relay.',
            location: mockAuthorLocation.trim() || undefined,
          } : undefined,
          workData: {
            title: postWorkTitle.trim(),
            subtitle: postWorkSubtitle.trim() || undefined,
            cover: postWorkCover.trim() || PRESET_WORK_COVERS[0].url,
            category: postWorkCategory,
            genre: postWorkGenre,
            synopsis: postWorkSynopsis.trim(),
            fullDescription: postWorkFullDesc.trim() || undefined,
            tags: postWorkTags.trim() ? postWorkTags.split(',').map((t) => t.trim()).filter(Boolean) : [postWorkGenre, postWorkCategory],
            status: postWorkStatus,
            visibility: postWorkVisibility,
            chapterTitle: finalChapterTitle,
            chapterContent: postWorkChapterContent.trim(),
          },
        },
      })

      if (result.success) {
        const wordCount = postWorkChapterContent.trim().split(/\s+/).filter(Boolean).length
        const authorId = result.authorId || (postWorkAuthorMode === 'mock' ? `mock-${Date.now()}` : (postWorkExistingUserId || `user-${Date.now()}`))
        const authorName = result.authorName || (postWorkAuthorMode === 'mock' ? mockAuthorName.trim() : (resolvedExistingName || 'Author'))
        const authorHandle = result.authorHandle || (postWorkAuthorMode === 'mock' ? finalMockHandle : (resolvedExistingHandle || authorName.toLowerCase().replace(/[^a-z0-9_-]/g, '')))
        const authorAvatar = result.authorAvatar || (postWorkAuthorMode === 'mock' ? (mockAuthorAvatar.trim() || PRESET_MOCK_AVATARS[0].url) : (resolvedExistingAvatar || '/unisex-avatar.svg'))
        const authorBio = result.authorBio || (postWorkAuthorMode === 'mock' ? (mockAuthorBio.trim() || 'Author on Stories by Relay') : (resolvedExistingBio || 'Author on Stories by Relay'))
        const authorLocation = result.authorLocation || (postWorkAuthorMode === 'mock' ? mockAuthorLocation.trim() || undefined : undefined)

        const newWork: Work = {
          id: result.workId || `admin-work-${Date.now()}`,
          title: postWorkTitle.trim(),
          subtitle: postWorkSubtitle.trim() || undefined,
          author: {
            id: authorId,
            name: authorName,
            handle: authorHandle,
            avatar: authorAvatar,
            bio: authorBio,
            location: authorLocation,
            worksCount: 1,
            followersCount: 0,
            totalReads: '0',
            verified: true,
          },
          cover: postWorkCover.trim() || PRESET_WORK_COVERS[0].url,
          category: postWorkCategory,
          categorySlug: postWorkCategory.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          genre: postWorkGenre,
          genreSlug: postWorkGenre.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          tags: postWorkTags.trim() ? postWorkTags.split(',').map((t) => t.trim()).filter(Boolean) : [postWorkGenre, postWorkCategory],
          language: 'English',
          status: postWorkStatus,
          visibility: postWorkVisibility,
          isMature: false,
          featured: true,
          trending: true,
          synopsis: postWorkSynopsis.trim(),
          fullDescription: postWorkFullDesc.trim() || postWorkSynopsis.trim(),
          chaptersCount: 1,
          publishedChaptersCount: 1,
          totalReads: '0',
          totalSaves: 0,
          ratingScore: 5.0,
          ratingCount: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          chapters: [
            {
              id: result.supabaseChapterId || `admin-ch-${Date.now()}-1`,
              number: 1,
              title: finalChapterTitle,
              status: 'published',
              wordCount,
              readTimeMinutes: Math.max(1, Math.ceil(wordCount / 220)),
              publishedAt: new Date().toISOString(),
              content: postWorkChapterContent.trim(),
            },
          ],
        }

        // Add to AppContext
        addAdminPostedWork(newWork)
        reloadWorksFromDb()

        // Locally update dashboardData so the user's authored works ledger reflects immediately
        if (dashboardData) {
          const updatedUsers = dashboardData.users.map((u) => {
            if (u.clerkId === postWorkExistingUserId || u.displayName.toLowerCase() === authorName.toLowerCase()) {
              return {
                ...u,
                works: [
                  {
                    id: newWork.id,
                    title: newWork.title,
                    slug: newWork.title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
                    description: newWork.synopsis,
                    status: newWork.status,
                    visibility: newWork.visibility,
                    chapterCount: 1,
                    wordCount,
                    viewCount: 0,
                    saveCount: 0,
                    createdAt: 'Just now',
                    categoryName: newWork.category,
                  },
                  ...u.works,
                ],
              }
            }
            return u
          })
          setDashboardData({
            ...dashboardData,
            users: updatedUsers,
            stats: {
              ...dashboardData.stats,
              totalWorks: dashboardData.stats.totalWorks + 1,
            },
          })
        }

        showToast(result.message)
        setShowPostWorkModal(false)
        resetPostWorkForm()

        // Background sync
        fetchDashboard(adminToken)
      } else {
        setPostWorkError(result.message || 'Failed to post work')
      }
    } catch (err: any) {
      console.error('[SecretAdminPanel] Post work failed:', err)
      setPostWorkError(err?.message || 'Server error while posting manuscript')
    } finally {
      setIsPostingWork(false)
    }
  }

  const resetPostChapterForm = () => {
    setTargetWorkForChapter(null)
    setPostChapterTitle('')
    setPostChapterSubtitle('')
    setPostChapterNumber(2)
    setPostChapterActNumber(1)
    setPostChapterGenre('Literary Fiction')
    setPostChapterCategory('Novels')
    setPostChapterMoodTag('')
    setPostChapterStatus('published')
    setPostChapterContent('')
    setPostChapterError(null)
  }

  const openPostChapterModal = (work: { id: string; title: string; chapterCount?: number; categoryName?: string }, authorName: string) => {
    resetPostChapterForm()
    const currentCount = work.chapterCount || 1
    const nextNumber = currentCount + 1

    // Determine estimated current act from existing chapter count (e.g., acts of ~5 chapters)
    const currentAct = Math.max(1, Math.ceil(nextNumber / 5))

    setTargetWorkForChapter({
      id: work.id,
      title: work.title,
      authorName,
      currentChaptersCount: currentCount,
      category: work.categoryName || 'Novels',
      genre: 'Literary Fiction',
    })
    setPostChapterNumber(nextNumber)
    setPostChapterActNumber(currentAct)
    setPostChapterTitle(`Part ${nextNumber}: `)
    setPostChapterCategory(work.categoryName || 'Novels')
    setShowPostChapterModal(true)
  }

  const handlePostChapter = async () => {
    setPostChapterError(null)

    if (!targetWorkForChapter) {
      setPostChapterError('No target manuscript selected')
      return
    }
    if (!postChapterTitle.trim()) {
      setPostChapterError('Part / Chapter title is required')
      return
    }
    if (!postChapterContent.trim()) {
      setPostChapterError('Part / Chapter manuscript text is required')
      return
    }
    if (!adminToken) {
      setPostChapterError('Administrative session expired. Please re-enter access key.')
      return
    }

    setIsPostingChapter(true)
    try {
      const result = await adminPostChapterServerFn({
        data: {
          adminToken,
          workId: targetWorkForChapter.id,
          workTitle: targetWorkForChapter.title,
          chapterNumber: postChapterNumber,
          actNumber: postChapterActNumber,
          title: postChapterTitle.trim(),
          subtitle: postChapterSubtitle.trim() || undefined,
          genre: postChapterGenre,
          category: postChapterCategory,
          moodTag: postChapterMoodTag.trim() || undefined,
          content: postChapterContent.trim(),
          status: postChapterStatus,
        },
      })

      if (result.success) {
        const words = postChapterContent.trim().split(/\s+/).filter(Boolean).length
        const readMinutes = Math.max(1, Math.ceil(words / 220))

        const newChapterObj: Chapter = {
          id: result.supabaseChapterId || result.chapterId || `admin-ch-${Date.now()}-${result.chapterNumber}`,
          number: result.chapterNumber,
          title: postChapterTitle.trim(),
          subtitle: postChapterSubtitle.trim() || undefined,
          actNumber: postChapterActNumber,
          actTitle: `Act ${postChapterActNumber === 1 ? 'I' : postChapterActNumber === 2 ? 'II' : postChapterActNumber === 3 ? 'III' : postChapterActNumber}`,
          status: postChapterStatus,
          wordCount: words,
          readTimeMinutes: readMinutes,
          publishedAt: new Date().toISOString(),
          content: postChapterContent.trim(),
        }

        // 1. Inject into client AppContext
        addAdminPostedChapter(targetWorkForChapter.id, newChapterObj)
        reloadWorksFromDb()

        // 2. Optimistically update local dashboardData user ledger
        if (dashboardData) {
          const updatedUsers = dashboardData.users.map((u) => {
            const hasWork = u.works.some((w) => w.id === targetWorkForChapter.id)
            if (!hasWork) return u

            return {
              ...u,
              works: u.works.map((w) => {
                if (w.id !== targetWorkForChapter.id) return w
                return {
                  ...w,
                  chapterCount: Math.max(w.chapterCount + 1, result.chapterNumber),
                  wordCount: w.wordCount + words,
                }
              }),
            }
          })

          setDashboardData({
            ...dashboardData,
            users: updatedUsers,
          })
        }

        showToast(result.message || `Part ${result.chapterNumber} published!`)
        setShowPostChapterModal(false)
        resetPostChapterForm()

        // Background sync
        fetchDashboard(adminToken)
      } else {
        setPostChapterError(result.message || 'Failed to publish part')
      }
    } catch (err: any) {
      console.error('[SecretAdminPanel] Post chapter failed:', err)
      setPostChapterError(err?.message || 'Server error while publishing part')
    } finally {
      setIsPostingChapter(false)
    }
  }

  // --- DIRECT MAILER MEMOS & HANDLERS (ANTI-SPAM HARDENED) ---
  const resolvedFromSender = useMemo(() => {
    switch (mailFromPreset) {
      case 'editorial':
        return 'HatchPen Editorial <editorial@hatchpen.com>'
      case 'team':
        return 'Syed from HatchPen <team@hatchpen.com>'
      case 'welcome':
        return 'HatchPen <welcome@hatchpen.com>'
      case 'notifications':
        return 'HatchPen Updates <notifications@hatchpen.com>'
      case 'custom': {
        const cleanPrefix = mailCustomPrefix.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '') || 'editorial'
        const cleanName = mailCustomName.trim() || 'HatchPen'
        return `${cleanName} <${cleanPrefix}@hatchpen.com>`
      }
      default:
        return 'HatchPen Editorial <editorial@hatchpen.com>'
    }
  }, [mailFromPreset, mailCustomPrefix, mailCustomName])

  // Real users with a valid email (excluding mock personas)
  const realUsersWithEmail = useMemo(() => {
    return unifiedUsers.filter((u) => !u.isMock && u.email && u.email.includes('@'))
  }, [unifiedUsers])

  const targetRecipientEmails = useMemo(() => {
    if (mailRecipientsMode === 'all') {
      return realUsersWithEmail.map((u) => u.email.trim().toLowerCase())
    }
    return mailCustomRecipients
      .split(/[\n,;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter((e) => e && e.includes('@'))
  }, [mailRecipientsMode, mailCustomRecipients, realUsersWithEmail])

  // Anti-Spam Subject Analyzer
  const spamAnalysis = useMemo(() => {
    const warnings: string[] = []
    const sub = mailSubject.trim()
    if (!sub) return { score: 100, warnings: [], isClean: true }

    if (sub.length > 5 && sub === sub.toUpperCase() && /[A-Z]/.test(sub)) {
      warnings.push('Subject is in ALL CAPS — high spam trigger risk')
    }
    if (/[!]{2,}|\?{2,}|\${2,}/.test(sub)) {
      warnings.push('Avoid repetitive punctuation like "!!!" or "$$$"')
    }
    const triggerWords = ['free', 'guarantee', 'urgent', 'winner', 'click here', 'act now', 'limited time', 'buy now', 'cash', 'earn']
    const matchedWords = triggerWords.filter((w) => new RegExp(`\\b${w}\\b`, 'i').test(sub))
    if (matchedWords.length > 0) {
      warnings.push(`Contains spam-associated trigger words: ${matchedWords.join(', ')}`)
    }

    const score = Math.max(20, 100 - warnings.length * 25)
    return {
      score,
      warnings,
      isClean: warnings.length === 0,
    }
  }, [mailSubject])

  const handleSendTestEmailToMyself = async () => {
    if (!adminToken) return
    if (!mailSubject.trim()) {
      showToast('Please enter an email subject first')
      return
    }
    if (!mailBody.trim()) {
      showToast('Please enter message body first')
      return
    }

    const testEmail = 'zaidi.yam5@gmail.com'
    setIsSendingTestMail(true)
    try {
      const res = await adminSendEmailServerFn({
        data: {
          adminToken,
          recipients: [testEmail],
          subject: mailSubject.trim(),
          headline: mailHeadline.trim() || undefined,
          message: mailBody.trim(),
          ctaText: mailCtaText.trim() || undefined,
          ctaUrl: mailCtaUrl.trim() || undefined,
          fromSender: resolvedFromSender,
          replyTo: mailReplyTo.trim() || 'welcome@hatchpen.com',
          layoutMode: mailLayoutMode,
        },
      })
      if (res.success) {
        showToast(`Test email successfully delivered to ${testEmail}!`)
      }
    } catch (err: any) {
      showToast(`Failed to send test email: ${err?.message || 'Unknown error'}`)
    } finally {
      setIsSendingTestMail(false)
    }
  }

  const handleSendDirectEmail = async () => {
    if (!adminToken) return
    if (targetRecipientEmails.length === 0) {
      showToast('Please provide at least one valid recipient email.')
      return
    }
    if (!mailSubject.trim()) {
      showToast('Please enter a subject line.')
      return
    }
    if (!mailBody.trim()) {
      showToast('Please write your message body.')
      return
    }

    if (mailRecipientsMode === 'all') {
      const confirmed = window.confirm(
        `Are you sure you want to broadcast this email to ALL ${targetRecipientEmails.length} registered HatchPen users?`
      )
      if (!confirmed) return
    }

    setIsSendingMail(true)
    setMailSendResult(null)
    try {
      const res = await adminSendEmailServerFn({
        data: {
          adminToken,
          recipients: targetRecipientEmails,
          subject: mailSubject.trim(),
          headline: mailHeadline.trim() || undefined,
          message: mailBody.trim(),
          ctaText: mailCtaText.trim() || undefined,
          ctaUrl: mailCtaUrl.trim() || undefined,
          fromSender: resolvedFromSender,
          replyTo: mailReplyTo.trim() || 'welcome@hatchpen.com',
          layoutMode: mailLayoutMode,
        },
      })

      if (res.success) {
        setMailSendResult({
          success: true,
          message: `Dispatched to ${res.recipientsCount} recipient(s)! (Resend ID: ${res.id || 'ok'})`,
          count: res.recipientsCount,
          id: res.id,
        })
        showToast(`Email dispatched to ${res.recipientsCount} recipient(s)!`)
      }
    } catch (err: any) {
      setMailSendResult({
        success: false,
        message: err?.message || 'Error dispatching email via Resend',
      })
      showToast(`Failed to send email: ${err?.message || 'Error'}`)
    } finally {
      setIsSendingMail(false)
    }
  }

  // Loading Session Gate
  if (isVerifyingSession) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 space-y-4">
        <RefreshCw className="h-8 w-8 text-[var(--ink-primary)] animate-spin" />
        <p className="font-mono text-xs text-[var(--ink-muted)]">
          Verifying administrative credentials...
        </p>
      </div>
    )
  }

  // UN-AUTHENTICATED: ADMIN LOGIN SCREEN
  if (!isAuthenticated) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center p-4 sm:p-6 lg:p-8">
        <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-10 shadow-xl space-y-8">
          
          {/* Header Icon & Title */}
          <div className="text-center space-y-3">
            <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] shadow-xs">
              <Lock className="h-6 w-6 stroke-[1.75]" />
            </div>
            
            <div className="space-y-1">
              <span className="font-mono text-[10px] uppercase tracking-widest text-rose-600 dark:text-rose-400 font-bold">
                Restricted Clearance
              </span>
              <h1 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--ink-primary)]">
                Secret Admin Gateway
              </h1>
              <p className="text-xs text-[var(--ink-muted)] leading-relaxed max-w-xs mx-auto">
                Authentication is required to inspect user registries, manuscript archives, and execute database purge actions.
              </p>
            </div>
          </div>

          {/* Login Form */}
          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-mono font-medium text-[var(--ink-secondary)]">
                Administrative Access Key
              </label>
              <div className="relative">
                <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--ink-muted)]" />
                <input
                  type={showPasskey ? 'text' : 'password'}
                  value={passkeyInput}
                  onChange={(e) => {
                    setPasskeyInput(e.target.value)
                    if (loginError) setLoginError(null)
                  }}
                  placeholder="Enter admin secret key"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-10 pr-10 py-2.5 text-xs font-mono text-[var(--ink-primary)] placeholder-[var(--ink-faint)] focus:outline-none focus:border-[var(--ink-primary)] focus:ring-1 focus:ring-[var(--ink-primary)] transition-all"
                  autoFocus
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPasskey(!showPasskey)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                  tabIndex={-1}
                >
                  {showPasskey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {loginError && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs font-mono text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isLoggingIn}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--ink-primary)] bg-[var(--ink-primary)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-contrast)] hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50 shadow-xs"
            >
              {isLoggingIn ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  <span>Verifying Key...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" />
                  <span>Authorize Admin Session</span>
                </>
              )}
            </button>
          </form>

          {/* Environmental Hint */}
          <div className="rounded-lg bg-[var(--bg-subtle)] p-3 border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--ink-muted)] text-center">
            Configured via <code className="text-[var(--ink-primary)]">ADMIN_SECRET_KEY</code>
          </div>

        </div>
      </div>
    )
  }

  // AUTHENTICATED: SECRET ADMIN DASHBOARD
  return (
    <div className="min-h-screen py-10 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-10">
      
      {/* ADMIN HERO HEADER */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-8 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 font-mono text-xs font-semibold uppercase tracking-wider border border-rose-500/20">
                <ShieldAlert className="h-3.5 w-3.5" />
                Root Authority
              </span>
              <span className="text-[var(--ink-faint)] font-mono text-xs">•</span>
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-mono text-xs font-medium">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                Authenticated Session
              </span>
              <span className="text-[var(--ink-faint)] font-mono text-xs">•</span>
              <span className="font-mono text-xs text-[var(--ink-muted)]">/secret-adminpanel</span>
            </div>
            
            <h1 className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--ink-primary)]">
              Folio Registry & Identity Control
            </h1>
            
            <p className="text-xs sm:text-sm text-[var(--ink-muted)] max-w-2xl leading-relaxed">
              Administrative view of all registered accounts, manuscript archives, active reading progress, and reader interests across Clerk authentication and Supabase PostgreSQL.
            </p>
          </div>

          {/* Quick Admin Actions (Post Work, Add Part, Refresh & Logout) */}
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              onClick={() => openPostWorkModal()}
              title="Post a new manuscript as admin"
            >
              Post Manuscript
            </Button>

            <Button
              variant="outline"
              size="sm"
              leftIcon={<FileText className="h-3.5 w-3.5" />}
              onClick={() => {
                // Find first available work or prompt
                const firstUserWithWork = unifiedUsers.find(u => u.works.length > 0)
                const firstWork = firstUserWithWork?.works[0]
                if (firstWork && firstUserWithWork) {
                  openPostChapterModal(firstWork, firstUserWithWork.displayName)
                } else if (allWorks.length > 0) {
                  const fallbackWork = allWorks[0]
                  openPostChapterModal({
                    id: fallbackWork.id,
                    title: fallbackWork.title,
                    chapterCount: fallbackWork.chaptersCount || fallbackWork.chapters.length,
                    categoryName: fallbackWork.category,
                  }, fallbackWork.author.name)
                } else {
                  showToast('Please create a manuscript first before adding parts')
                }
              }}
              title="Add a new chapter / part to an existing manuscript"
            >
              Add Part
            </Button>

            <button
              onClick={() => adminToken && fetchDashboard(adminToken, true)}
              disabled={refreshing}
              className="inline-flex items-center gap-2 rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-mono font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] transition-all cursor-pointer shadow-2xs disabled:opacity-50"
              title="Re-query Clerk & Supabase"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Syncing...' : 'Refresh'}</span>
            </button>

            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2 text-xs font-mono font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-all cursor-pointer shadow-2xs"
              title="Sign Out of Admin Panel"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </div>

        {/* METRIC STRIP */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-8 pt-6 border-t border-[var(--border-subtle)]">
          <div className="p-4 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-mono text-[var(--ink-muted)]">
              <Users className="h-3.5 w-3.5" />
              <span>Registered Users</span>
            </div>
            <p className="font-serif text-2xl font-bold text-[var(--ink-primary)]">
              {unifiedUsers.length}
            </p>
          </div>

          <div className="p-4 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-mono text-[var(--ink-muted)]">
              <BookOpen className="h-3.5 w-3.5" />
              <span>Authored Works</span>
            </div>
            <p className="font-serif text-2xl font-bold text-[var(--ink-primary)]">
              {unifiedUsers.reduce((acc, u) => acc + u.works.length, 0)}
            </p>
          </div>

          <div className="p-4 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-mono text-[var(--ink-muted)]">
              <Clock className="h-3.5 w-3.5" />
              <span>Active Reading Sessions</span>
            </div>
            <p className="font-serif text-2xl font-bold text-[var(--ink-primary)]">
              {unifiedUsers.reduce((acc, u) => acc + u.readingProgress.length, 0)}
            </p>
          </div>

          <div className="p-4 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-mono text-[var(--ink-muted)]">
              <Database className="h-3.5 w-3.5" />
              <span>Dual Storage Status</span>
            </div>
            <p className="font-serif text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              Synced
            </p>
          </div>
        </div>

        {/* SECTION NAVIGATION TABS: WORKS DIRECTORY vs USER REGISTRY */}
        <div className="flex flex-wrap items-center gap-2 mt-6 border-b border-[var(--border-subtle)]">
          <button
            onClick={() => setActiveAdminSection('works')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-mono font-medium border-b-2 transition-all cursor-pointer ${
              activeAdminSection === 'works'
                ? 'border-[var(--ink-primary)] text-[var(--ink-primary)] font-bold'
                : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <BookOpen className="h-4 w-4" />
            <span>Works Directory (Table)</span>
            <span className="ml-1 rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] text-[var(--ink-muted)]">
              {combinedAdminWorks.length}
            </span>
          </button>

          <button
            onClick={() => setActiveAdminSection('users')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-mono font-medium border-b-2 transition-all cursor-pointer ${
              activeAdminSection === 'users'
                ? 'border-[var(--ink-primary)] text-[var(--ink-primary)] font-bold'
                : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Users className="h-4 w-4" />
            <span>Users & Accounts</span>
            <span className="ml-1 rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] text-[var(--ink-muted)]">
              {unifiedUsers.length}
            </span>
          </button>

          <button
            onClick={() => setActiveAdminSection('mailer')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-mono font-medium border-b-2 transition-all cursor-pointer ${
              activeAdminSection === 'mailer'
                ? 'border-[var(--ink-primary)] text-[var(--ink-primary)] font-bold'
                : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Mail className="h-4 w-4" />
            <span>Direct Mailer</span>
            <span className="ml-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 px-2 py-0.5 text-[10px] font-mono font-semibold">
              Anti-Spam Verified
            </span>
          </button>

          <button
            onClick={() => setActiveAdminSection('inspectlet')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-mono font-medium border-b-2 transition-all cursor-pointer ${
              activeAdminSection === 'inspectlet'
                ? 'border-[var(--ink-primary)] text-[var(--ink-primary)] font-bold'
                : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Video className="h-4 w-4" />
            <span>Inspectlet Controls</span>
            {inspectletSettings?.exclusions && inspectletSettings.exclusions.length > 0 && (
              <span className="ml-1 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-800 px-2 py-0.5 text-[10px] font-mono font-semibold">
                {inspectletSettings.exclusions.length} Excluded
              </span>
            )}
          </button>

          <button
            onClick={() => {
              setActiveAdminSection('indexing')
              void loadIndexNowStatus()
            }}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-mono font-medium border-b-2 transition-all cursor-pointer ${
              activeAdminSection === 'indexing'
                ? 'border-[var(--ink-primary)] text-[var(--ink-primary)] font-bold'
                : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Radio className="h-4 w-4 text-[var(--accent)]" />
            <span>SEO &amp; IndexNow</span>
            <span className="ml-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 px-2 py-0.5 text-[10px] font-mono font-semibold">
              Live Real-Time
            </span>
          </button>

          <button
            onClick={() => {
              setActiveAdminSection('contests')
              void loadAdminContest()
            }}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-mono font-medium border-b-2 transition-all cursor-pointer ${
              activeAdminSection === 'contests'
                ? 'border-[var(--ink-primary)] text-[var(--ink-primary)] font-bold'
                : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Trophy className="h-4 w-4 text-amber-500" />
            <span>Monthly Contests</span>
            <span className="ml-1 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 px-2 py-0.5 text-[10px] font-mono font-semibold">
              {adminContestData?.contest
                ? `${adminContestData.activeEntriesCount ?? 0} Active`
                : '₹2,000 Payout'}
            </span>
          </button>

          <button
            onClick={() => {
              setActiveAdminSection('company-requests')
              void loadCompanyAccessRequests()
            }}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-mono font-medium border-b-2 transition-all cursor-pointer ${
              activeAdminSection === 'company-requests'
                ? 'border-[var(--ink-primary)] text-[var(--ink-primary)] font-bold'
                : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Building2 className="h-4 w-4 text-[var(--accent)]" />
            <span>Article Studio Requests</span>
            {companyRequests.filter((r) => r.status === 'pending').length > 0 && (
              <span className="ml-1 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 px-2 py-0.5 text-[10px] font-mono font-semibold">
                {companyRequests.filter((r) => r.status === 'pending').length} Pending
              </span>
            )}
          </button>
        </div>
      </section>

      {/* SECTION CONTENT: WORKS DIRECTORY TABLE vs USERS LIST */}
      {activeAdminSection === 'works' ? (
        <section className="space-y-4">
          {/* Works Directory Summary KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
                <span>Catalog Scope</span>
                <BookOpen className="h-3.5 w-3.5 text-[var(--ink-faint)]" />
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-mono font-bold text-[var(--ink-primary)]">
                  {(worksTotalCount || combinedAdminWorks.length).toLocaleString()}
                </span>
                <span className="text-[11px] font-mono text-[var(--ink-muted)]">manuscripts</span>
              </div>
              <div className="mt-1 text-[10px] font-mono text-[var(--ink-muted)]">
                {worksDirectorySummary.publicCount} public • {worksDirectorySummary.draftCount} draft
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
                <span>Loaded Reach</span>
                <BarChart3 className="h-3.5 w-3.5 text-amber-500" />
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-mono font-bold text-[var(--ink-primary)]">
                  {worksDirectorySummary.totalReads.toLocaleString()}
                </span>
                <span className="text-[11px] font-mono text-[var(--ink-muted)]">reads</span>
              </div>
              <div className="mt-1 text-[10px] font-mono text-[var(--ink-muted)]">
                {worksDirectorySummary.totalImpr.toLocaleString()} impressions
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
                <span>Reader Signals</span>
                <Heart className="h-3.5 w-3.5 text-rose-500" />
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-mono font-bold text-[var(--ink-primary)]">
                  {formatHeartCount(worksDirectorySummary.totalHearts, true)}
                </span>
                <span className="text-[11px] font-mono text-[var(--ink-muted)]">hearts</span>
              </div>
              <div className="mt-1 text-[10px] font-mono text-[var(--ink-muted)]">
                {worksDirectorySummary.totalSaves.toLocaleString()} library saves
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
                <span>Editorial Curation</span>
                <Flame className="h-3.5 w-3.5 text-amber-500" />
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-mono font-bold text-[var(--ink-primary)]">
                  {worksDirectorySummary.pinnedCount}
                </span>
                <span className="text-[11px] font-mono text-[var(--ink-muted)]">trending pins</span>
              </div>
              <div className="mt-1 text-[10px] font-mono text-[var(--ink-muted)]">
                {worksDirectorySummary.hitsCount} HatchPen Hits
              </div>
            </div>
          </div>

          {/* Unified Filter, Search & Sort Bar */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 shadow-2xs space-y-3">
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--ink-muted)]" />
                <input
                  type="text"
                  value={worksSearchQuery}
                  onChange={(e) => setWorksSearchQuery(e.target.value)}
                  placeholder="Search by title, @handle, author, /slug, category, or UUID..."
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-10 pr-9 py-2 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-muted)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                />
                {worksSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setWorksSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                    title="Clear search"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <select
                  value={worksSortBy}
                  onChange={(e) => setWorksSortBy(e.target.value as any)}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] cursor-pointer"
                  aria-label="Sort manuscripts"
                >
                  <option value="default">Sort: Default Order</option>
                  <option value="published_desc">Sort: Latest Published</option>
                  <option value="edited_desc">Sort: Recently Edited</option>
                  <option value="views_desc">Sort: Highest Reads</option>
                  <option value="impressions_desc">Sort: Highest Impressions</option>
                  <option value="saves_desc">Sort: Highest Saves</option>
                  <option value="hearts_desc">Sort: Highest Hearts</option>
                </select>

                <span className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--ink-secondary)]">
                  {filteredAdminWorks.length} / {combinedAdminWorks.length} shown
                </span>

                <button
                  type="button"
                  onClick={() => adminToken && fetchWorks(adminToken, worksPage)}
                  disabled={loadingWorks}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] transition-all cursor-pointer disabled:opacity-50"
                  title="Reload works table"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingWorks ? 'animate-spin' : ''}`} />
                  <span>Reload</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <div className="flex flex-wrap items-center gap-2">
                {/* Author Origin Filter */}
                <div className="flex items-center gap-1 bg-[var(--bg-subtle)] p-0.5 rounded-lg border border-[var(--border-subtle)]">
                  <button
                    type="button"
                    onClick={() => setWorksFilter('all')}
                    className={`px-2.5 py-1 rounded text-[11px] font-mono transition-all cursor-pointer ${
                      worksFilter === 'all'
                        ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold shadow-2xs'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    All ({combinedAdminWorks.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorksFilter('real')}
                    className={`px-2.5 py-1 rounded text-[11px] font-mono transition-all cursor-pointer ${
                      worksFilter === 'real'
                        ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold shadow-2xs'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    Real Users ({combinedAdminWorks.filter((w) => !w.author.isMock).length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorksFilter('mock')}
                    className={`px-2.5 py-1 rounded text-[11px] font-mono transition-all cursor-pointer ${
                      worksFilter === 'mock'
                        ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold shadow-2xs'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    Mock ({combinedAdminWorks.filter((w) => w.author.isMock).length})
                  </button>
                </div>

                {/* Visibility Filter Pills */}
                <div className="flex items-center gap-1 bg-[var(--bg-subtle)] p-0.5 rounded-lg border border-[var(--border-subtle)]">
                  {(['all', 'public', 'unlisted', 'draft'] as const).map((vis) => (
                    <button
                      key={vis}
                      type="button"
                      onClick={() => setWorksVisibilityFilter(vis)}
                      className={`px-2 py-1 rounded text-[11px] font-mono capitalize transition-all cursor-pointer ${
                        worksVisibilityFilter === vis
                          ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold shadow-2xs'
                          : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      {vis === 'all' ? 'All Visibility' : vis}
                    </button>
                  ))}
                </div>

                {/* Status Filter Pills */}
                <div className="flex items-center gap-1 bg-[var(--bg-subtle)] p-0.5 rounded-lg border border-[var(--border-subtle)]">
                  {(['all', 'ongoing', 'completed'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setWorksStatusFilter(st)}
                      className={`px-2 py-1 rounded text-[11px] font-mono capitalize transition-all cursor-pointer ${
                        worksStatusFilter === st
                          ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold shadow-2xs'
                          : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      {st === 'all' ? 'All Status' : st}
                    </button>
                  ))}
                </div>
              </div>

              {(worksSearchQuery ||
                worksFilter !== 'all' ||
                worksVisibilityFilter !== 'all' ||
                worksStatusFilter !== 'all' ||
                worksSortBy !== 'default') && (
                <button
                  type="button"
                  onClick={() => {
                    setWorksSearchQuery('')
                    setWorksFilter('all')
                    setWorksVisibilityFilter('all')
                    setWorksStatusFilter('all')
                    setWorksSortBy('default')
                  }}
                  className="text-[11px] font-mono text-[var(--ink-muted)] hover:text-[var(--ink-primary)] underline cursor-pointer"
                >
                  Reset Filters
                </button>
              )}
            </div>
          </div>

          {/* Clean 6-Column Works Directory Table */}
          <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xs">
            <table className="w-full text-left border-collapse min-w-[1060px]">
              <thead>
                <tr className="sticky top-0 z-10 border-b border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[10px] font-mono uppercase tracking-wider text-[var(--ink-secondary)] shadow-2xs">
                  <th className="py-3 px-4 font-semibold min-w-[290px] w-[31%]">Manuscript</th>
                  <th className="py-3 px-4 font-semibold min-w-[165px]">Author</th>
                  <th className="py-3 px-4 font-semibold min-w-[195px]">Published / Last Edit</th>
                  <th className="py-3 px-4 font-semibold text-right min-w-[155px]">Reach (Reads / Impr)</th>
                  <th className="py-3 px-4 font-semibold text-right min-w-[145px]">Engagement</th>
                  <th className="py-3 px-4 font-semibold text-right min-w-[235px]">Curation &amp; Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-xs font-mono">
                {loadingWorks ? (
                  <tr>
                    <td colSpan={6} className="py-16 text-center text-[var(--ink-muted)] font-mono">
                      <RefreshCw className="h-6 w-6 mx-auto mb-2 animate-spin text-[var(--ink-faint)]" />
                      Loading manuscripts...
                    </td>
                  </tr>
                ) : filteredAdminWorks.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-[var(--ink-muted)] font-mono">
                      No manuscripts match the current filters.
                    </td>
                  </tr>
                ) : (
                  filteredAdminWorks.map((work) => {
                    const matchedMock = allWorks.find(
                      (m) =>
                        m.id === work.id ||
                        m.title?.toLowerCase().trim() === work.title?.toLowerCase().trim()
                    )
                    const effectiveSaves = Math.max(
                      0,
                      Number(
                        work.saveCount ??
                          (work as any).totalSaves ??
                          (work as any).save_count ??
                          matchedMock?.totalSaves ??
                          (matchedMock as any)?.saveCount ??
                          0
                      )
                    )
                    const visibilityLabel = (work.visibility || 'public').toLowerCase()

                    return (
                      <tr
                        key={work.id}
                        className="hover:bg-[var(--bg-subtle)]/55 transition-colors align-top"
                      >
                        {/* 1. Manuscript Identity & Taxonomic Badges */}
                        <td className="py-3.5 px-4 font-serif text-sm text-[var(--ink-primary)] min-w-[290px]">
                          <div className="flex items-start gap-3">
                            <button
                              type="button"
                              onClick={() => openChangeCoverModal(work)}
                              className="relative h-14 w-10 shrink-0 rounded-md overflow-hidden border border-[var(--border-subtle)] hover:border-[var(--ink-primary)] transition-all group/cover cursor-pointer bg-[var(--bg-subtle)] shadow-2xs mt-0.5"
                              title="Click to change cover image"
                            >
                              {work.cover ? (
                                <img
                                  src={work.cover}
                                  alt=""
                                  className="h-full w-full object-cover group-hover/cover:scale-105 transition-transform"
                                />
                              ) : (
                                <div className="h-full w-full flex items-center justify-center text-[var(--ink-muted)]">
                                  <BookOpen className="h-4 w-4" />
                                </div>
                              )}
                              <div className="absolute inset-0 bg-black/45 opacity-0 group-hover/cover:opacity-100 transition-opacity flex items-center justify-center text-white">
                                <Camera className="h-3.5 w-3.5" />
                              </div>
                            </button>

                            <div className="min-w-0 flex-1 space-y-1.5">
                              <Link
                                to="/admin-work-editor/$workId"
                                params={{ workId: work.id }}
                                className="block hover:underline text-[var(--ink-primary)] font-serif text-sm font-semibold leading-snug cursor-pointer"
                                title={`Open Editor for "${work.title}"`}
                              >
                                <span className="line-clamp-1">{work.title}</span>
                              </Link>

                              <div className="text-[10px] font-mono text-[var(--ink-muted)] truncate" title={work.slug || work.id}>
                                /{work.slug || work.id}
                              </div>

                              <div className="flex flex-wrap items-center gap-1 text-[9px] font-mono">
                                <span
                                  className={`px-1.5 py-0.5 rounded border uppercase font-semibold ${
                                    visibilityLabel === 'public'
                                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                                      : visibilityLabel === 'draft'
                                        ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20'
                                        : 'bg-[var(--bg-subtle)] text-[var(--ink-muted)] border-[var(--border-subtle)]'
                                  }`}
                                >
                                  {visibilityLabel}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--ink-secondary)] uppercase">
                                  {work.status}
                                </span>
                                {work.categoryName && (
                                  <span className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--ink-muted)]">
                                    {work.categoryName}
                                  </span>
                                )}
                                <span className="px-1.5 py-0.5 text-[var(--ink-faint)]">
                                  {work.chapterCount || 0} ch · {(work.wordCount || 0).toLocaleString()} w
                                </span>
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* 2. Author */}
                        <td className="py-3.5 px-4 text-[var(--ink-primary)] min-w-[165px]">
                          <div className="flex items-center gap-2.5 pt-0.5">
                            <UnisexAvatar
                              src={work.author.avatar || undefined}
                              name={work.author.name}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="font-medium text-xs text-[var(--ink-primary)] leading-tight flex items-center gap-1.5 truncate">
                                <span className="truncate">{work.author.name}</span>
                                {work.author.isMock && (
                                  <span className="inline-block px-1 rounded text-[9px] font-mono font-semibold bg-purple-100 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300 shrink-0">
                                    Mock
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-[var(--ink-muted)] font-mono truncate">
                                @{work.author.handle}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* 3. Published & Last Editorial Edit */}
                        <td className="py-3.5 px-4 text-[var(--ink-muted)] text-[11px] min-w-[195px]">
                          <div className="space-y-1.5 leading-tight pt-0.5">
                            <div
                              className="flex items-center gap-1.5"
                              title={`First Published: ${formatAdminDateTime(work.publishedAt)} | Last Published: ${formatAdminDateTime(work.lastPublishedAt)} | Created: ${formatAdminDateTime(work.createdAt || work.postedAt)}`}
                            >
                              <Globe className={`h-3 w-3 shrink-0 ${work.publishedAt ? 'text-emerald-500' : 'text-amber-500'}`} />
                              {work.publishedAt ? (
                                <span className="text-[var(--ink-primary)] font-medium">
                                  {formatAdminDateTime(work.publishedAt)}
                                </span>
                              ) : (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-semibold">
                                  Unpublished Draft
                                </span>
                              )}
                            </div>

                            <div
                              className="flex items-start gap-1.5 text-[10px]"
                              title={`Last Editorial Edit: ${formatAdminDateTime(work.lastEditedAt)}${work.lastEditSummary ? ` (${work.lastEditSummary})` : ''}`}
                            >
                              <Edit3 className="h-3 w-3 shrink-0 text-amber-500 mt-0.5" />
                              <div className="min-w-0">
                                <div className="text-[var(--ink-secondary)]">
                                  {work.lastEditedAt
                                    ? `${formatRelativeTimeShort(work.lastEditedAt)} · ${formatAdminDateTime(work.lastEditedAt)}`
                                    : '—'}
                                </div>
                                {work.lastEditSummary && (
                                  <div className="text-[9px] text-[var(--ink-faint)] truncate max-w-[170px]">
                                    {work.lastEditSummary}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* 4. Reach (Reads + Editable Impressions) */}
                        <td className="py-3.5 px-4 text-right min-w-[155px]">
                          <div className="inline-flex flex-col items-stretch gap-1.5 w-[142px]">
                            <button
                              type="button"
                              onClick={() => openActsAnalyticsModal(work)}
                              className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold text-[var(--ink-primary)] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] hover:border-[var(--ink-primary)] hover:bg-[var(--bg-canvas)] transition cursor-pointer"
                              title={`${work.viewCount.toLocaleString()} reads • Click for Acts & Chapters breakdown`}
                            >
                              <span className="inline-flex items-center gap-1 text-[var(--ink-muted)] font-normal text-[10px]">
                                <Eye className="h-3 w-3" />
                                Views
                              </span>
                              <span>{work.viewCount.toLocaleString()}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setSelectedWorkForImpressions(work)}
                              className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold text-[var(--ink-primary)] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] hover:border-amber-500 hover:bg-[var(--bg-canvas)] transition cursor-pointer"
                              title={`${(work.impressionCount || 0).toLocaleString()} impressions • Click to adjust impressions`}
                            >
                              <span className="inline-flex items-center gap-1 text-[var(--ink-muted)] font-normal text-[10px]">
                                <BarChart3 className="h-3 w-3 text-amber-500" />
                                Impr
                              </span>
                              <span>{(work.impressionCount || 0).toLocaleString()}</span>
                            </button>
                          </div>
                        </td>

                        {/* 5. Engagement (Editable Hearts + Editable Saves) */}
                        <td className="py-3.5 px-4 text-right min-w-[145px]">
                          <div className="inline-flex flex-col items-stretch gap-1.5 w-[132px]">
                            <button
                              type="button"
                              onClick={() => {
                                const matched = allWorks.find((w) => w.id === work.id) || {
                                  ...work,
                                  likeCount: work.likeCount || 0,
                                  chapters: [],
                                }
                                setSelectedWorkForHearts(matched)
                              }}
                              className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold text-[var(--ink-primary)] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] hover:border-[var(--ink-primary)] hover:bg-[var(--bg-canvas)] transition cursor-pointer"
                              title={`${formatHeartCount(work.likeCount, false)} hearts • Click to adjust`}
                            >
                              <span className="inline-flex items-center gap-1 text-[var(--ink-muted)] font-normal text-[10px]">
                                <Heart className="h-3 w-3 fill-current text-[var(--ink-primary)]" />
                                Hearts
                              </span>
                              <span>{formatHeartCount(work.likeCount, true)}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                const matched = matchedMock || work
                                setSelectedWorkForSaves({
                                  ...work,
                                  ...matched,
                                  id: work.id,
                                  title: work.title,
                                  saveCount: effectiveSaves,
                                  totalSaves: effectiveSaves,
                                })
                              }}
                              className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold text-[var(--ink-primary)] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] hover:border-[var(--ink-primary)] hover:bg-[var(--bg-canvas)] transition cursor-pointer"
                              title={`${effectiveSaves.toLocaleString()} library saves • Click to adjust`}
                            >
                              <span className="inline-flex items-center gap-1 text-[var(--ink-muted)] font-normal text-[10px]">
                                <Bookmark className="h-3 w-3 fill-current text-[var(--ink-primary)]" />
                                Saves
                              </span>
                              <span>{effectiveSaves.toLocaleString()}</span>
                            </button>
                          </div>
                        </td>

                        {/* 6. Curation & Actions */}
                        <td className="py-3.5 px-4 text-right min-w-[235px]">
                          <div className="inline-flex flex-col items-end gap-1.5">
                            {/* Primary Actions Row */}
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedWorkForDetails(work)}
                                className="inline-flex items-center gap-1 rounded-md bg-[var(--ink-primary)] text-[var(--accent-contrast)] px-2.5 py-1 text-[11px] font-mono font-semibold hover:opacity-90 cursor-pointer shadow-2xs"
                                title={`Inspect full details, chapters, metrics & audit logs for "${work.title}"`}
                              >
                                <FileSearch className="h-3 w-3" />
                                <span>Details</span>
                              </button>

                              <Link
                                to="/admin-work-editor/$workId"
                                params={{ workId: work.id }}
                                className="inline-flex items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-mono font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] no-underline cursor-pointer"
                                title="Edit manuscript fields, acts, and chapters"
                              >
                                <Edit className="h-3 w-3" />
                                <span>Edit</span>
                              </Link>

                              <button
                                type="button"
                                onClick={() =>
                                  openPostChapterModal(
                                    { id: work.id, title: work.title },
                                    work.author.name
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-1 text-[11px] font-mono font-medium text-[var(--ink-primary)] hover:border-[var(--ink-primary)] cursor-pointer"
                                title={`Add chapter to ${work.title}`}
                              >
                                <Plus className="h-3 w-3" />
                                <span>Part</span>
                              </button>
                            </div>

                            {/* Quick Curation & Utility Toggles Row */}
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                disabled={togglingTrendingWorkId === work.id}
                                onClick={() => handleToggleTrending(work)}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono transition-all cursor-pointer border ${
                                  work.trendingMarkedByAdmin
                                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/40 font-semibold'
                                    : 'bg-[var(--bg-subtle)] text-[var(--ink-muted)] border-[var(--border-subtle)] hover:text-[var(--ink-primary)]'
                                }`}
                                title={
                                  work.trendingMarkedByAdmin
                                    ? `Pinned to Trending • Click to unpin`
                                    : `Pin "${work.title}" to Trending`
                                }
                              >
                                <TrendingUp className="h-2.5 w-2.5" />
                                <span>{work.trendingMarkedByAdmin ? 'Pinned' : 'Pin'}</span>
                              </button>

                              <button
                                type="button"
                                disabled={togglingHitWorkId === work.id}
                                onClick={() => handleToggleHatchpenHit(work)}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono transition-all cursor-pointer border ${
                                  work.isHatchpenHit
                                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/40 font-semibold'
                                    : 'bg-[var(--bg-subtle)] text-[var(--ink-muted)] border-[var(--border-subtle)] hover:text-[var(--ink-primary)]'
                                }`}
                                title={
                                  work.isHatchpenHit
                                    ? `Featured in HatchPen Hits • Click to remove`
                                    : `Feature "${work.title}" in HatchPen Hits`
                                }
                              >
                                <Flame className="h-2.5 w-2.5" />
                                <span>Hit</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => openChangeCoverModal(work)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[10px] font-mono text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:border-[var(--ink-primary)] cursor-pointer"
                                title={`Change cover for "${work.title}"`}
                              >
                                <Camera className="h-2.5 w-2.5" />
                                <span>Cover</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => openReassignModal(work)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-purple-500/30 bg-purple-500/10 text-[10px] font-mono text-purple-500 hover:bg-purple-500/20 cursor-pointer"
                                title={`Reassign ownership of "${work.title}"`}
                              >
                                <UserCheck className="h-2.5 w-2.5" />
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls (50 per page) */}
          {worksTotalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs font-mono">
              <span className="text-[var(--ink-muted)]">
                Page {worksPage} of {worksTotalPages} ({worksTotalCount} total manuscripts)
              </span>
              <div className="flex items-center gap-2">
                <button
                  disabled={worksPage <= 1 || loadingWorks}
                  onClick={() => adminToken && fetchWorks(adminToken, worksPage - 1)}
                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                <button
                  disabled={worksPage >= worksTotalPages || loadingWorks}
                  onClick={() => adminToken && fetchWorks(adminToken, worksPage + 1)}
                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>
      ) : activeAdminSection === 'users' ? (
        <>
          {/* ACTIVE USERS TRACKING STATS BANNER (ADMIN STRICT) */}
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-2xs flex items-center justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                  </span>
                  <span className="font-mono text-xs uppercase tracking-wider text-[var(--ink-muted)]">
                    Live Online Now
                  </span>
                </div>
                <p className="font-serif text-2xl font-bold text-[var(--ink-primary)]">
                  {unifiedUsers.filter((u) => u.activeStatus === 'online').length}
                </p>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Active within the last 5 minutes
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveFilter('online')}
                className="text-xs font-mono font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                Filter &rarr;
              </button>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-2xs flex items-center justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500"></span>
                  <span className="font-mono text-xs uppercase tracking-wider text-[var(--ink-muted)]">
                    Daily Active (24h)
                  </span>
                </div>
                <p className="font-serif text-2xl font-bold text-[var(--ink-primary)]">
                  {unifiedUsers.filter((u) => u.activeStatus === 'online' || u.activeStatus === 'today').length}
                </p>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Active in past 24 hours
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveFilter('today')}
                className="text-xs font-mono font-medium text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
              >
                Filter &rarr;
              </button>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-2xs flex items-center justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-sky-500"></span>
                  <span className="font-mono text-xs uppercase tracking-wider text-[var(--ink-muted)]">
                    Weekly Active (7d)
                  </span>
                </div>
                <p className="font-serif text-2xl font-bold text-[var(--ink-primary)]">
                  {unifiedUsers.filter((u) => u.activeStatus === 'online' || u.activeStatus === 'today' || u.activeStatus === 'this_week').length}
                </p>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Active in past 7 days
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveFilter('this_week')}
                className="text-xs font-mono font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                Filter &rarr;
              </button>
            </div>
          </section>

          {/* FILTER & SEARCH CONTROLS */}
          <section className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
            {/* Search input */}
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--ink-muted)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name, email, handle or Clerk ID..."
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-10 pr-4 py-2 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-muted)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors shadow-2xs"
              />
            </div>

            {/* Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              <button
                onClick={() => setActiveFilter('all')}
                className={`px-3 py-1.5 rounded-full text-xs font-mono transition-all cursor-pointer ${
                  activeFilter === 'all'
                    ? 'bg-[var(--ink-primary)] text-[var(--accent-contrast)] font-semibold shadow-xs'
                    : 'bg-[var(--bg-surface)] text-[var(--ink-muted)] border border-[var(--border-subtle)] hover:text-[var(--ink-primary)]'
                }`}
              >
                All ({unifiedUsers.length})
              </button>
              <button
                onClick={() => setActiveFilter('online')}
                className={`px-3 py-1.5 rounded-full text-xs font-mono transition-all cursor-pointer flex items-center gap-1.5 ${
                  activeFilter === 'online'
                    ? 'bg-emerald-600 text-white font-semibold shadow-xs'
                    : 'bg-[var(--bg-surface)] text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                }`}
              >
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse"></span>
                Online ({unifiedUsers.filter((u) => u.activeStatus === 'online').length})
              </button>
              <button
                onClick={() => setActiveFilter('today')}
                className={`px-3 py-1.5 rounded-full text-xs font-mono transition-all cursor-pointer ${
                  activeFilter === 'today'
                    ? 'bg-amber-600 text-white font-semibold shadow-xs'
                    : 'bg-[var(--bg-surface)] text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                }`}
              >
                Active Today ({unifiedUsers.filter((u) => u.activeStatus === 'online' || u.activeStatus === 'today').length})
              </button>
              <button
                onClick={() => setActiveFilter('this_week')}
                className={`px-3 py-1.5 rounded-full text-xs font-mono transition-all cursor-pointer ${
                  activeFilter === 'this_week'
                    ? 'bg-sky-600 text-white font-semibold shadow-xs'
                    : 'bg-[var(--bg-surface)] text-sky-700 dark:text-sky-400 border border-sky-200 dark:border-sky-800 hover:bg-sky-50 dark:hover:bg-sky-950/40'
                }`}
              >
                Active This Week ({unifiedUsers.filter((u) => u.activeStatus === 'online' || u.activeStatus === 'today' || u.activeStatus === 'this_week').length})
              </button>
              <button
                onClick={() => setActiveFilter('real')}
                className={`px-3 py-1.5 rounded-full text-xs font-mono transition-all cursor-pointer ${
                  activeFilter === 'real'
                    ? 'bg-[var(--ink-primary)] text-[var(--accent-contrast)] font-semibold shadow-xs'
                    : 'bg-[var(--bg-surface)] text-[var(--ink-muted)] border border-[var(--border-subtle)] hover:text-[var(--ink-primary)]'
                }`}
              >
                Real ({unifiedUsers.filter((u) => !u.isMock).length})
              </button>
              <button
                onClick={() => setActiveFilter('mock')}
                className={`px-3 py-1.5 rounded-full text-xs font-mono transition-all cursor-pointer ${
                  activeFilter === 'mock'
                    ? 'bg-[var(--ink-primary)] text-[var(--accent-contrast)] font-semibold shadow-xs'
                    : 'bg-[var(--bg-surface)] text-[var(--ink-muted)] border border-[var(--border-subtle)] hover:text-[var(--ink-primary)]'
                }`}
              >
                Mock ({unifiedUsers.filter((u) => u.isMock).length})
              </button>
              <button
                onClick={() => setActiveFilter('authors')}
                className={`px-3 py-1.5 rounded-full text-xs font-mono transition-all cursor-pointer ${
                  activeFilter === 'authors'
                    ? 'bg-[var(--ink-primary)] text-[var(--accent-contrast)] font-semibold shadow-xs'
                    : 'bg-[var(--bg-surface)] text-[var(--ink-muted)] border border-[var(--border-subtle)] hover:text-[var(--ink-primary)]'
                }`}
              >
                Authors ({unifiedUsers.filter((u) => u.works.length > 0).length})
              </button>
              <button
                onClick={() => setActiveFilter('readers')}
                className={`px-3 py-1.5 rounded-full text-xs font-mono transition-all cursor-pointer ${
                  activeFilter === 'readers'
                    ? 'bg-[var(--ink-primary)] text-[var(--accent-contrast)] font-semibold shadow-xs'
                    : 'bg-[var(--bg-surface)] text-[var(--ink-muted)] border border-[var(--border-subtle)] hover:text-[var(--ink-primary)]'
                }`}
              >
                Readers ({unifiedUsers.filter((u) => u.readingProgress.length > 0).length})
              </button>
              <button
                onClick={() => setActiveFilter('saved')}
                className={`px-3 py-1.5 rounded-full text-xs font-mono transition-all cursor-pointer ${
                  activeFilter === 'saved'
                    ? 'bg-[var(--ink-primary)] text-[var(--accent-contrast)] font-semibold shadow-xs'
                    : 'bg-[var(--bg-surface)] text-[var(--ink-muted)] border border-[var(--border-subtle)] hover:text-[var(--ink-primary)]'
                }`}
              >
                Holders ({unifiedUsers.filter((u) => u.savedWorks.length > 0).length})
              </button>
            </div>
          </section>

      {/* USER LIST CARDS */}
      <section className="space-y-6">
        {loading ? (
          <div className="py-24 text-center space-y-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <RefreshCw className="h-8 w-8 mx-auto text-[var(--ink-muted)] animate-spin" />
            <p className="font-serif text-lg text-[var(--ink-primary)]">
              Querying Clerk & Supabase Database Registries...
            </p>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="py-20 text-center space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <Users className="h-10 w-10 mx-auto text-[var(--ink-faint)]" />
            <h3 className="font-serif text-lg font-semibold text-[var(--ink-primary)]">
              No matching accounts found
            </h3>
            <p className="text-xs text-[var(--ink-muted)]">
              Try adjusting your query or filter parameters.
            </p>
          </div>
        ) : (
          filteredUsers.map((user) => {
            const currentTab = activeTabByUser[user.clerkId] || 'works'
            const statusColor =
              user.activeStatus === 'online'
                ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]'
                : user.activeStatus === 'today'
                ? 'bg-amber-500'
                : user.activeStatus === 'this_week'
                ? 'bg-sky-500'
                : 'bg-neutral-400 dark:bg-neutral-600'

            return (
              <div
                key={user.clerkId}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs space-y-6 transition-all hover:border-[var(--border-strong)]"
              >
                {/* USER IDENTITY ROW */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-[var(--border-subtle)]">
                  
                  {/* Left: Avatar & Meta */}
                  <div className="flex items-start sm:items-center gap-4">
                    <UnisexAvatar
                      src={user.avatarUrl}
                      name={user.displayName}
                      size="xl"
                      showStatus={true}
                      statusColor={statusColor}
                    />

                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-serif text-lg font-semibold text-[var(--ink-primary)]">
                          {user.displayName}
                        </h3>
                        <span className="font-mono text-xs text-[var(--ink-muted)]">
                          @{user.username}
                        </span>
                        <Badge variant="subtle" size="sm" className="font-mono text-[10px]">
                          {user.status}
                        </Badge>
                        {user.activeStatus === 'online' ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                            Online Now
                          </span>
                        ) : user.activeStatus === 'today' ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-mono text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-500"></span>
                            Active Today ({formatRelativeTimestamp(user.lastSeenAt)})
                          </span>
                        ) : user.activeStatus === 'this_week' ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-mono text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800">
                            <span className="h-1.5 w-1.5 rounded-full bg-sky-500"></span>
                            Active This Week ({formatRelativeTimestamp(user.lastSeenAt)})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono text-[var(--ink-muted)] bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
                            Last seen {formatRelativeTimestamp(user.lastSeenAt)}
                          </span>
                        )}
                        {user.isMock ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                            Mock Persona
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono text-[var(--ink-muted)] bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
                            Real User
                          </span>
                        )}
                        {user.clerkId === currentClerkUser?.id && (
                          <Badge variant="default" size="sm" className="font-mono text-[10px]">
                            You (Current Session)
                          </Badge>
                        )}
                        {inspectletSettings?.exclusions?.some(
                          (e) =>
                            e.identifier.toLowerCase() === user.clerkId.toLowerCase() ||
                            (user.email && e.identifier.toLowerCase() === user.email.toLowerCase()) ||
                            (user.username && e.identifier.toLowerCase() === user.username.toLowerCase())
                        ) && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                            <VideoOff className="h-3 w-3" />
                            Recording Excluded
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--ink-muted)]">
                        <span className="font-mono">{user.email}</span>
                        <span>•</span>
                        <div className="inline-flex items-center gap-1 font-mono text-[11px] bg-[var(--bg-subtle)] px-2 py-0.5 rounded border border-[var(--border-subtle)]">
                          <span>{user.clerkId}</span>
                          <button
                            type="button"
                            onClick={() => handleCopyId(user.clerkId)}
                            className="hover:text-[var(--ink-primary)] cursor-pointer ml-1"
                            title="Copy Clerk ID"
                          >
                            {copiedId === user.clerkId ? (
                              <Check className="h-3 w-3 text-emerald-600" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                          </button>
                        </div>
                        <span>•</span>
                        <span className="text-[11px] font-mono">
                          Joined {new Date(user.createdAt).toLocaleDateString()}
                        </span>
                        {user.lastSeenAt && (
                          <>
                            <span>•</span>
                            <span className="text-[11px] font-mono text-[var(--ink-muted)]">
                              Activity: {formatRelativeTimestamp(user.lastSeenAt)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Actions */}
                  <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<Mail className="h-3.5 w-3.5" />}
                      onClick={() => {
                        setMailCustomRecipients(user.email)
                        setMailRecipientsMode('custom')
                        setActiveAdminSection('mailer')
                        showToast(`Direct mailer opened for ${user.displayName} (${user.email})`)
                      }}
                      title={user.email ? `Send direct email to ${user.email}` : 'No email address registered'}
                      disabled={!user.email || user.isMock}
                    >
                      Email User
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<Sliders className="h-3.5 w-3.5" />}
                      onClick={() => openCustomizeUserModal(user)}
                      title={`Customize profile and hide/show options for ${user.displayName}`}
                    >
                      Customize Profile
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<FileText className="h-3.5 w-3.5" />}
                      onClick={() => openPostWorkModal(user)}
                      title={`Post manuscript under ${user.displayName}`}
                    >
                      Post Work as User
                    </Button>
                    {(() => {
                      const isExcluded = Boolean(
                        inspectletSettings?.exclusions?.some(
                          (e) =>
                            e.identifier.toLowerCase() === user.clerkId.toLowerCase() ||
                            (user.email && e.identifier.toLowerCase() === user.email.toLowerCase()) ||
                            (user.username && e.identifier.toLowerCase() === user.username.toLowerCase())
                        )
                      )
                      return (
                        <Button
                          variant="outline"
                          size="sm"
                          leftIcon={
                            isExcluded ? (
                              <Video className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <VideoOff className="h-3.5 w-3.5 text-rose-600" />
                            )
                          }
                          onClick={() =>
                            handleToggleInspectletExclusion(
                              user.clerkId,
                              !isExcluded,
                              `Toggled by admin for @${user.username}`
                            )
                          }
                          title={
                            isExcluded
                              ? `Allow Inspectlet recording for ${user.displayName}`
                              : `Block / exclude Inspectlet recording for ${user.displayName}`
                          }
                          disabled={isInspectletLoading}
                        >
                          {isExcluded ? 'Allow Recording' : 'Exclude Recording'}
                        </Button>
                      )
                    })()}
                    <button
                      type="button"
                      onClick={() => {
                        setPurgeTarget(user)
                        setPurgeConfirmText('')
                        setPurgeResult(null)
                      }}
                      className="inline-flex items-center gap-2 rounded-lg border border-rose-300 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/20 px-4 py-2 text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/40 hover:border-rose-400 transition-all cursor-pointer shadow-2xs"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Purge User Data</span>
                    </button>
                  </div>
                </div>

                {/* USER DETAILS TABS */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 border-b border-[var(--border-subtle)]">
                    <button
                      onClick={() =>
                        setActiveTabByUser((prev) => ({ ...prev, [user.clerkId]: 'works' }))
                      }
                      className={`pb-2 text-xs font-mono transition-colors border-b-2 cursor-pointer ${
                        currentTab === 'works'
                          ? 'border-[var(--ink-primary)] text-[var(--ink-primary)] font-semibold'
                          : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      Authored Works ({user.works.length})
                    </button>
                    <button
                      onClick={() =>
                        setActiveTabByUser((prev) => ({ ...prev, [user.clerkId]: 'reading' }))
                      }
                      className={`pb-2 text-xs font-mono transition-colors border-b-2 cursor-pointer ${
                        currentTab === 'reading'
                          ? 'border-[var(--ink-primary)] text-[var(--ink-primary)] font-semibold'
                          : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      Currently Reading ({user.readingProgress.length})
                    </button>
                    <button
                      onClick={() =>
                        setActiveTabByUser((prev) => ({ ...prev, [user.clerkId]: 'interests' }))
                      }
                      className={`pb-2 text-xs font-mono transition-colors border-b-2 cursor-pointer ${
                        currentTab === 'interests'
                          ? 'border-[var(--ink-primary)] text-[var(--ink-primary)] font-semibold'
                          : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      Interests & Library ({user.interests.length})
                    </button>
                  </div>

                  {/* TAB 1: AUTHORED WORKS */}
                  {currentTab === 'works' && (
                    <div>
                      {user.works.length > 0 ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                          {user.works.map((work) => (
                            <div
                              key={work.id}
                              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[10px] text-[var(--ink-faint)] uppercase">
                                  {work.categoryName || 'Manuscript'}
                                </span>
                                <div className="flex items-center gap-1">
                                  {work.publicationStatus && (
                                    <span
                                      className={`px-1.5 py-0.5 rounded border font-mono text-[9px] uppercase font-semibold ${
                                        String(work.publicationStatus).toLowerCase() === 'published'
                                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                                          : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20'
                                      }`}
                                    >
                                      {work.publicationStatus}
                                    </span>
                                  )}
                                  {work.visibility && (
                                    <span className="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-mono text-[9px] uppercase text-[var(--ink-muted)]">
                                      {work.visibility}
                                    </span>
                                  )}
                                  <Badge variant="outline" size="sm" className="font-mono text-[9px]">
                                    {work.status}
                                  </Badge>
                                </div>
                              </div>

                              <h4 className="font-serif text-sm font-semibold text-[var(--ink-primary)] line-clamp-1">
                                {work.title}
                              </h4>

                              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                                <div className="flex items-center gap-2.5 text-[11px] font-mono text-[var(--ink-muted)]">
                                  <span>{work.chapterCount} Parts</span>
                                  <span>•</span>
                                  <span>{Number(work.wordCount ?? (work as any).word_count ?? 0).toLocaleString()} w</span>
                                  <span>•</span>
                                  <span className="inline-flex items-center gap-0.5" title={`${formatHeartCount(work.likeCount, false)} Hearts`}>
                                    <Heart className="h-2.5 w-2.5 fill-current text-[var(--ink-primary)]" />
                                    <span>{formatHeartCount(work.likeCount, true)}</span>
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const matched = allWorks.find((w) => w.id === work.id) || {
                                        ...work,
                                        likeCount: work.likeCount || 0,
                                        chapters: [],
                                      }
                                      setSelectedWorkForHearts(matched)
                                    }}
                                    className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[10px] font-mono font-medium text-[var(--ink-primary)] hover:border-[var(--ink-primary)] cursor-pointer"
                                    title={`Adjust hearts for "${work.title}"`}
                                  >
                                    <Heart className="h-2.5 w-2.5 fill-current text-[var(--ink-primary)]" />
                                    <span>Hearts</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      const matchedMock = allWorks.find(
                                        (m) =>
                                          m.id === work.id ||
                                          m.title?.toLowerCase().trim() === work.title?.toLowerCase().trim()
                                      )
                                      const effectiveSaves = Math.max(
                                        0,
                                        Number(
                                          work.saveCount ??
                                          (work as any).totalSaves ??
                                          (work as any).save_count ??
                                          matchedMock?.totalSaves ??
                                          (matchedMock as any)?.saveCount ??
                                          0
                                        )
                                      )
                                      setSelectedWorkForSaves({
                                        ...work,
                                        ...(matchedMock || {}),
                                        id: work.id,
                                        title: work.title,
                                        saveCount: effectiveSaves,
                                        totalSaves: effectiveSaves,
                                      })
                                    }}
                                    className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[10px] font-mono font-medium text-[var(--ink-primary)] hover:border-[var(--ink-primary)] cursor-pointer"
                                    title={`Adjust library saves for "${work.title}"`}
                                  >
                                    <Bookmark className="h-2.5 w-2.5 fill-current text-[var(--ink-primary)]" />
                                    <span>
                                      Saves (
                                      {Math.max(
                                        0,
                                        Number(
                                          work.saveCount ??
                                          (work as any).totalSaves ??
                                          (work as any).save_count ??
                                          0
                                        )
                                      ).toLocaleString()}
                                      )
                                    </span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      openChangeCoverModal({
                                        id: work.id,
                                        title: work.title,
                                        cover: (work as any).coverImage || (work as any).cover || null,
                                        author: {
                                          id: user.id,
                                          name: user.displayName,
                                          handle: user.username,
                                          isMock: Boolean(user.isMock),
                                        },
                                        postedAt: (work as any).publishedAt || new Date().toISOString(),
                                        viewCount: (work as any).views || 0,
                                        likeCount: (work as any).likeCount || 0,
                                        status: work.status || 'Ongoing',
                                      })
                                    }}
                                    className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[10px] font-mono font-medium text-[var(--ink-primary)] hover:border-[var(--ink-primary)] cursor-pointer"
                                    title={`Change cover image for "${work.title}"`}
                                  >
                                    <Camera className="h-2.5 w-2.5 text-[var(--ink-muted)]" />
                                    <span>Cover</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      const matched = adminWorks.find((w) => w.id === work.id) || {
                                        id: work.id,
                                        title: work.title,
                                        cover: (work as any).coverImage || (work as any).cover || null,
                                        author: {
                                          id: user.profileId || user.id,
                                          name: user.displayName,
                                          handle: user.username,
                                          avatar: user.avatarUrl || null,
                                          isMock: Boolean(user.isMock),
                                        },
                                        postedAt: (work as any).publishedAt || new Date().toISOString(),
                                        viewCount: (work as any).views || 0,
                                        likeCount: (work as any).likeCount || 0,
                                        saveCount: (work as any).saveCount || 0,
                                        status: work.status || 'Ongoing',
                                        trendingMarkedByAdmin: false,
                                      }
                                      openReassignModal(matched as AdminWorkRow)
                                    }}
                                    className="inline-flex items-center gap-1 rounded border border-purple-500/30 bg-purple-500/10 px-2 py-1 text-[10px] font-mono font-medium text-purple-400 hover:bg-purple-500/20 hover:border-purple-500/50 cursor-pointer"
                                    title={`Reassign "${work.title}" to another author`}
                                  >
                                    <UserCheck className="h-2.5 w-2.5" />
                                    <span>Reassign</span>
                                  </button>

                                  <Link
                                    to="/admin-work-editor/$workId"
                                    params={{ workId: work.id }}
                                    className="inline-flex items-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-1 text-[10px] font-mono font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] no-underline cursor-pointer"
                                    title={`Edit "${work.title}" metadata, acts, and chapters`}
                                  >
                                    <Edit className="h-3 w-3" />
                                    <span>Edit</span>
                                  </Link>

                                  <Button
                                    variant="outline"
                                    size="sm"
                                    leftIcon={<Plus className="h-3 w-3" />}
                                    onClick={() => openPostChapterModal(work, user.displayName)}
                                    className="h-7 px-2 text-[10px]"
                                    title={`Add a new Part / Chapter to "${work.title}"`}
                                  >
                                    Add Part
                                  </Button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="p-4 rounded-lg bg-[var(--bg-subtle)] text-center text-xs text-[var(--ink-muted)] font-mono">
                          No manuscripts authored or published by this user yet.
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 2: CURRENTLY READING */}
                  {currentTab === 'reading' && (
                    <div>
                      {user.readingProgress.length > 0 ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {user.readingProgress.map((item) => (
                            <div
                              key={item.workId}
                              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 space-y-3"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="space-y-0.5">
                                  <h4 className="font-serif text-sm font-semibold text-[var(--ink-primary)] truncate">
                                    {item.workTitle}
                                  </h4>
                                  <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                                    Chapter {item.chapterNumber}: {item.chapterTitle}
                                  </p>
                                </div>
                                <span className="font-mono text-xs font-bold text-[var(--ink-primary)]">
                                  {item.progressPercent}%
                                </span>
                              </div>

                              {/* Progress bar */}
                              <div className="h-1.5 w-full rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                                <div
                                  className="h-full bg-[var(--ink-primary)] rounded-full transition-all"
                                  style={{ width: `${item.progressPercent}%` }}
                                />
                              </div>

                              <div className="flex items-center justify-between text-[10px] font-mono text-[var(--ink-faint)]">
                                <span>Active session</span>
                                <span>Last read: {item.lastReadAt}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="p-4 rounded-lg bg-[var(--bg-subtle)] text-center text-xs text-[var(--ink-muted)] font-mono">
                          No active reading progress records logged for this reader.
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 3: INTERESTS & LIBRARY */}
                  {currentTab === 'interests' && (
                    <div className="space-y-4">
                      {/* Topic Tags */}
                      <div className="space-y-1.5">
                        <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                          Literary Preferences & Genres:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {user.interests.length > 0 ? (
                            user.interests.map((interest) => (
                              <span
                                key={interest}
                                className="px-2.5 py-1 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--ink-secondary)] capitalize"
                              >
                                {interest}
                              </span>
                            ))
                          ) : (
                            <span className="text-xs font-mono italic text-[var(--ink-muted)]">
                              No genres selected yet (Pending onboarding)
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Saved Manuscripts in Library */}
                      <div className="space-y-2 pt-2">
                        <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                          Saved in Personal Library ({user.savedWorks.length}):
                        </span>
                        {user.savedWorks.length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {user.savedWorks.map((sw) => (
                              <div
                                key={sw.workId}
                                className="flex items-center gap-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)]"
                              >
                                <Bookmark className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                                <span>{sw.workTitle}</span>
                                {sw.categoryName && (
                                  <span className="text-[10px] text-[var(--ink-muted)] bg-[var(--bg-base)] px-1.5 py-0.5 rounded border border-[var(--border-subtle)]">
                                    {sw.categoryName}
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs font-mono text-[var(--ink-faint)]">
                            User has not bookmarked any manuscripts to their reading library yet.
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>

              </div>
            )
          })
        )}
      </section>
        </>
      ) : activeAdminSection === 'mailer' ? (
        /* DIRECT MAILER SECTION (ANTI-SPAM HARDENED) */
        <section className="space-y-8">
          {/* DELIVERABILITY TRUST & ANTI-SPAM STATUS HEADER */}
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-5 sm:p-6 shadow-xs">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Zero-Spam Hardening Active
                  </span>
                  <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                    Domain: <strong className="font-semibold">hatchpen.com</strong> (Verified SPF, DKIM & DMARC)
                  </span>
                </div>
                <h2 className="font-serif text-lg font-semibold text-[var(--ink-primary)]">
                  High-Deliverability Editorial Mailer
                </h2>
                <p className="text-xs text-[var(--ink-muted)] max-w-2xl leading-relaxed">
                  All outgoing emails are signed cryptographically with DKIM and verified with SPF on <code className="font-mono text-emerald-700 dark:text-emerald-300">hatchpen.com</code>. Every dispatch auto-generates dual multipart MIME (HTML + Clean Plain-Text) and includes CAN-SPAM compliant footers so messages land directly in Primary Inboxes rather than Spam or Promotions.
                </p>
              </div>

              {/* 4 Invariant Badges */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
                <div className="rounded-lg bg-[var(--bg-surface)] border border-emerald-200 dark:border-emerald-900/40 p-2.5 text-center">
                  <div className="text-[10px] font-mono text-[var(--ink-muted)]">DKIM & SPF</div>
                  <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">Aligned</div>
                </div>
                <div className="rounded-lg bg-[var(--bg-surface)] border border-emerald-200 dark:border-emerald-900/40 p-2.5 text-center">
                  <div className="text-[10px] font-mono text-[var(--ink-muted)]">MIME Mode</div>
                  <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">HTML + Text</div>
                </div>
                <div className="rounded-lg bg-[var(--bg-surface)] border border-emerald-200 dark:border-emerald-900/40 p-2.5 text-center">
                  <div className="text-[10px] font-mono text-[var(--ink-muted)]">CAN-SPAM</div>
                  <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">Compliant</div>
                </div>
                <div className="rounded-lg bg-[var(--bg-surface)] border border-emerald-200 dark:border-emerald-900/40 p-2.5 text-center">
                  <div className="text-[10px] font-mono text-[var(--ink-muted)]">Active Users</div>
                  <div className="text-xs font-semibold text-[var(--ink-primary)]">{realUsersWithEmail.length} reachable</div>
                </div>
              </div>
            </div>
          </div>

          {/* MAIN 2-COLUMN MAILER INTERFACE */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            
            {/* LEFT COLUMN: COMPOSER (lg:col-span-7) */}
            <div className="lg:col-span-7 space-y-6">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs space-y-6">
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 text-[var(--ink-primary)]" />
                    <h3 className="font-serif text-base font-semibold text-[var(--ink-primary)]">
                      Compose Dispatch
                    </h3>
                  </div>
                  <span className="font-mono text-xs text-[var(--ink-muted)]">
                    Target: {targetRecipientEmails.length} recipient{targetRecipientEmails.length === 1 ? '' : 's'}
                  </span>
                </div>

                {/* 1. SENDER IDENTITY SELECTOR */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-mono font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
                      <AtSign className="h-3.5 w-3.5 text-amber-500" />
                      Sender Identity (From Address)
                    </label>
                    <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                      Domain locked to @hatchpen.com for SPF
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {[
                      {
                        id: 'editorial',
                        title: 'HatchPen Editorial',
                        email: 'editorial@hatchpen.com',
                        desc: 'Best for book recommendations & community news',
                      },
                      {
                        id: 'team',
                        title: 'Syed from HatchPen',
                        email: 'team@hatchpen.com',
                        desc: 'Personal founder note (highest inbox & open rate)',
                      },
                      {
                        id: 'welcome',
                        title: 'HatchPen',
                        email: 'welcome@hatchpen.com',
                        desc: 'Official platform identity & updates',
                      },
                      {
                        id: 'notifications',
                        title: 'HatchPen Updates',
                        email: 'notifications@hatchpen.com',
                        desc: 'System maintenance & operational notices',
                      },
                    ].map((preset) => (
                      <div
                        key={preset.id}
                        onClick={() => setMailFromPreset(preset.id as any)}
                        className={`p-3 rounded-lg border text-left cursor-pointer transition-all ${
                          mailFromPreset === preset.id
                            ? 'border-amber-500 bg-amber-50/40 dark:bg-amber-950/20 ring-1 ring-amber-500/40'
                            : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)] bg-[var(--bg-subtle)]'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-[var(--ink-primary)]">
                            {preset.title}
                          </span>
                          {mailFromPreset === preset.id && (
                            <CheckCircle2 className="h-3.5 w-3.5 text-amber-500" />
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--ink-muted)] mt-0.5">
                          {preset.email}
                        </div>
                        <div className="text-[10px] text-[var(--ink-faint)] mt-1">
                          {preset.desc}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Custom Sender Prefix Option */}
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => setMailFromPreset(mailFromPreset === 'custom' ? 'editorial' : 'custom')}
                      className="text-xs font-mono text-amber-600 dark:text-amber-400 hover:underline cursor-pointer inline-flex items-center gap-1"
                    >
                      <span>{mailFromPreset === 'custom' ? '← Back to Presets' : '+ Use Custom Sender Prefix on @hatchpen.com'}</span>
                    </button>

                    {mailFromPreset === 'custom' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3 p-3.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/20 dark:bg-amber-950/10">
                        <div className="space-y-1">
                          <label className="text-[11px] font-mono text-[var(--ink-muted)]">Display Name</label>
                          <input
                            type="text"
                            value={mailCustomName}
                            onChange={(e) => setMailCustomName(e.target.value)}
                            placeholder="e.g. HatchPen Curators"
                            className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ink-primary)]"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-mono text-[var(--ink-muted)]">Email Prefix (@hatchpen.com)</label>
                          <div className="flex items-center rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
                            <input
                              type="text"
                              value={mailCustomPrefix}
                              onChange={(e) => setMailCustomPrefix(e.target.value)}
                              placeholder="curators"
                              className="w-full px-2.5 py-1.5 text-xs text-[var(--ink-primary)] focus:outline-none"
                            />
                            <span className="px-2 text-xs font-mono text-[var(--ink-muted)] bg-[var(--bg-subtle)] border-l border-[var(--border-subtle)]">
                              @hatchpen.com
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Reply-To Config */}
                  <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <label className="text-xs font-mono text-[var(--ink-muted)]">
                      Reply-To Address (User replies go here):
                    </label>
                    <input
                      type="email"
                      value={mailReplyTo}
                      onChange={(e) => setMailReplyTo(e.target.value)}
                      placeholder="zaidi.yam5@gmail.com"
                      className="rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-mono text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] w-full sm:w-64"
                    />
                  </div>
                </div>

                {/* 2. RECIPIENTS MODE */}
                <div className="space-y-3 pt-4 border-t border-[var(--border-subtle)]">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-mono font-semibold text-[var(--ink-primary)]">
                      Audience & Recipients
                    </label>
                    <div className="inline-flex rounded-md p-0.5 bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
                      <button
                        type="button"
                        onClick={() => setMailRecipientsMode('custom')}
                        className={`px-3 py-1 rounded text-xs font-mono transition-all cursor-pointer ${
                          mailRecipientsMode === 'custom'
                            ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold shadow-2xs'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        Specific Email(s)
                      </button>
                      <button
                        type="button"
                        onClick={() => setMailRecipientsMode('all')}
                        className={`px-3 py-1 rounded text-xs font-mono transition-all cursor-pointer ${
                          mailRecipientsMode === 'all'
                            ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold shadow-2xs'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        All Registered Users ({realUsersWithEmail.length})
                      </button>
                    </div>
                  </div>

                  {mailRecipientsMode === 'custom' ? (
                    <div className="space-y-1.5">
                      <textarea
                        rows={2}
                        value={mailCustomRecipients}
                        onChange={(e) => setMailCustomRecipients(e.target.value)}
                        placeholder="Enter email addresses separated by commas or newlines (e.g. reader@example.com, author@example.com)..."
                        className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3 text-xs font-mono text-[var(--ink-primary)] placeholder-[var(--ink-muted)] focus:outline-none focus:border-[var(--ink-primary)]"
                      />
                      <div className="flex items-center justify-between text-[11px] font-mono text-[var(--ink-muted)]">
                        <span>{targetRecipientEmails.length} valid destination address{targetRecipientEmails.length === 1 ? '' : 'es'} parsed</span>
                        <button
                          type="button"
                          onClick={() => setMailCustomRecipients('zaidi.yam5@gmail.com')}
                          className="text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                        >
                          Fill with my email (zaidi.yam5@gmail.com)
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/30 dark:bg-amber-950/20 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                      <div className="font-semibold flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                        Broadcast Mode Selected
                      </div>
                      <p className="text-[11px] leading-relaxed">
                        This email will be delivered individually to all <strong>{realUsersWithEmail.length}</strong> real registered accounts in Clerk/Supabase. Mock personas are automatically filtered out.
                      </p>
                    </div>
                  )}
                </div>

                {/* 3. EMAIL CONTENT COMPOSER */}
                <div className="space-y-4 pt-4 border-t border-[var(--border-subtle)]">
                  {/* Delivery & Layout Mode (Primary Inbox Optimization) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-mono font-semibold text-[var(--ink-primary)]">
                        Delivery &amp; Layout Style
                      </label>
                      <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-medium">
                        {mailLayoutMode === 'personal' ? '🎯 High Primary Inbox Delivery' : '📰 Editorial Magazine Layout'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setMailLayoutMode('personal')}
                        className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                          mailLayoutMode === 'personal'
                            ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20 text-[var(--ink-primary)] font-semibold'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        <div className="text-xs font-medium flex items-center gap-1.5">
                          <span>✉️ Personal 1-on-1 Letter</span>
                          {mailLayoutMode === 'personal' && (
                            <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400 ml-auto shrink-0" />
                          )}
                        </div>
                        <p className="text-[10px] text-[var(--ink-muted)] mt-0.5 font-normal leading-normal">
                          No marketing banners or buttons. High probability of landing in Gmail Primary tab.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setMailLayoutMode('newsletter')}
                        className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                          mailLayoutMode === 'newsletter'
                            ? 'border-amber-500 bg-amber-50/50 dark:bg-amber-950/20 text-[var(--ink-primary)] font-semibold'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        <div className="text-xs font-medium flex items-center gap-1.5">
                          <span>📰 Editorial Newsletter</span>
                          {mailLayoutMode === 'newsletter' && (
                            <Check className="h-3 w-3 text-amber-600 dark:text-amber-400 ml-auto shrink-0" />
                          )}
                        </div>
                        <p className="text-[10px] text-[var(--ink-muted)] mt-0.5 font-normal leading-normal">
                          Dark header banner, "Editorial Note" badge, and large CTA button.
                        </p>
                      </button>
                    </div>
                  </div>

                  {/* Subject Line + Spam Detector */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-mono font-semibold text-[var(--ink-primary)]">
                        Subject Line
                      </label>
                      <div className="flex items-center gap-2">
                        {spamAnalysis.warnings.length === 0 && mailSubject.trim() && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                            <Check className="h-3 w-3" />
                            Spam Risk: Minimal
                          </span>
                        )}
                        <span className="text-[10px] font-mono text-[var(--ink-muted)]">
                          {mailSubject.length} chars
                        </span>
                      </div>
                    </div>

                    <input
                      type="text"
                      value={mailSubject}
                      onChange={(e) => setMailSubject(e.target.value)}
                      placeholder="e.g. New Serialized Releases This Week on HatchPen"
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] placeholder-[var(--ink-muted)] focus:outline-none focus:border-[var(--ink-primary)]"
                    />

                    {/* Spam Warnings */}
                    {spamAnalysis.warnings.length > 0 && (
                      <div className="space-y-1 pt-1">
                        {spamAnalysis.warnings.map((warn, i) => (
                          <div key={i} className="flex items-center gap-1.5 text-[11px] font-mono text-amber-600 dark:text-amber-400">
                            <AlertCircle className="h-3 w-3 shrink-0" />
                            <span>{warn}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Headline (Optional) */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-mono font-semibold text-[var(--ink-primary)] flex items-center justify-between">
                      <span>Editorial Headline (Optional)</span>
                      <span className="text-[10px] font-mono text-[var(--ink-muted)]">Renders as serif title</span>
                    </label>
                    <input
                      type="text"
                      value={mailHeadline}
                      onChange={(e) => setMailHeadline(e.target.value)}
                      placeholder="e.g. Three New Novels Have Arrived in the Atelier"
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-muted)] focus:outline-none focus:border-[var(--ink-primary)]"
                    />
                  </div>

                  {/* Message Body */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-mono font-semibold text-[var(--ink-primary)]">
                        Message Body
                      </label>
                      <span className="text-[10px] font-mono text-[var(--ink-muted)]">
                        Separate paragraphs with blank lines
                      </span>
                    </div>

                    <textarea
                      rows={6}
                      value={mailBody}
                      onChange={(e) => setMailBody(e.target.value)}
                      placeholder="Write your email message here. Blank lines between sentences will automatically turn into elegant editorial paragraphs..."
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-muted)] focus:outline-none focus:border-[var(--ink-primary)] leading-relaxed font-sans"
                    />

                    {/* Quick Link/Button Snippet Inserters */}
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-mono">
                      <span className="text-[var(--ink-muted)]">Insert:</span>
                      <button
                        type="button"
                        onClick={() => {
                          setMailBody((prev) => `${prev.trim()}\n\n[button: Pick up where you left off](https://hatchpen.com/works/pleasure-after-dark)`)
                        }}
                        className="px-2 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-surface)] text-[var(--ink-primary)] cursor-pointer text-[10px]"
                        title="Inserts an email-safe black action button snippet"
                      >
                        + Black Button
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMailBody((prev) => `${prev.trim()}\n\n[Continue reading](https://hatchpen.com/works/pleasure-after-dark)`)
                        }}
                        className="px-2 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-surface)] text-[var(--ink-primary)] cursor-pointer text-[10px]"
                        title="Inserts a clean blue text link snippet"
                      >
                        + Simple Link
                      </button>
                      <span className="text-[10px] text-[var(--ink-muted)] ml-auto">
                        Supports [button: Text](url) &amp; [Text](url)
                      </span>
                    </div>
                  </div>

                  {/* Optional Call to Action Button */}
                  <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                    <label className="text-xs font-mono font-semibold text-[var(--ink-primary)]">
                      Call to Action Button (Optional)
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={mailCtaText}
                        onChange={(e) => setMailCtaText(e.target.value)}
                        placeholder="Button Text (e.g. Read Chapter One)"
                        className="rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-muted)] focus:outline-none"
                      />
                      <input
                        type="url"
                        value={mailCtaUrl}
                        onChange={(e) => setMailCtaUrl(e.target.value)}
                        placeholder="Button URL (e.g. https://hatchpen.com/discover)"
                        className="rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-muted)] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* 4. ACTIONS & STATUS */}
                <div className="pt-4 border-t border-[var(--border-subtle)] space-y-3">
                  {mailSendResult && (
                    <div
                      className={`p-3 rounded-lg border text-xs font-mono flex items-center gap-2 ${
                        mailSendResult.success
                          ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                          : 'border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300'
                      }`}
                    >
                      {mailSendResult.success ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                      )}
                      <span>{mailSendResult.message}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      disabled={isSendingTestMail || !mailSubject.trim() || !mailBody.trim()}
                      onClick={handleSendTestEmailToMyself}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)] text-xs font-mono font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-surface)] disabled:opacity-40 transition-all cursor-pointer shadow-2xs"
                      title="Send a real test email to zaidi.yam5@gmail.com to check inbox placement"
                    >
                      <Inbox className={`h-3.5 w-3.5 ${isSendingTestMail ? 'animate-spin' : ''}`} />
                      <span>{isSendingTestMail ? 'Dispatching Test...' : 'Send 1-Click Test to Myself'}</span>
                    </button>

                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setShowFormatsModal(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-surface)] text-xs font-mono text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer transition-colors shadow-2xs"
                        title="View link and button formatting shortcuts and deliverability guide"
                      >
                        <HelpCircle className="h-3.5 w-3.5 text-amber-500" />
                        <span>Sending Formats</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMailSubject('')
                          setMailHeadline('')
                          setMailBody('')
                          setMailCtaText('')
                          setMailCtaUrl('')
                          setMailSendResult(null)
                        }}
                        className="px-3 py-2 text-xs font-mono text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                      >
                        Reset Form
                      </button>

                      <Button
                        variant="primary"
                        size="md"
                        leftIcon={<Send className={`h-3.5 w-3.5 ${isSendingMail ? 'animate-spin' : ''}`} />}
                        disabled={isSendingMail || targetRecipientEmails.length === 0 || !mailSubject.trim() || !mailBody.trim()}
                        onClick={handleSendDirectEmail}
                        title={`Send dispatch to ${targetRecipientEmails.length} recipient(s)`}
                      >
                        {isSendingMail
                          ? 'Dispatching via Resend...'
                          : `Send Email (${targetRecipientEmails.length})`}
                      </Button>
                    </div>
                  </div>
                </div>

              </div>
            </div>

            {/* RIGHT COLUMN: LIVE DESKTOP/MOBILE PREVIEW (lg:col-span-5) */}
            <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-6">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs space-y-4">
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
                  <div className="flex items-center gap-2">
                    <Eye className="h-4 w-4 text-[var(--ink-primary)]" />
                    <h4 className="font-serif text-sm font-semibold text-[var(--ink-primary)]">
                      Recipient Inbox Preview
                    </h4>
                  </div>
                  <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800">
                    Live WYSIWYG
                  </span>
                </div>

                {/* Email Envelope Meta */}
                <div className="rounded-lg bg-[var(--bg-subtle)] p-3 border border-[var(--border-subtle)] space-y-1.5 text-xs font-mono">
                  <div className="flex items-center gap-2">
                    <span className="text-[var(--ink-muted)] w-14 shrink-0">From:</span>
                    <span className="text-[var(--ink-primary)] font-semibold truncate">{resolvedFromSender}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[var(--ink-muted)] w-14 shrink-0">Reply-To:</span>
                    <span className="text-[var(--ink-muted)] truncate">{mailReplyTo || 'welcome@hatchpen.com'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[var(--ink-muted)] w-14 shrink-0">To:</span>
                    <span className="text-[var(--ink-muted)] truncate">
                      {targetRecipientEmails.length > 0
                        ? targetRecipientEmails.slice(0, 2).join(', ') + (targetRecipientEmails.length > 2 ? ` (+${targetRecipientEmails.length - 2} more)` : '')
                        : 'recipient@domain.com'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 pt-1 border-t border-[var(--border-subtle)]">
                    <span className="text-[var(--ink-muted)] w-14 shrink-0">Subject:</span>
                    <span className="text-[var(--ink-primary)] font-semibold truncate">
                      {mailSubject.trim() || '(No subject entered yet)'}
                    </span>
                  </div>
                </div>

                {/* Visual Email Card Canvas */}
                <div className="rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white text-neutral-900 overflow-hidden shadow-md">
                  {/* Brand Banner - Only in Newsletter Mode */}
                  {mailLayoutMode === 'newsletter' ? (
                    <div className="bg-[#121214] p-5 text-white border-b-2 border-amber-600 flex items-center justify-between">
                      <div>
                        <div className="font-serif text-lg font-bold tracking-tight text-white">HatchPen</div>
                        <div className="text-[10px] text-neutral-400">A Quieter Place for Bolder Stories</div>
                      </div>
                      <span className="text-[9px] font-mono text-neutral-300 bg-white/10 px-2 py-0.5 rounded">
                        Editorial Note
                      </span>
                    </div>
                  ) : (
                    <div className="bg-emerald-50/60 dark:bg-emerald-950/20 px-4 py-2 border-b border-emerald-100 dark:border-emerald-900/40 flex items-center justify-between text-[10px] font-mono text-emerald-700 dark:text-emerald-400">
                      <span>✉️ Personal 1-on-1 Letter Format</span>
                      <span>Primary Inbox Optimized</span>
                    </div>
                  )}

                  {/* Body Content */}
                  <div className="p-6 space-y-4">
                    {mailHeadline && (
                      <h3 className="font-serif text-base font-semibold text-neutral-900 leading-snug">
                        {mailHeadline}
                      </h3>
                    )}

                    <div className="text-xs text-neutral-700 space-y-2.5 leading-relaxed font-sans">
                      {mailBody.trim() ? (
                        mailBody.split(/\n{2,}/).map((p, idx) => {
                          const btnSoloMatch = p.trim().match(/^\[(?:button|btn):\s*([^\]]+)\]\((https?:\/\/[^\s\)]+)\)$/i)
                          if (btnSoloMatch) {
                            return (
                              <div key={idx} className="py-1">
                                <span className="inline-block bg-[#111111] text-white text-xs font-semibold px-4 py-2 rounded-lg shadow-xs">
                                  {btnSoloMatch[1]} &rarr;
                                </span>
                              </div>
                            )
                          }

                          const parts = []
                          const regex = /\[(?:button|btn):\s*([^\]]+)\]\((https?:\/\/[^\s\)]+)\)|\[([^\]]+)\]\((https?:\/\/[^\s\)]+)\)|(https?:\/\/[^\s<)"']+)/gi
                          let lastIndex = 0
                          let match: RegExpExecArray | null
                          while ((match = regex.exec(p)) !== null) {
                            if (match.index > lastIndex) {
                              parts.push(p.substring(lastIndex, match.index))
                            }
                            if (match[1] && match[2]) {
                              parts.push(
                                <span key={match.index} className="inline-block mx-1 my-1">
                                  <span className="bg-[#111111] text-white text-[11px] font-semibold px-3 py-1.5 rounded-md">
                                    {match[1]} &rarr;
                                  </span>
                                </span>
                              )
                            } else if (match[3] && match[4]) {
                              parts.push(
                                <a key={match.index} href={match[4]} target="_blank" rel="noreferrer" className="text-blue-600 underline font-medium">
                                  {match[3]}
                                </a>
                              )
                            } else if (match[5]) {
                              parts.push(
                                <a key={match.index} href={match[5]} target="_blank" rel="noreferrer" className="text-blue-600 underline">
                                  {match[5]}
                                </a>
                              )
                            }
                            lastIndex = regex.lastIndex
                          }
                          if (lastIndex < p.length) {
                            parts.push(p.substring(lastIndex))
                          }

                          return (
                            <p key={idx} className="m-0">
                              {parts.length > 0 ? parts : p}
                            </p>
                          )
                        })
                      ) : (
                        <p className="text-neutral-400 italic">
                          Write your email content on the left to see the live rendering here...
                        </p>
                      )}
                    </div>

                    {/* CTA Button / Text Link Mock */}
                    {mailCtaText && (
                      <div className="pt-2">
                        {mailLayoutMode === 'newsletter' ? (
                          <span className="inline-block bg-[#111111] text-white text-xs font-semibold px-4 py-2 rounded-lg">
                            {mailCtaText} &rarr;
                          </span>
                        ) : (
                          <span className="text-xs text-blue-600 font-semibold underline inline-block">
                            {mailCtaText} &rarr;
                          </span>
                        )}
                      </div>
                    )}

                    {/* Sign-off */}
                    <div className="pt-4 border-t border-neutral-100 text-xs text-neutral-600">
                      <div>Warm regards,</div>
                      <div className="font-serif italic font-semibold text-neutral-800">
                        {resolvedFromSender.includes('<') ? resolvedFromSender.split('<')[0].trim() : 'The HatchPen Team'}
                      </div>
                    </div>
                  </div>

                  {/* Anti-Spam Footer */}
                  {mailLayoutMode === 'newsletter' ? (
                    <div className="bg-[#fafaf8] p-4 border-t border-neutral-200 text-[9px] text-neutral-500 font-sans space-y-1">
                      <div className="font-semibold text-neutral-600">HatchPen Publishing &bull; Serialized Indie Literature</div>
                      <div>You received this communication as a registered member on hatchpen.com.</div>
                      <div className="text-neutral-400">SPF Pass &bull; DKIM Signed &bull; DMARC Verified &bull; hatchpen.com</div>
                    </div>
                  ) : (
                    <div className="p-3 border-t border-neutral-100 text-[9px] text-neutral-400 font-sans text-center">
                      Sent to registered members on hatchpen.com.
                    </div>
                  )}
                </div>

                {/* Tip callout */}
                <div className="text-[11px] font-mono text-[var(--ink-muted)] flex items-start gap-1.5 p-2 rounded bg-[var(--bg-subtle)]">
                  <Info className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />
                  <span>
                    Pro-tip: Test sending to yourself first using the <strong>1-Click Test</strong> button to preview directly in your Gmail app.
                  </span>
                </div>
              </div>
            </div>

          </div>
        </section>
      ) : activeAdminSection === 'inspectlet' ? (
        /* INSPECTLET SESSION RECORDING SECTION */
        <section className="space-y-8">
          {/* HEADER & GUARANTEE BANNER */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 shadow-xs">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-800">
                    <Video className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                    Inspectlet Session Controls
                  </span>
                  {isLocalhostEnvironment() ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded border border-amber-300 dark:border-amber-800">
                      <ShieldCheck className="h-3 w-3" />
                      Localhost: Recording Blocked
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-300 dark:border-emerald-800">
                      Production Mode
                    </span>
                  )}
                </div>
                <h2 className="font-serif text-lg font-semibold text-[var(--ink-primary)]">
                  Session Replay & Privacy Controls
                </h2>
                <p className="text-xs text-[var(--ink-muted)] max-w-2xl leading-relaxed">
                  Configure real-time Inspectlet session recording for production readers. Localhost development environments and Administrator accounts excluded below are strictly blocked from session recording—preventing test pollution and preserving reader privacy.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSaveInspectletConfig(undefined, !inspectletSettings?.enabled)}
                  disabled={isInspectletLoading}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-mono font-medium transition-all cursor-pointer shadow-2xs ${
                    inspectletSettings?.enabled
                      ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100'
                      : 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 hover:bg-rose-100'
                  }`}
                >
                  {inspectletSettings?.enabled ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      <span>Recording: Enabled</span>
                    </>
                  ) : (
                    <>
                      <X className="h-4 w-4 text-rose-600" />
                      <span>Recording: Disabled</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* CONFIGURATION CARDS */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Card 1: Localhost Guard */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs uppercase tracking-wider text-[var(--ink-muted)] font-semibold">
                  Localhost Protection
                </span>
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
              </div>
              <p className="font-serif text-base font-semibold text-[var(--ink-primary)]">
                Strict Zero-Recording Rule
              </p>
              <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                Localhost, 127.0.0.1, and .local origins are blocked client-side before any network request or script tag is created.
              </p>
            </div>

            {/* Card 2: Inspectlet Website ID (WID) */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs uppercase tracking-wider text-[var(--ink-muted)] font-semibold">
                  Inspectlet Website ID (WID)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={inspectletWidInput}
                  onChange={(e) => setInspectletWidInput(e.target.value)}
                  placeholder="e.g. 123456789"
                  className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-mono text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)]"
                />
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => handleSaveInspectletConfig(inspectletWidInput)}
                  disabled={isInspectletLoading}
                >
                  Save
                </Button>
              </div>
              <p className="text-[11px] text-[var(--ink-muted)] font-mono">
                Active WID: {inspectletSettings?.wid ? <code className="font-semibold text-[var(--ink-primary)]">{inspectletSettings.wid}</code> : '<Not Configured>'}
              </p>
            </div>

            {/* Card 3: Excluded Accounts Summary */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs uppercase tracking-wider text-[var(--ink-muted)] font-semibold">
                  Excluded Accounts
                </span>
                <span className="font-mono text-xs text-rose-600 dark:text-rose-400 font-bold">
                  {inspectletSettings?.exclusions?.length || 0} Blocked
                </span>
              </div>
              <p className="font-serif text-base font-semibold text-[var(--ink-primary)]">
                Targeted Exclusion Policy
              </p>
              <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                Excluded accounts are blocked dynamically across all their active browser sessions and devices.
              </p>
            </div>
          </div>

          {/* EXCLUSION MANAGEMENT PANEL */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
              <div>
                <h3 className="font-serif text-base font-semibold text-[var(--ink-primary)]">
                  Exclude Account From Recording
                </h3>
                <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                  Enter a Clerk User ID, registered email address, or username to block session recording.
                </p>
              </div>
            </div>

            {/* Manual Exclusion Form */}
            <form onSubmit={handleAddManualExclusion} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-5 space-y-1">
                <label className="text-xs font-mono text-[var(--ink-muted)]">
                  Account Identifier (Clerk ID, Email, or @Username) *
                </label>
                <input
                  type="text"
                  required
                  value={manualExclusionInput}
                  onChange={(e) => setManualExclusionInput(e.target.value)}
                  placeholder="e.g. user_2... or admin@hatchpen.com"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)]"
                />
              </div>

              <div className="sm:col-span-5 space-y-1">
                <label className="text-xs font-mono text-[var(--ink-muted)]">
                  Exclusion Reason (Optional)
                </label>
                <input
                  type="text"
                  value={manualExclusionReason}
                  onChange={(e) => setManualExclusionReason(e.target.value)}
                  placeholder="e.g. Administrator account / Internal QA"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)]"
                />
              </div>

              <div className="sm:col-span-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  className="w-full"
                  disabled={isInspectletLoading || !manualExclusionInput.trim()}
                >
                  Block Account
                </Button>
              </div>
            </form>

            {/* Excluded Accounts Table / List */}
            <div className="space-y-3 pt-2">
              <h4 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                Currently Excluded Accounts ({inspectletSettings?.exclusions?.length || 0})
              </h4>

              {!inspectletSettings?.exclusions || inspectletSettings.exclusions.length === 0 ? (
                <div className="py-8 text-center rounded-lg border border-dashed border-[var(--border-subtle)] p-6 space-y-1">
                  <p className="font-serif text-sm text-[var(--ink-muted)]">
                    No accounts are currently excluded.
                  </p>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Use the form above or click &ldquo;Exclude Recording&rdquo; on any user card in the Users registry.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--bg-subtle)] text-[var(--ink-muted)] font-mono uppercase text-[10px] border-b border-[var(--border-subtle)]">
                      <tr>
                        <th className="py-2.5 px-3.5">Identifier</th>
                        <th className="py-2.5 px-3.5">Reason</th>
                        <th className="py-2.5 px-3.5">Excluded On</th>
                        <th className="py-2.5 px-3.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] font-mono">
                      {inspectletSettings.exclusions.map((item) => (
                        <tr key={item.id} className="hover:bg-[var(--bg-subtle)]/40 transition-colors">
                          <td className="py-2.5 px-3.5 font-semibold text-[var(--ink-primary)]">
                            {item.identifier}
                          </td>
                          <td className="py-2.5 px-3.5 text-[var(--ink-muted)] font-sans">
                            {item.reason || 'Administrator exclusion'}
                          </td>
                          <td className="py-2.5 px-3.5 text-[var(--ink-muted)]">
                            {new Date(item.createdAt).toLocaleDateString()}
                          </td>
                          <td className="py-2.5 px-3.5 text-right font-sans">
                            <Button
                              variant="subtle"
                              size="sm"
                              onClick={() => handleToggleInspectletExclusion(item.identifier, false)}
                              disabled={isInspectletLoading}
                            >
                              Remove Exclusion
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </section>
      ) : activeAdminSection === 'indexing' ? (
        /* SEO & INDEXNOW REAL-TIME AUTOMATION SECTION */
        <section className="space-y-8">
          {/* HEADER BANNER */}
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-5 sm:p-6 shadow-xs">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Radio className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                  <h2 className="font-serif text-lg sm:text-xl font-bold text-[var(--ink-primary)]">
                    IndexNow &amp; Real-Time Search Engine Pings
                  </h2>
                  <span className="rounded-full bg-emerald-100 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700 px-2.5 py-0.5 text-[10px] font-mono font-bold">
                    Protocol Active
                  </span>
                </div>
                <p className="text-xs text-[var(--ink-muted)] max-w-2xl leading-relaxed">
                  Bypasses slow crawler delays by pushing newly published chapters, manuscripts, and hub pages instantly to Microsoft Bing, Yandex, Seznam, and Naver with simultaneous WebSub RSS and Sitemap notifications.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={loadIndexNowStatus}
                  disabled={isLoadingIndexNow}
                  className="font-mono text-xs flex items-center gap-1.5"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isLoadingIndexNow ? 'animate-spin' : ''}`} />
                  <span>Refresh Protocol Status</span>
                </Button>
              </div>
            </div>

            {/* Quick Status Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-5 mt-5 border-t border-emerald-200/60 dark:border-emerald-900/40 font-mono text-xs">
              <div className="flex items-center gap-2">
                <span className="text-[var(--ink-muted)]">Active Key:</span>
                <span className="font-semibold text-[var(--ink-primary)]">
                  {indexNowStatus?.key || 'hatchpen-indexnow-key'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[var(--ink-muted)]">Verification File:</span>
                <a
                  href={indexNowStatus?.verificationUrl || 'https://hatchpen.com/hatchpen-indexnow-key.txt'}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-emerald-700 dark:text-emerald-300 underline inline-flex items-center gap-1"
                >
                  <span>key.txt</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">✓ Live</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[var(--ink-muted)]">Live Sitemap URLs:</span>
                <span className="font-semibold text-[var(--ink-primary)]">
                  {indexNowStatus?.totalIndexedUrlsInSitemap ? `${indexNowStatus.totalIndexedUrlsInSitemap} URLs` : '150+ URLs'}
                </span>
              </div>
            </div>
          </div>

          {/* TWO COLUMN ACTIONS: BULK SUBMISSION & TARGETED URL PING */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* CARD 1: CATALOG-WIDE SUBMISSION */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 shadow-xs flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-[var(--ink-primary)] font-serif text-base font-bold">
                  <Zap className="h-4 w-4 text-[var(--accent)]" />
                  <h3>Submit Entire Catalog to IndexNow</h3>
                </div>
                <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                  Queries all public, indexable stories, published chapters, author profiles, and curated browsing shelves directly from the database and dispatches them in one bulk batch to the IndexNow protocol network.
                </p>
              </div>

              {indexNowSubmitResult && (
                <div
                  className={`p-3.5 rounded-lg border text-xs font-mono ${
                    indexNowSubmitResult.success
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                      : 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                  }`}
                >
                  <div className="font-semibold flex items-center gap-1.5">
                    {indexNowSubmitResult.success ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                    )}
                    <span>{indexNowSubmitResult.success ? 'Success' : 'Notice'}</span>
                  </div>
                  <p className="mt-1">{indexNowSubmitResult.message}</p>
                  {indexNowSubmitResult.totalUrls > 0 && (
                    <p className="text-[10px] mt-1 opacity-80">
                      Total Dispatched: {indexNowSubmitResult.totalUrls} URLs
                    </p>
                  )}
                </div>
              )}

              <div>
                <Button
                  variant="primary"
                  size="md"
                  onClick={handleBulkSubmitCatalogToIndexNow}
                  disabled={isSubmittingCatalogIndexNow}
                  className="w-full font-mono text-xs flex items-center justify-center gap-2"
                >
                  {isSubmittingCatalogIndexNow ? (
                    <>
                      <RefreshCw className="h-4 w-4 animate-spin" />
                      <span>Submitting Catalog to IndexNow...</span>
                    </>
                  ) : (
                    <>
                      <Radio className="h-4 w-4" />
                      <span>Submit All Sitemap URLs to IndexNow Now</span>
                    </>
                  )}
                </Button>
              </div>
            </div>

            {/* CARD 2: TARGETED URL PING */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 shadow-xs flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-[var(--ink-primary)] font-serif text-base font-bold">
                  <Send className="h-4 w-4 text-[var(--accent)]" />
                  <h3>Ping Specific URL / Path</h3>
                </div>
                <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                  Enter an absolute or relative HatchPen path (e.g. <code className="font-mono text-[11px] bg-[var(--bg-subtle)] px-1 py-0.5 rounded">/works/pleasure-after-dark</code>) to instantly ping Microsoft Bing, IndexNow, and sitemap listeners.
                </p>
              </div>

              <form onSubmit={handleCustomPingUrl} className="space-y-3">
                <div className="relative">
                  <input
                    type="text"
                    value={customPingUrlInput}
                    onChange={(e) => setCustomPingUrlInput(e.target.value)}
                    placeholder="/works/slug or https://hatchpen.com/read/slug/ch-1"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] font-mono placeholder:text-[var(--ink-faint)] focus:outline-hidden focus:border-[var(--accent)]"
                  />
                </div>

                {customPingResult && (
                  <div
                    className={`p-2.5 rounded-lg border text-xs font-mono ${
                      customPingResult.success
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                        : 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                    }`}
                  >
                    {customPingResult.message}
                  </div>
                )}

                <Button
                  type="submit"
                  variant="subtle"
                  size="md"
                  disabled={isPingingCustomUrl || !customPingUrlInput.trim()}
                  className="w-full font-mono text-xs flex items-center justify-center gap-2"
                >
                  {isPingingCustomUrl ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      <span>Dispatching Notification...</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5" />
                      <span>Ping Targeted URL</span>
                    </>
                  )}
                </Button>
              </form>
            </div>
          </div>

          {/* NETWORK PARTICIPANTS & PROTOCOL DIAGNOSTICS */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 shadow-xs space-y-4">
            <h3 className="font-serif text-base font-bold text-[var(--ink-primary)]">
              Supported Search Engine Networks &amp; Live Triggers
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-xs text-[var(--ink-primary)]">Microsoft Bing</span>
                  <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">Active</span>
                </div>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  IndexNow Protocol + Sitemap Ping (`https://www.bing.com/ping`)
                </p>
              </div>

              <div className="p-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-xs text-[var(--ink-primary)]">Yandex Search</span>
                  <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">Active</span>
                </div>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Direct IndexNow endpoint listener across Eastern Europe &amp; Global.
                </p>
              </div>

              <div className="p-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-xs text-[var(--ink-primary)]">Seznam.cz &amp; Naver</span>
                  <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">Active</span>
                </div>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Participating IndexNow search partners in EU and South Korea.
                </p>
              </div>

              <div className="p-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-xs text-[var(--ink-primary)]">WebSub &amp; Sitemaps</span>
                  <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">Active</span>
                </div>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  PubSubHubbub hub (`pubsubhubbub.appspot.com`) for real-time RSS updates.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 text-xs text-amber-900 dark:text-amber-200 space-y-1">
              <span className="font-semibold font-mono text-[11px] uppercase tracking-wide">
                Automatic Background Triggering Invariant:
              </span>
              <p className="leading-relaxed">
                Whenever a writer publishes a new chapter or updates a manuscript via HatchPen Drafting Desk, the system automatically triggers a non-blocking background notification with the story URL, chapter URL, author profile, and literary genre hub URL without slowing down the writer's experience.
              </p>
            </div>
          </div>
        </section>
      ) : activeAdminSection === 'contests' ? (
        /* WRITING CONTESTS ADMINISTRATION SECTION */
        <section className="space-y-8">
          {/* BANNER */}
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 p-5 sm:p-6 shadow-xs">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Trophy className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                  <h2 className="font-serif text-lg sm:text-xl font-bold text-[var(--ink-primary)]">
                    Monthly Indie Writer Contest Administration
                  </h2>
                  <span className="rounded-full bg-amber-100 dark:bg-amber-900 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700 px-2.5 py-0.5 text-[10px] font-mono font-bold">
                    ₹{adminContestData?.contest?.prize_inr || 2000} Payout
                  </span>
                </div>
                <p className="text-xs text-[var(--ink-muted)] max-w-2xl leading-relaxed">
                  Configure monthly contest themes, category restrictions, inspect participating manuscripts, access verified author UPI IDs, and declare official winners based on maximum reader likes.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={loadAdminContest}
                  disabled={isLoadingContest}
                  className="font-mono text-xs flex items-center gap-1.5"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isLoadingContest ? 'animate-spin' : ''}`} />
                  <span>Refresh Entries</span>
                </Button>
              </div>
            </div>
          </div>

          {/* TWO COLUMN GRID: CONTEST CONFIGURATION & CONTEST METRICS */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* CONFIGURATION FORM */}
            <div className="lg:col-span-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2 text-[var(--ink-primary)] font-serif text-base font-bold">
                <Sparkles className="h-4 w-4 text-[var(--accent)]" />
                <h3>Contest Settings</h3>
              </div>

              <form onSubmit={handleSaveContest} className="space-y-3.5">
                {adminContestData?.contest?.end_date &&
                  new Date(adminContestData.contest.end_date).getTime() < Date.now() &&
                  adminContestData.contest.status === 'active' && (
                    <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] font-mono text-amber-700 dark:text-amber-300">
                      Stored window expired ({String(adminContestData.contest.end_date).slice(0, 10)}). Save as Active to automatically roll dates to the current month.
                    </div>
                  )}

                <div className="space-y-1">
                  <label className="text-xs font-mono text-[var(--ink-muted)]">
                    Contest Title
                  </label>
                  <input
                    type="text"
                    value={contestTitleInput}
                    onChange={(e) => setContestTitleInput(e.target.value)}
                    placeholder="e.g. The HatchPen Indie Writer Contest — ₹2,000 Cash Prize"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] font-medium focus:outline-hidden focus:border-[var(--ink-primary)]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-mono text-[var(--ink-muted)]">
                    Theme / Prompt Title
                  </label>
                  <input
                    type="text"
                    value={contestThemeInput}
                    onChange={(e) => setContestThemeInput(e.target.value)}
                    placeholder="e.g. Open Theme or Winter Thrillers"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] font-medium focus:outline-hidden focus:border-[var(--ink-primary)]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-mono text-[var(--ink-muted)] flex items-center justify-between">
                    <span>Genre (Important • Highlighted in Contest)</span>
                    <span className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold uppercase">Key Focus</span>
                  </label>
                  <input
                    type="text"
                    value={contestGenreInput}
                    onChange={(e) => setContestGenreInput(e.target.value)}
                    placeholder="e.g. All Genres, Mystery & Thriller, Romance, Sci-Fi..."
                    className="w-full rounded-lg border border-amber-500/40 bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] font-medium focus:outline-hidden focus:border-amber-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-mono text-[var(--ink-muted)]">
                    Category Restriction
                  </label>
                  <select
                    value={contestCategoryInput}
                    onChange={(e) => setContestCategoryInput(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] font-medium focus:outline-hidden focus:border-[var(--ink-primary)]"
                  >
                    <option value="all">All Categories (Open)</option>
                    <option value="Novels">Novels</option>
                    <option value="Short Stories">Short Stories</option>
                    <option value="Serialized Fiction">Serialized Fiction</option>
                    <option value="Flash Fiction">Flash Fiction</option>
                    <option value="Poetry">Poetry</option>
                    <option value="Essays">Essays</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-mono text-[var(--ink-muted)]">
                      Prize (INR)
                    </label>
                    <input
                      type="number"
                      value={contestPrizeInput}
                      onChange={(e) => setContestPrizeInput(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] font-mono focus:outline-hidden focus:border-[var(--ink-primary)]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-mono text-[var(--ink-muted)]">
                      Contest Status
                    </label>
                    <select
                      value={contestStatusInput}
                      onChange={(e) => setContestStatusInput(e.target.value as any)}
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] font-medium focus:outline-hidden focus:border-[var(--ink-primary)]"
                    >
                      <option value="active">Active (Open)</option>
                      <option value="evaluating">Evaluating (Review)</option>
                      <option value="completed">Completed (Winner Set)</option>
                      <option value="upcoming">Upcoming</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-mono text-[var(--ink-muted)]">
                      Start Date (UTC)
                    </label>
                    <input
                      type="date"
                      value={contestStartDateInput}
                      onChange={(e) => setContestStartDateInput(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] font-mono focus:outline-hidden focus:border-[var(--ink-primary)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-mono text-[var(--ink-muted)]">
                      End Date (UTC)
                    </label>
                    <input
                      type="date"
                      value={contestEndDateInput}
                      onChange={(e) => setContestEndDateInput(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] font-mono focus:outline-hidden focus:border-[var(--ink-primary)]"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-mono text-[var(--ink-muted)]">
                    Rules / Notes (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={contestRulesInput}
                    onChange={(e) => setContestRulesInput(e.target.value)}
                    placeholder="e.g. Maximum verified reader likes wins."
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] font-medium focus:outline-hidden focus:border-[var(--ink-primary)]"
                  />
                </div>

                <div className="space-y-1">
                  {(() => {
                    const activeParticipantsCount = Number(
                      adminContestData?.activeEntriesCount ??
                        (adminContestData?.entries || []).filter(
                          (e: any) =>
                            e.isActiveParticipant !== false &&
                            ['accepted', 'winner'].includes(String(e.status || '').toLowerCase()) &&
                            String(e.work?.publication_status || '').toLowerCase() === 'published' &&
                            String(e.work?.visibility || '').toLowerCase() === 'public'
                        ).length
                    )
                    const totalRowsCount = Number(
                      adminContestData?.totalEntriesCount ?? (adminContestData?.entries?.length || 0)
                    )
                    const boostNum = Math.max(0, Number(contestBoostInput) || 0)
                    return (
                      <>
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-mono text-[var(--ink-muted)]">
                            Extra Contestants Count (Boost)
                          </label>
                          <span className="text-[10px] font-mono text-[var(--ink-tertiary)]">
                            Total Shown Publicly: {activeParticipantsCount + boostNum}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setContestBoostInput(String(Math.max(0, (Number(contestBoostInput) || 0) - 1)))}
                            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono font-bold text-[var(--ink-primary)] hover:border-[var(--ink-primary)] cursor-pointer"
                            aria-label="Decrease extra contestants count"
                          >
                            −
                          </button>
                          <input
                            type="number"
                            min={0}
                            value={contestBoostInput}
                            onChange={(e) => setContestBoostInput(e.target.value)}
                            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] font-mono focus:outline-hidden focus:border-[var(--ink-primary)]"
                          />
                          <button
                            type="button"
                            onClick={() => setContestBoostInput(String(Math.max(0, (Number(contestBoostInput) || 0) + 1)))}
                            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono font-bold text-[var(--ink-primary)] hover:border-[var(--ink-primary)] cursor-pointer"
                            aria-label="Increase extra contestants count"
                          >
                            +
                          </button>
                        </div>
                        <p className="text-[10px] text-[var(--ink-muted)] font-mono">
                          Active real participants: {activeParticipantsCount}
                          {totalRowsCount > activeParticipantsCount
                            ? ` (${totalRowsCount} total rows excl. inactive)`
                            : ''}. Public total = {activeParticipantsCount} active + {boostNum} boost.
                        </p>
                      </>
                    )
                  })()}
                </div>

                {contestUpdateNotice && (
                  <p
                    className={`text-xs font-mono font-medium ${
                      contestUpdateNotice.type === 'error'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {contestUpdateNotice.message}
                  </p>
                )}

                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={isSavingContest}
                  className="w-full font-mono text-xs flex items-center justify-center gap-2 mt-2"
                >
                  {isSavingContest ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      <span>Saving Settings...</span>
                    </>
                  ) : (
                    <span>Save Contest Configuration</span>
                  )}
                </Button>
              </form>
            </div>

            {/* PARTICIPATING ENTRIES & UPI REGISTRY */}
            <div className="lg:col-span-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[var(--ink-primary)] font-serif text-base font-bold">
                  <Users className="h-4 w-4 text-[var(--accent)]" />
                  <h3>
                    Active Participants (
                    {adminContestData?.activeEntriesCount ??
                      (adminContestData?.entries || []).filter((e: any) => e.isActiveParticipant !== false).length}
                    )
                  </h3>
                </div>
                <span className="text-xs font-mono text-[var(--ink-muted)]">
                  Total Public: {(adminContestData?.activeEntriesCount ?? adminContestData?.entries?.length ?? 0) + Math.max(0, Number(contestBoostInput) || 0)}
                </span>
              </div>

              {!adminContestData?.entries || adminContestData.entries.length === 0 ? (
                <div className="py-12 text-center rounded-lg border border-dashed border-[var(--border-subtle)] p-6 space-y-2">
                  <Trophy className="h-8 w-8 text-[var(--ink-tertiary)] mx-auto" />
                  <p className="font-serif text-sm text-[var(--ink-muted)]">
                    No manuscripts have been entered into this month's contest yet.
                  </p>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Authors can enter their stories via the public <code className="font-mono bg-[var(--bg-subtle)] px-1 py-0.5 rounded">/writing-contests</code> page.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-muted)]">
                      <tr>
                        <th className="py-2.5 px-3">Rank</th>
                        <th className="py-2.5 px-3">Manuscript</th>
                        <th className="py-2.5 px-3">Author</th>
                        <th className="py-2.5 px-3">UPI ID (For Payout)</th>
                        <th className="py-2.5 px-3 text-right">Likes</th>
                        <th className="py-2.5 px-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] font-sans">
                      {[...adminContestData.entries]
                        .sort((a, b) => Number(b.work?.like_count || 0) - Number(a.work?.like_count || 0))
                        .map((entry, idx) => {
                          const isWinner = adminContestData?.contest?.winner_work_id === entry.work?.id
                          return (
                            <tr
                              key={entry.id}
                              className={`hover:bg-[var(--bg-subtle)]/50 transition-colors ${
                                isWinner ? 'bg-amber-500/10' : ''
                              }`}
                            >
                              <td className="py-2.5 px-3 font-mono font-bold">
                                {idx === 0 ? '🥇 #1' : idx === 1 ? '🥈 #2' : idx === 2 ? '🥉 #3' : `#${idx + 1}`}
                              </td>
                              <td className="py-2.5 px-3 max-w-[180px]">
                                <a
                                  href={`/works/${entry.work?.slug || entry.work?.id}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-medium text-[var(--ink-primary)] hover:underline truncate block"
                                >
                                  {entry.work?.title || 'Untitled Work'}
                                </a>
                                <span className="text-[10px] text-[var(--ink-tertiary)] flex flex-wrap items-center gap-1.5 mt-0.5">
                                  <span>{entry.work?.category || 'Fiction'}</span>
                                  {entry.work?.publication_status && (
                                    <span
                                      className={`px-1.5 py-0.5 rounded border font-mono text-[9px] uppercase font-semibold ${
                                        String(entry.work.publication_status).toLowerCase() === 'published'
                                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                                          : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20'
                                      }`}
                                    >
                                      {entry.work.publication_status}
                                    </span>
                                  )}
                                  {entry.work?.visibility && (
                                    <span className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] font-mono text-[9px] uppercase text-[var(--ink-muted)]">
                                      {entry.work.visibility}
                                    </span>
                                  )}
                                </span>
                              </td>
                              <td className="py-2.5 px-3">
                                <span className="font-medium text-[var(--ink-primary)] block">
                                  {entry.author?.display_name || entry.author?.full_name || entry.author?.username}
                                </span>
                                <span className="font-mono text-[10px] text-[var(--ink-tertiary)]">
                                  @{entry.author?.username}
                                </span>
                                {entry.isActiveParticipant === false && (
                                  <span className="mt-0.5 inline-block px-1.5 py-0.5 rounded bg-red-500/10 border border-red-500/20 font-mono text-[9px] text-red-600 dark:text-red-400">
                                    Inactive ({entry.status !== 'accepted' && entry.status !== 'winner' ? entry.status : 'Hidden/Draft'})
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 font-mono">
                                <div className="flex items-center gap-1.5">
                                  {entry.upi_id && entry.upi_id !== 'pending_winner_payout' ? (
                                    <>
                                      <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold text-[11px] select-all">
                                        {entry.upi_id}
                                      </span>
                                      <button
                                        onClick={() => {
                                          navigator.clipboard.writeText(entry.upi_id)
                                          setCopiedId(entry.id)
                                          setTimeout(() => setCopiedId(null), 2000)
                                        }}
                                        className="p-1 rounded hover:bg-[var(--bg-subtle)] text-[var(--ink-muted)] transition-colors cursor-pointer"
                                        title="Copy UPI ID"
                                      >
                                        {copiedId === entry.id ? (
                                          <Check className="h-3 w-3 text-emerald-600" />
                                        ) : (
                                          <Copy className="h-3 w-3" />
                                        )}
                                      </button>
                                    </>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--ink-muted)] border border-[var(--border-subtle)] text-[11px]">
                                      Pending Winner Payout
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-[var(--ink-primary)]">
                                {formatHeartCount(entry.work?.like_count || 0)}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                {isWinner ? (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500 text-white font-mono text-[10px] font-bold">
                                    <Trophy className="h-3 w-3" />
                                    <span>Winner</span>
                                  </span>
                                ) : (
                                  <button
                                    onClick={() => handleSelectWinner(entry.work?.id)}
                                    disabled={isSavingContest}
                                    className="px-2.5 py-1 rounded-md bg-[var(--ink-primary)] text-[var(--accent-contrast)] hover:opacity-90 font-mono text-[10px] font-medium transition-opacity cursor-pointer"
                                  >
                                    Declare Winner
                                  </button>
                                )}
                              </td>
                            </tr>
                          )
                        })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </section>
      ) : (
        /* COMPANY ACCESS REQUESTS SECTION */
        <section className="space-y-6">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Building2 className="h-5 w-5 text-[var(--accent)]" />
                <h2 className="font-serif text-lg sm:text-xl font-bold text-[var(--ink-primary)]">
                  Article Studio Requests
                </h2>
                <span className="rounded-full bg-[var(--bg-subtle)] border border-[var(--border-subtle)] px-2.5 py-0.5 text-[10px] font-mono font-semibold text-[var(--ink-muted)]">
                  {companyRequests.filter((r) => r.status === 'pending').length} Pending
                </span>
              </div>
              <p className="text-xs text-[var(--ink-muted)]">
                Approve or reject user requests submitted from HatchPen Settings. Approved studios generate a <code className="font-mono">/company/&lt;slug&gt;/sign_up</code> Article Studio link.
              </p>
            </div>

            <button
              onClick={() => void loadCompanyAccessRequests()}
              disabled={loadingCompanyRequests}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-xs font-mono hover:opacity-80 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingCompanyRequests ? 'animate-spin' : ''}`} />
              <span>Refresh Requests</span>
            </button>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-x-auto">
            {loadingCompanyRequests && companyRequests.length === 0 ? (
              <div className="py-12 text-center text-xs font-mono text-[var(--ink-muted)]">
                Loading Article Studio requests...
              </div>
            ) : companyRequests.length === 0 ? (
              <div className="py-14 px-6 text-center space-y-2">
                <Building2 className="h-8 w-8 text-[var(--ink-tertiary)] mx-auto" />
                <p className="text-xs text-[var(--ink-muted)]">
                  No users have requested an Article Studio from Settings yet.
                </p>
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-muted)]">
                  <tr>
                    <th className="py-3 px-4">HatchPen User</th>
                    <th className="py-3 px-4">Studio / Company</th>
                    <th className="py-3 px-4">Requested URL</th>
                    <th className="py-3 px-4">Note</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Requested</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {companyRequests.map((req) => (
                    <tr key={req.id} className="hover:bg-[var(--bg-subtle)]/40">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <UnisexAvatar
                            size="sm"
                            avatarPath={req.userAvatarPath}
                            seed={req.userUsername}
                          />
                          <div>
                            <p className="font-medium text-[var(--ink-primary)]">
                              {req.userDisplayName}
                            </p>
                            <p className="text-[11px] font-mono text-[var(--ink-muted)]">
                              @{req.userUsername}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-medium">{req.companyName}</td>
                      <td className="py-3 px-4 font-mono text-[11px]">{req.companySignupPath}</td>
                      <td className="py-3 px-4 text-[var(--ink-muted)] max-w-[220px] truncate">
                        {req.note || '—'}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase ${
                            req.status === 'approved'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : req.status === 'rejected'
                                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {req.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-[var(--ink-muted)] whitespace-nowrap">
                        {new Date(req.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                        {req.status !== 'approved' && (
                          <button
                            type="button"
                            disabled={reviewingCompanyReqId === req.id}
                            onClick={() => void handleReviewCompanyAccessRequest(req.id, 'approve')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono text-[11px] font-semibold hover:bg-emerald-500/25 cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            <span>Approve</span>
                          </button>
                        )}
                        {req.status !== 'rejected' && (
                          <button
                            type="button"
                            disabled={reviewingCompanyReqId === req.id}
                            onClick={() => void handleReviewCompanyAccessRequest(req.id, 'reject')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 font-mono text-[11px] hover:bg-rose-500/20 cursor-pointer disabled:opacity-50"
                          >
                            <X className="h-3 w-3" />
                            <span>Reject</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      )}

      {/* ACTS & CHAPTERS READERSHIP BREAKDOWN POPUP MODAL (ANIMATED) */}
      <AnimatePresence>
        {selectedWorkForActs && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop with fade-in animation */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setSelectedWorkForActs(null)}
              className="fixed inset-0 bg-black/60 backdrop-blur-xs cursor-pointer"
            />

            {/* Modal Card with spring zoom & slide animation */}
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 16 }}
              transition={{ type: 'spring', damping: 25, stiffness: 320 }}
              className="relative w-full max-w-xl max-h-[88vh] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl z-10 flex flex-col"
            >
              {/* Header */}
              <div className="flex items-start justify-between p-5 sm:p-6 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40">
                <div className="space-y-1 pr-6">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase tracking-wider bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--ink-muted)]">
                      Readership Breakdown
                    </span>
                    <Badge variant="outline" size="sm" className="font-mono text-[10px]">
                      {selectedWorkForActs.status}
                    </Badge>
                  </div>
                  <h3 className="font-serif text-lg sm:text-xl font-bold text-[var(--ink-primary)] line-clamp-1">
                    {selectedWorkForActs.title}
                  </h3>
                  <div className="flex items-center gap-2 text-xs font-mono text-[var(--ink-muted)]">
                    <span>By {selectedWorkForActs.author.name}</span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[var(--ink-primary)]">
                      <Eye className="h-3.5 w-3.5" />
                      {selectedWorkForActs.viewCount.toLocaleString()} Total Manuscript Views
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedWorkForActs(null)}
                  className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)] transition-all cursor-pointer"
                  title="Close popup"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Body: Acts List with View Counts */}
              <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
                {loadingActsAnalytics ? (
                  <div className="py-12 text-center space-y-3 font-mono text-xs text-[var(--ink-muted)]">
                    <RefreshCw className="h-6 w-6 mx-auto animate-spin text-[var(--ink-faint)]" />
                    <span>Loading Acts view counts...</span>
                  </div>
                ) : actsAnalyticsData.length === 0 ? (
                  <div className="py-8 text-center text-xs font-mono text-[var(--ink-muted)]">
                    No acts configured for this manuscript yet.
                  </div>
                ) : (
                  actsAnalyticsData.map((act, actIdx) => (
                    <motion.div
                      key={act.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: actIdx * 0.06 }}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] overflow-hidden transition-all hover:border-[var(--border-strong)]"
                    >
                      {/* Act Header Row with Total Act Views */}
                      <div className="flex items-center justify-between p-4 bg-[var(--bg-subtle)]/70 border-b border-[var(--border-subtle)]">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-[var(--ink-primary)] uppercase tracking-wider">
                              {act.title}
                            </span>
                            <span className="text-[10px] font-mono text-[var(--ink-muted)]">
                              ({act.chaptersCount} chapters)
                            </span>
                          </div>
                          {act.description && (
                            <p className="text-[11px] font-serif text-[var(--ink-muted)] line-clamp-1 italic">
                              {act.description}
                            </p>
                          )}
                        </div>

                        {/* Act View Count Pill */}
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-mono text-xs font-bold text-[var(--ink-primary)] shadow-2xs">
                          <Eye className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                          <span>{(Number(act.viewCount) || 0).toLocaleString()} views</span>
                        </div>
                      </div>

                      {/* Chapters within Act */}
                      <div className="divide-y divide-[var(--border-subtle)] p-1">
                        {act.chapters.map((ch) => (
                          <div
                            key={ch.id}
                            className="flex items-center justify-between px-3 py-2 text-xs font-mono hover:bg-[var(--bg-subtle)]/50 rounded-md transition-colors"
                          >
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] text-[var(--ink-faint)] w-5 text-right">
                                #{ch.chapterNumber}
                              </span>
                              <span className="font-medium text-[var(--ink-primary)] line-clamp-1">
                                {ch.title}
                              </span>
                            </div>

                            <div className="flex items-center gap-2 text-right">
                              <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
                                {Number(ch.viewCount || 0).toLocaleString()} views
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  ))
                )}
              </div>

              {/* Footer */}
              <div className="p-4 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/30 flex items-center justify-between text-xs font-mono">
                <span className="text-[var(--ink-muted)] text-[11px]">
                  {actsAnalyticsData.length} Acts • Click backdrop to close
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedWorkForActs(null)}
                  className="text-xs"
                >
                  Done
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* PERMANENT PURGE CONFIRMATION MODAL */}
      {purgeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-lg rounded-2xl border border-rose-300 dark:border-rose-900 bg-[var(--bg-surface)] p-6 sm:p-8 shadow-2xl space-y-6">
            
            {/* Modal Header */}
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                <ShieldAlert className="h-6 w-6 stroke-[2]" />
              </div>
              <div className="space-y-1">
                <h3 className="font-serif text-xl font-bold text-[var(--ink-primary)]">
                  Irreversible User Purge
                </h3>
                <p className="text-xs text-[var(--ink-muted)]">
                  Complete dual destruction across Clerk Authentication and Supabase PostgreSQL.
                </p>
              </div>
            </div>

            {/* Target Account Summary Box */}
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 space-y-2 font-mono text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--ink-muted)]">Target User:</span>
                <span className="font-bold text-[var(--ink-primary)]">{purgeTarget.displayName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--ink-muted)]">Email:</span>
                <span className="text-[var(--ink-primary)]">{purgeTarget.email}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--ink-muted)]">Clerk ID:</span>
                <span className="text-[var(--ink-primary)]">{purgeTarget.clerkId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--ink-muted)]">Associated Works:</span>
                <span className="text-[var(--ink-primary)]">{purgeTarget.works.length} manuscripts</span>
              </div>
            </div>

            {/* Warning Checklist */}
            <div className="space-y-2 text-xs text-rose-700 dark:text-rose-300 bg-rose-50/80 dark:bg-rose-950/30 p-3.5 rounded-lg border border-rose-200 dark:border-rose-900/50">
              <p className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                This will execute the following purge cascade:
              </p>
              <ul className="list-disc pl-5 space-y-1 font-mono text-[11px]">
                <li>Permanently delete Clerk user login, credentials, and OAuth connections.</li>
                <li>Cascade delete Supabase profile and user preferences.</li>
                <li>Flush all authored manuscripts, chapters, and drafts from works table.</li>
                <li>Remove all active reading progress, bookmarks, and library saves.</li>
                <li>Erase follower links, social comments, and notifications.</li>
              </ul>
            </div>

            {/* Safety Confirmation Input */}
            <div className="space-y-2">
              <label className="block text-xs font-mono text-[var(--ink-secondary)]">
                Type <span className="font-bold text-rose-600 dark:text-rose-400">PURGE</span> to confirm destruction:
              </label>
              <input
                type="text"
                value={purgeConfirmText}
                onChange={(e) => setPurgeConfirmText(e.target.value)}
                placeholder="Type PURGE in capital letters"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-mono text-[var(--ink-primary)] placeholder-[var(--ink-faint)] focus:outline-none focus:border-rose-600 focus:ring-1 focus:ring-rose-600"
                disabled={isPurging}
                autoFocus
              />
            </div>

            {/* Status Feedback Message */}
            {purgeResult && (
              <div
                className={`p-3 rounded-lg text-xs font-mono ${
                  purgeResult.success
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                    : 'bg-rose-50 text-rose-700 dark:bg-rose-950/30 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                }`}
              >
                {purgeResult.message}
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setPurgeTarget(null)
                  setPurgeConfirmText('')
                  setPurgeResult(null)
                }}
                disabled={isPurging}
                className="px-4 py-2 text-xs font-mono text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={executePurge}
                disabled={purgeConfirmText.trim().toUpperCase() !== 'PURGE' || isPurging}
                className="inline-flex items-center gap-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white px-5 py-2 text-xs font-mono font-semibold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shadow-sm"
              >
                {isPurging ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    <span>Purging from Clerk & Supabase...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Execute Purge</span>
                  </>
                )}
              </button>
            </div>

          </div>
        </div>
      )}

      {/* CUSTOMIZE USER PROFILE & VISIBILITY MODAL */}
      {showCustomizeUserModal && customizeTargetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 sm:p-8 shadow-2xl space-y-6">
            
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-3">
                <UnisexAvatar
                  src={customizeAvatarUrl || customizeTargetUser.avatarUrl}
                  name={customizeDisplayName || customizeTargetUser.displayName}
                  size="lg"
                />
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-serif text-lg font-semibold text-[var(--ink-primary)]">
                      Customize Profile & Visibility
                    </h3>
                    {customizeTargetUser.isMock ? (
                      <Badge variant="subtle" size="sm">Mock Persona</Badge>
                    ) : (
                      <Badge variant="outline" size="sm">User Account</Badge>
                    )}
                  </div>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Configure persona details, public visibility, and stats display for @{customizeTargetUser.username}.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomizeUserModal(false)}
                className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition-colors p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Error Message */}
            {customizeUserError && (
              <div className="p-3.5 rounded-lg border border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300 text-xs flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{customizeUserError}</span>
              </div>
            )}

            <form onSubmit={handleSaveUserCustomization} className="space-y-6">
              {/* SECTION 1: PROFILE DETAILS */}
              <div className="space-y-4">
                <h4 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--ink-primary)]">
                  1. Profile Details & Persona
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[11px] font-mono text-[var(--ink-secondary)]">Display Name *</label>
                    <input
                      type="text"
                      required
                      value={customizeDisplayName}
                      onChange={(e) => setCustomizeDisplayName(e.target.value)}
                      placeholder="e.g. Elena Vasquez"
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-mono text-[var(--ink-secondary)]">Handle (@username) *</label>
                    <input
                      type="text"
                      required
                      value={customizeUsername}
                      onChange={(e) => setCustomizeUsername(e.target.value)}
                      placeholder="e.g. elenavasquez"
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-[11px] font-mono text-[var(--ink-secondary)]">Avatar URL</label>
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      {PRESET_MOCK_AVATARS.map((preset, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setCustomizeAvatarUrl(preset.url)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-mono transition-all cursor-pointer ${
                            customizeAvatarUrl === preset.url
                              ? 'border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--accent-contrast)] font-semibold'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                          }`}
                        >
                          <img src={preset.url} alt="" className="h-3.5 w-3.5 rounded-full object-cover" />
                          <span>{preset.label}</span>
                        </button>
                      ))}
                    </div>
                    <input
                      type="url"
                      value={customizeAvatarUrl}
                      onChange={(e) => setCustomizeAvatarUrl(e.target.value)}
                      placeholder="https://images.unsplash.com/photo-..."
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-[11px] font-mono text-[var(--ink-secondary)]">Biography</label>
                    <textarea
                      rows={2}
                      value={customizeBio}
                      onChange={(e) => setCustomizeBio(e.target.value)}
                      placeholder="Brief author biography or reader journey..."
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors resize-none"
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-[11px] font-mono text-[var(--ink-secondary)]">Location</label>
                    <input
                      type="text"
                      value={customizeLocation}
                      onChange={(e) => setCustomizeLocation(e.target.value)}
                      placeholder="e.g. Prague, Czechia"
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                    />
                  </div>
                </div>
              </div>

              {/* SECTION 2: HIDE / SHOW CONTROLS (UNIFIED SINGLE CARD) */}
              <div className="space-y-3">
                <h4 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--ink-primary)]">
                  2. Visibility & Hide/Show Settings (Single Card)
                </h4>

                <div className="p-4 sm:p-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] space-y-4">
                  {/* Part A: Profile Visibility */}
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-0.5 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-semibold text-[var(--ink-primary)]">
                          Profile Visibility
                        </p>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-medium ${
                            customizeIsPublic
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                              : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800'
                          }`}
                        >
                          {customizeIsPublic ? 'Public Profile' : 'Private (Default)'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--ink-muted)]">
                        {customizeIsPublic
                          ? 'Signed-in HatchPen members can view this profile, bio, and chosen public statistics.'
                          : 'Profile is private. Other users see "This Profile is Private".'}
                      </p>
                    </div>
                    <div className="shrink-0 flex items-center justify-center p-1">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={customizeIsPublic}
                        onClick={() => setCustomizeIsPublic(!customizeIsPublic)}
                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                          customizeIsPublic
                            ? 'bg-[var(--ink-primary)]'
                            : 'bg-[var(--border-strong)]'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                            customizeIsPublic ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Divider */}
                  <div className="border-t border-[var(--border-subtle)]" />

                  {/* Part B: Works Catalog Visibility */}
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-0.5 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-semibold text-[var(--ink-primary)]">
                          Works & Manuscripts Catalog
                        </p>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-medium ${
                            customizeWorksVisibility === 'public'
                              ? 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border border-[var(--border-subtle)]'
                              : 'bg-neutral-200 dark:bg-neutral-800 text-[var(--ink-muted)]'
                          }`}
                        >
                          {customizeWorksVisibility === 'public' ? 'Public' : 'Hidden'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--ink-muted)]">
                        {customizeWorksVisibility === 'public'
                          ? 'Authored works are displayed in the catalog on this profile.'
                          : 'Authored works are hidden from visitors on this profile.'}
                      </p>
                    </div>
                    <div className="shrink-0 flex items-center justify-center p-1">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={customizeWorksVisibility === 'public'}
                        onClick={() =>
                          setCustomizeWorksVisibility(
                            customizeWorksVisibility === 'public' ? 'hidden' : 'public'
                          )
                        }
                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                          customizeWorksVisibility === 'public'
                            ? 'bg-[var(--ink-primary)]'
                            : 'bg-[var(--border-strong)]'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                            customizeWorksVisibility === 'public' ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Divider */}
                  <div className="border-t border-[var(--border-subtle)]" />

                  {/* Part C: Identity Visibility (DP, Name, Username) */}
                  <div className="space-y-2.5">
                    <div>
                      <p className="text-[11px] font-mono uppercase tracking-wider font-semibold text-[var(--ink-primary)]">
                        Profile Identity & Details
                      </p>
                      <p className="text-[10px] text-[var(--ink-muted)]">
                        Control public visibility of the display photo, full name, and handle badge.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {/* Show/Hide DP / Avatar */}
                      <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] cursor-pointer hover:border-[var(--border-strong)] transition-colors">
                        <div className="space-y-0.5 pr-2">
                          <span className="text-xs font-medium text-[var(--ink-primary)] block">
                            Display Picture (DP)
                          </span>
                          <span className="text-[10px] text-[var(--ink-muted)] block">
                            {customizeShowAvatar ? 'Custom photo visible' : 'Silhouette placeholder'}
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          checked={customizeShowAvatar}
                          onChange={(e) => setCustomizeShowAvatar(e.target.checked)}
                          className="rounded border-[var(--border-strong)] text-[var(--ink-primary)] focus:ring-[var(--ink-primary)] h-4 w-4"
                        />
                      </label>

                      {/* Show/Hide Name */}
                      <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] cursor-pointer hover:border-[var(--border-strong)] transition-colors">
                        <div className="space-y-0.5 pr-2">
                          <span className="text-xs font-medium text-[var(--ink-primary)] block">
                            Full Name
                          </span>
                          <span className="text-[10px] text-[var(--ink-muted)] block">
                            {customizeShowName ? 'Display name shown' : 'Hidden to public'}
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          checked={customizeShowName}
                          onChange={(e) => setCustomizeShowName(e.target.checked)}
                          className="rounded border-[var(--border-strong)] text-[var(--ink-primary)] focus:ring-[var(--ink-primary)] h-4 w-4"
                        />
                      </label>

                      {/* Show/Hide Username */}
                      <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] cursor-pointer hover:border-[var(--border-strong)] transition-colors">
                        <div className="space-y-0.5 pr-2">
                          <span className="text-xs font-medium text-[var(--ink-primary)] block">
                            Username (@handle)
                          </span>
                          <span className="text-[10px] text-[var(--ink-muted)] block">
                            {customizeShowUsername ? '@handle badge visible' : 'Hidden on profile'}
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          checked={customizeShowUsername}
                          onChange={(e) => setCustomizeShowUsername(e.target.checked)}
                          className="rounded border-[var(--border-strong)] text-[var(--ink-primary)] focus:ring-[var(--ink-primary)] h-4 w-4"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Divider */}
                  <div className="border-t border-[var(--border-subtle)]" />

                  {/* Part D: Granular Statistics (Hide / Show) */}
                  <div className="space-y-2.5">
                    <div>
                      <p className="text-[11px] font-mono uppercase tracking-wider font-semibold text-[var(--ink-primary)]">
                        Public Profile Statistics
                      </p>
                      <p className="text-[10px] text-[var(--ink-muted)]">
                        Select which metrics appear publicly on this profile.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {/* Lifetime Reads */}
                      <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] cursor-pointer hover:border-[var(--border-strong)] transition-colors">
                        <div className="space-y-0.5 pr-2">
                          <span className="text-xs font-medium text-[var(--ink-primary)] block">
                            Lifetime Reads
                          </span>
                          <span className="text-[10px] text-[var(--ink-muted)] block">
                            Show reads counter
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          checked={customizeShowReads}
                          onChange={(e) => setCustomizeShowReads(e.target.checked)}
                          className="rounded border-[var(--border-strong)] text-[var(--ink-primary)] focus:ring-[var(--ink-primary)] h-4 w-4"
                        />
                      </label>

                      {/* Followers */}
                      <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] cursor-pointer hover:border-[var(--border-strong)] transition-colors">
                        <div className="space-y-0.5 pr-2">
                          <span className="text-xs font-medium text-[var(--ink-primary)] block">
                            Followers Count
                          </span>
                          <span className="text-[10px] text-[var(--ink-muted)] block">
                            Show subscribers count
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          checked={customizeShowFollowers}
                          onChange={(e) => setCustomizeShowFollowers(e.target.checked)}
                          className="rounded border-[var(--border-strong)] text-[var(--ink-primary)] focus:ring-[var(--ink-primary)] h-4 w-4"
                        />
                      </label>

                      {/* Works Count */}
                      <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] cursor-pointer hover:border-[var(--border-strong)] transition-colors">
                        <div className="space-y-0.5 pr-2">
                          <span className="text-xs font-medium text-[var(--ink-primary)] block">
                            Works Count
                          </span>
                          <span className="text-[10px] text-[var(--ink-muted)] block">
                            Show cataloged count
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          checked={customizeShowWorksCount}
                          onChange={(e) => setCustomizeShowWorksCount(e.target.checked)}
                          className="rounded border-[var(--border-strong)] text-[var(--ink-primary)] focus:ring-[var(--ink-primary)] h-4 w-4"
                        />
                      </label>

                      {/* Reading History */}
                      <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] cursor-pointer hover:border-[var(--border-strong)] transition-colors">
                        <div className="space-y-0.5 pr-2">
                          <span className="text-xs font-medium text-[var(--ink-primary)] block">
                            Reading History
                          </span>
                          <span className="text-[10px] text-[var(--ink-muted)] block">
                            Show reading activity
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          checked={customizeShowReadingHistory}
                          onChange={(e) => setCustomizeShowReadingHistory(e.target.checked)}
                          className="rounded border-[var(--border-strong)] text-[var(--ink-primary)] focus:ring-[var(--ink-primary)] h-4 w-4"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setShowCustomizeUserModal(false)}
                  className="px-4 py-2 text-xs font-mono text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingUserCustomization}
                  className="inline-flex items-center gap-2 rounded-lg bg-[var(--ink-primary)] text-[var(--accent-contrast)] px-5 py-2 text-xs font-semibold hover:opacity-90 transition-all cursor-pointer disabled:opacity-50 shadow-xs"
                >
                  {isSavingUserCustomization && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                  <span>Save Profile & Privacy</span>
                </button>
              </div>
            </form>

          </div>
        </div>
      )}

      {/* POST WORK MODAL */}
      {showPostWorkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 sm:p-8 shadow-2xl space-y-6">

            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
              <div className="flex items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--ink-primary)] border border-[var(--border-strong)]">
                  <FileText className="h-5 w-5 stroke-[1.75]" />
                </div>
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <h3 className="font-serif text-xl font-bold text-[var(--ink-primary)]">
                      Post Manuscript as Admin
                    </h3>
                    <Badge variant="default" size="sm">Admin Level</Badge>
                  </div>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Publish an editorial work under a mock persona with full dossier or assign to an existing user name.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => { setShowPostWorkModal(false); resetPostWorkForm() }}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Author Identity Mode Switcher */}
            <div className="space-y-2">
              <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)] font-semibold">
                Author Identity Mode
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPostWorkAuthorMode('mock')}
                  className={`flex items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-mono font-semibold transition-all cursor-pointer ${
                    postWorkAuthorMode === 'mock'
                      ? 'border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--accent-contrast)] shadow-xs'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <User className="h-3.5 w-3.5" />
                  Mock Fake Profile
                </button>
                <button
                  type="button"
                  onClick={() => setPostWorkAuthorMode('existing')}
                  className={`flex items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-mono font-semibold transition-all cursor-pointer ${
                    postWorkAuthorMode === 'existing'
                      ? 'border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--accent-contrast)] shadow-xs'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  Use Name of Existing User
                </button>
              </div>
            </div>

            {/* Mock Author Fields */}
            {postWorkAuthorMode === 'mock' && (
              <div className="space-y-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 sm:p-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)] font-semibold">
                      Mock Persona Details
                    </span>
                    <Badge variant="outline" size="sm">Simulated Author</Badge>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<Sparkles className="h-3 w-3" />}
                    onClick={generateRandomPersona}
                  >
                    Random Identity
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-mono text-[var(--ink-secondary)]">Display Name *</label>
                    <input
                      type="text"
                      value={mockAuthorName}
                      onChange={(e) => {
                        const val = e.target.value
                        setMockAuthorName(val)
                        if (!mockAuthorHandle || mockAuthorHandle === mockAuthorName.toLowerCase().replace(/[^a-z0-9_-]/g, '')) {
                          setMockAuthorHandle(val.toLowerCase().replace(/[^a-z0-9_-]/g, ''))
                        }
                      }}
                      placeholder="e.g. Elena Vasquez"
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-faint)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-mono text-[var(--ink-secondary)]">Handle (@username) *</label>
                    <input
                      type="text"
                      value={mockAuthorHandle}
                      onChange={(e) => setMockAuthorHandle(e.target.value)}
                      placeholder="e.g. elenavasquez"
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--ink-primary)] placeholder-[var(--ink-faint)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-[11px] font-mono text-[var(--ink-secondary)]">Avatar Presets or Custom URL</label>
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      {PRESET_MOCK_AVATARS.map((preset, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setMockAuthorAvatar(preset.url)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-mono transition-all cursor-pointer ${
                            mockAuthorAvatar === preset.url
                              ? 'border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--accent-contrast)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                          }`}
                        >
                          <img src={preset.url} alt="" className="h-4 w-4 rounded-full object-cover" />
                          <span>{preset.label}</span>
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={mockAuthorAvatar}
                      onChange={(e) => setMockAuthorAvatar(e.target.value)}
                      placeholder="https://images.unsplash.com/..."
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-faint)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-[11px] font-mono text-[var(--ink-secondary)]">Location</label>
                    <input
                      type="text"
                      value={mockAuthorLocation}
                      onChange={(e) => setMockAuthorLocation(e.target.value)}
                      placeholder="e.g. Buenos Aires, Argentina"
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-faint)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-[11px] font-mono text-[var(--ink-secondary)]">Author Bio / Dossier</label>
                    <textarea
                      value={mockAuthorBio}
                      onChange={(e) => setMockAuthorBio(e.target.value)}
                      placeholder="Author biographical monograph or literary credentials..."
                      rows={2}
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-faint)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors resize-none leading-relaxed"
                    />
                  </div>
                </div>

                {/* Mock Author Dossier Preview Card */}
                {(mockAuthorName || mockAuthorHandle) && (
                  <div className="p-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center gap-3.5 shadow-2xs">
                    <img
                      src={mockAuthorAvatar || PRESET_MOCK_AVATARS[0].url}
                      alt={mockAuthorName}
                      className="h-10 w-10 rounded-full object-cover border border-[var(--border-strong)]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                          {mockAuthorName || 'Unnamed Author'}
                        </p>
                        <CheckCircle2 className="h-3 w-3 text-[var(--ink-primary)]" />
                      </div>
                      <p className="text-[10px] font-mono text-[var(--ink-muted)] truncate">
                        @{mockAuthorHandle || 'handle'} {mockAuthorLocation ? `• ${mockAuthorLocation}` : ''}
                      </p>
                      {mockAuthorBio && (
                        <p className="text-[11px] text-[var(--ink-secondary)] line-clamp-1 italic mt-0.5">
                          "{mockAuthorBio}"
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Existing User Selector */}
            {postWorkAuthorMode === 'existing' && (
              <div className="space-y-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 sm:p-5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)] font-semibold">
                    Existing User Assignment
                  </span>
                  <Badge variant="outline" size="sm">Type Name or Pick from List</Badge>
                </div>

                {/* Option to type existing name directly */}
                <div className="space-y-1">
                  <label className="text-[11px] font-mono text-[var(--ink-secondary)]">
                    Existing User / Author Name *
                  </label>
                  <input
                    type="text"
                    value={postWorkExistingName}
                    onChange={(e) => {
                      const val = e.target.value
                      setPostWorkExistingName(val)
                      // Try auto-matching from selectableIdentities
                      const matched = selectableIdentities.find(
                        (i) => i.displayName.toLowerCase() === val.trim().toLowerCase()
                      )
                      if (matched) {
                        setPostWorkExistingUserId(matched.clerkId || matched.id)
                        setPostWorkExistingProfileId(matched.profileId || '')
                        setPostWorkExistingHandle(matched.username)
                      }
                    }}
                    placeholder="Type an existing user or author name (e.g. Elena Rostova)..."
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-faint)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                  />
                  <p className="text-[10px] font-mono text-[var(--ink-faint)]">
                    You can type the exact name of an existing user or select them from the registry below.
                  </p>
                </div>

                {/* Search filter for registry */}
                <div className="space-y-1.5 pt-1">
                  <label className="text-[11px] font-mono text-[var(--ink-secondary)]">
                    Search Registered Users & Platform Authors
                  </label>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--ink-muted)]" />
                    <input
                      type="text"
                      value={postWorkUserSearch}
                      onChange={(e) => setPostWorkUserSearch(e.target.value)}
                      placeholder="Search by name, handle, or email..."
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-9 pr-3 py-2 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-faint)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                    />
                  </div>
                </div>

                {/* Scrollable list */}
                <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1 border border-[var(--border-subtle)] rounded-lg p-1.5 bg-[var(--bg-canvas)]">
                  {selectableIdentities
                    .filter((u) => {
                      const q = postWorkUserSearch.toLowerCase().trim()
                      return (
                        !q ||
                        u.displayName.toLowerCase().includes(q) ||
                        u.username.toLowerCase().includes(q) ||
                        (u.bio && u.bio.toLowerCase().includes(q))
                      )
                    })
                    .map((u) => {
                      const isSelected =
                        (postWorkExistingUserId && (postWorkExistingUserId === u.clerkId || postWorkExistingUserId === u.id)) ||
                        (postWorkExistingName.trim().toLowerCase() === u.displayName.toLowerCase())

                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            setPostWorkExistingUserId(u.clerkId || u.id)
                            setPostWorkExistingProfileId(u.profileId || '')
                            setPostWorkExistingName(u.displayName)
                            setPostWorkExistingHandle(u.username)
                          }}
                          className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-left transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-[var(--bg-subtle)] border border-[var(--border-strong)] shadow-xs'
                              : 'hover:bg-[var(--bg-subtle)]/50 border border-transparent'
                          }`}
                        >
                          {u.avatarUrl ? (
                            <img src={u.avatarUrl} alt="" className="h-7 w-7 rounded-full object-cover shrink-0 border border-[var(--border-subtle)]" />
                          ) : (
                            <UnisexAvatar name={u.displayName} size="sm" />
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="text-xs font-semibold text-[var(--ink-primary)] truncate">{u.displayName}</p>
                              <Badge variant={u.source === 'registered' ? 'default' : 'outline'} size="sm">
                                {u.source === 'registered' ? 'Registered' : 'Author'}
                              </Badge>
                            </div>
                            <p className="text-[10px] font-mono text-[var(--ink-muted)] truncate">
                              @{u.username} • {u.manuscriptCount} works
                            </p>
                          </div>
                          {isSelected && (
                            <Check className="h-4 w-4 text-[var(--ink-primary)] shrink-0" />
                          )}
                        </button>
                      )
                    })}
                </div>

                {/* Selected Identity Confirmation Pill */}
                {postWorkExistingName && (
                  <div className="p-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-[var(--ink-primary)]" />
                      <span className="font-mono text-[11px] text-[var(--ink-primary)] font-semibold">
                        Assigned Author: <span className="underline">{postWorkExistingName}</span> {postWorkExistingHandle ? `(@${postWorkExistingHandle})` : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPostWorkExistingName('')
                        setPostWorkExistingHandle('')
                        setPostWorkExistingUserId('')
                        setPostWorkExistingProfileId('')
                      }}
                      className="text-[10px] font-mono text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Divider */}
            <div className="border-t border-[var(--border-subtle)]" />

            {/* Manuscript Metadata Details */}
            <div className="space-y-3.5">
              <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)] font-semibold">
                Manuscript Metadata
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-[11px] font-mono text-[var(--ink-secondary)]">Work Title *</label>
                  <input
                    type="text"
                    value={postWorkTitle}
                    onChange={(e) => setPostWorkTitle(e.target.value)}
                    placeholder="e.g. The Cartographer's Silence"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-faint)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-[11px] font-mono text-[var(--ink-secondary)]">Subtitle / Tagline</label>
                  <input
                    type="text"
                    value={postWorkSubtitle}
                    onChange={(e) => setPostWorkSubtitle(e.target.value)}
                    placeholder="e.g. A serialized monograph on cartographic espionage"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-faint)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-[11px] font-mono text-[var(--ink-secondary)]">Cover Image Presets or Custom URL</label>
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    {PRESET_WORK_COVERS.map((preset, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setPostWorkCover(preset.url)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-mono transition-all cursor-pointer ${
                          postWorkCover === preset.url
                            ? 'border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--accent-contrast)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        <img src={preset.url} alt="" className="h-4 w-4 rounded object-cover" />
                        <span>{preset.label}</span>
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={postWorkCover}
                    onChange={(e) => setPostWorkCover(e.target.value)}
                    placeholder="https://images.unsplash.com/..."
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-faint)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-mono text-[var(--ink-secondary)]">Category *</label>
                  <select
                    value={postWorkCategory}
                    onChange={(e) => {
                      const val = e.target.value
                      setPostWorkCategory(val)
                      if (val.toLowerCase().includes('religion')) {
                        setPostWorkGenre('Faith & Spirituality')
                      }
                    }}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors cursor-pointer"
                  >
                    {categories.map((c) => (
                      <option key={c.slug} value={c.name}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-mono text-[var(--ink-secondary)]">Genre *</label>
                  <select
                    value={postWorkGenre}
                    onChange={(e) => {
                      const val = e.target.value
                      setPostWorkGenre(val)
                      if (val.toLowerCase().includes('faith')) {
                        setPostWorkCategory('Religion & Spirituality')
                      }
                    }}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors cursor-pointer"
                  >
                    {genres.map((g) => (
                      <option key={g.slug} value={g.name}>{g.name}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-mono text-[var(--ink-secondary)]">Status</label>
                  <select
                    value={postWorkStatus}
                    onChange={(e) => setPostWorkStatus(e.target.value as 'Ongoing' | 'Completed')}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors cursor-pointer"
                  >
                    <option value="Ongoing">Ongoing</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-mono text-[var(--ink-secondary)]">Visibility</label>
                  <select
                    value={postWorkVisibility}
                    onChange={(e) => setPostWorkVisibility(e.target.value as 'Public' | 'Unlisted')}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors cursor-pointer"
                  >
                    <option value="Public">Public (Cataloged)</option>
                    <option value="Unlisted">Unlisted (Private Direct URL)</option>
                  </select>
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-[11px] font-mono text-[var(--ink-secondary)]">Tags (optional, comma-separated)</label>
                  <input
                    type="text"
                    value={postWorkTags}
                    onChange={(e) => setPostWorkTags(e.target.value)}
                    placeholder="e.g. Isolation, Memory, Urban, Slow‑Burn, Dark"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-faint)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-mono text-[var(--ink-secondary)]">Synopsis *</label>
                <textarea
                  value={postWorkSynopsis}
                  onChange={(e) => setPostWorkSynopsis(e.target.value)}
                  placeholder="A compelling editorial synopsis of the literary work..."
                  rows={3}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-faint)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors resize-none leading-relaxed"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-mono text-[var(--ink-secondary)]">Extended Monograph Description</label>
                <textarea
                  value={postWorkFullDesc}
                  onChange={(e) => setPostWorkFullDesc(e.target.value)}
                  placeholder="Extended critical notes or full description (optional)..."
                  rows={2}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-faint)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors resize-none leading-relaxed"
                />
              </div>
            </div>

            {/* Divider */}
            <div className="border-t border-[var(--border-subtle)]" />

            {/* Initial Chapter */}
            <div className="space-y-3.5">
              <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)] font-semibold">
                Initial Installment / Chapter
              </span>
              <div className="space-y-1">
                <label className="text-[11px] font-mono text-[var(--ink-secondary)]">Chapter Title *</label>
                <input
                  type="text"
                  value={postWorkChapterTitle}
                  onChange={(e) => setPostWorkChapterTitle(e.target.value)}
                  placeholder="e.g. Chapter One: The Crossing"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-faint)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-mono text-[var(--ink-secondary)]">Chapter Content *</label>
                <textarea
                  value={postWorkChapterContent}
                  onChange={(e) => setPostWorkChapterContent(e.target.value)}
                  placeholder="Draft or paste the complete chapter text here..."
                  rows={7}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--ink-primary)] placeholder-[var(--ink-faint)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors resize-y leading-relaxed"
                />
                {postWorkChapterContent.trim() && (
                  <p className="text-[10px] font-mono text-[var(--ink-faint)] text-right">
                    {postWorkChapterContent.trim().split(/\s+/).filter(Boolean).length} words •{' '}
                    {Math.max(1, Math.ceil(postWorkChapterContent.trim().split(/\s+/).filter(Boolean).length / 220))} min read
                  </p>
                )}
              </div>
            </div>

            {/* Error Banner */}
            {postWorkError && (
              <div className="p-3.5 rounded-lg bg-[var(--bg-subtle)] border border-rose-300 dark:border-rose-900 text-xs font-mono text-rose-600 dark:text-rose-400 flex items-center gap-2.5">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{postWorkError}</span>
              </div>
            )}

            {/* Action Bar */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--border-subtle)]">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => { setShowPostWorkModal(false); resetPostWorkForm() }}
                disabled={isPostingWork}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                isLoading={isPostingWork}
                leftIcon={<Plus className="h-3.5 w-3.5" />}
                onClick={handlePostWork}
              >
                Publish Manuscript
              </Button>
            </div>

          </div>
        </div>
      )}

      {/* POST PART / CHAPTER MODAL */}
      {showPostChapterModal && targetWorkForChapter && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 sm:p-8 shadow-2xl space-y-6">

            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
              <div className="flex items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--ink-primary)] border border-[var(--border-strong)]">
                  <FileText className="h-5 w-5 stroke-[1.75]" />
                </div>
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <h3 className="font-serif text-xl font-bold text-[var(--ink-primary)]">
                      Publish Story Part
                    </h3>
                    <Badge variant="default" size="sm">Part {postChapterNumber}</Badge>
                  </div>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Adding a serialized chapter to <span className="font-medium text-[var(--ink-primary)]">"{targetWorkForChapter.title}"</span> by {targetWorkForChapter.authorName}.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => { setShowPostChapterModal(false); resetPostChapterForm() }}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Work Target Selector (Allows switching target manuscript if needed) */}
            <div className="p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] space-y-2">
              <label className="block text-[11px] font-mono text-[var(--ink-muted)] uppercase tracking-wider">
                Target Manuscript
              </label>
              <select
                value={targetWorkForChapter.id}
                onChange={(e) => {
                  const selectedId = e.target.value
                  // Find in unifiedUsers
                  for (const u of unifiedUsers) {
                    const found = u.works.find(w => w.id === selectedId)
                    if (found) {
                      openPostChapterModal(found, u.displayName)
                      return
                    }
                  }
                  // Find in allWorks
                  const fallback = allWorks.find(w => w.id === selectedId)
                  if (fallback) {
                    openPostChapterModal({
                      id: fallback.id,
                      title: fallback.title,
                      chapterCount: fallback.chaptersCount || fallback.chapters.length,
                      categoryName: fallback.category,
                    }, fallback.author.name)
                  }
                }}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-mono text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
              >
                {/* List all available works */}
                {unifiedUsers.flatMap(u => u.works.map(w => (
                  <option key={w.id} value={w.id}>
                    {w.title} (by {u.displayName} • {w.chapterCount} existing parts)
                  </option>
                )))}
                {allWorks.filter(aw => !unifiedUsers.some(u => u.works.some(uw => uw.id === aw.id))).map(w => (
                  <option key={w.id} value={w.id}>
                    {w.title} (by {w.author.name} • {w.chaptersCount} existing parts)
                  </option>
                ))}
              </select>
            </div>

            {/* Part Metadata Grid */}
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="space-y-1 sm:col-span-1">
                  <label className="block text-[11px] font-mono text-[var(--ink-muted)]">
                    Target Act
                  </label>
                  <select
                    value={postChapterActNumber}
                    onChange={(e) => setPostChapterActNumber(parseInt(e.target.value) || 1)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                  >
                    <option value={1}>Act I</option>
                    <option value={2}>Act II</option>
                    <option value={3}>Act III</option>
                    <option value={4}>Act IV</option>
                    <option value={5}>Act V</option>
                  </select>
                </div>

                <div className="space-y-1 sm:col-span-1">
                  <label className="block text-[11px] font-mono text-[var(--ink-muted)]">
                    Chapter / Part #
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={postChapterNumber}
                    onChange={(e) => setPostChapterNumber(parseInt(e.target.value) || 1)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                  />
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <label className="block text-[11px] font-mono text-[var(--ink-muted)]">
                    Chapter Title <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={postChapterTitle}
                    onChange={(e) => setPostChapterTitle(e.target.value)}
                    placeholder={`e.g. Part ${postChapterNumber}: The Crossing`}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--ink-primary)] placeholder-[var(--ink-faint)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-mono text-[var(--ink-muted)]">
                    Part Subtitle / Header (Optional)
                  </label>
                  <input
                    type="text"
                    value={postChapterSubtitle}
                    onChange={(e) => setPostChapterSubtitle(e.target.value)}
                    placeholder="e.g. A transmission from the perimeter"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--ink-primary)] placeholder-[var(--ink-faint)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-mono text-[var(--ink-muted)]">
                    Mood / Arc Tag
                  </label>
                  <input
                    type="text"
                    value={postChapterMoodTag}
                    onChange={(e) => setPostChapterMoodTag(e.target.value)}
                    placeholder="e.g. Climax, Revelation, Nocturne"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--ink-primary)] placeholder-[var(--ink-faint)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                  />
                </div>
              </div>

              {/* Part Specific Category, Genre & Publishing Status */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-mono text-[var(--ink-muted)]">
                    Part Category
                  </label>
                  <select
                    value={postChapterCategory}
                    onChange={(e) => setPostChapterCategory(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                  >
                    {categories.map((c) => (
                      <option key={c.slug} value={c.name}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-mono text-[var(--ink-muted)]">
                    Part Genre
                  </label>
                  <select
                    value={postChapterGenre}
                    onChange={(e) => setPostChapterGenre(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                  >
                    {genres.map((g) => (
                      <option key={g.slug} value={g.name}>{g.name}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-mono text-[var(--ink-muted)]">
                    Status
                  </label>
                  <select
                    value={postChapterStatus}
                    onChange={(e) => setPostChapterStatus(e.target.value as any)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
                  >
                    <option value="published">Published (Instant Live)</option>
                    <option value="draft">Draft (Private)</option>
                  </select>
                </div>
              </div>

              {/* Part Manuscript Text */}
              <div className="space-y-1 pt-1">
                <div className="flex items-center justify-between">
                  <label className="block text-[11px] font-mono text-[var(--ink-muted)]">
                    Part Content / Manuscript Text <span className="text-rose-500">*</span>
                  </label>
                  {postChapterContent.trim() && (
                    <span className="text-[10px] font-mono text-[var(--ink-faint)]">
                      {postChapterContent.trim().split(/\s+/).filter(Boolean).length} words •{' '}
                      {Math.max(1, Math.ceil(postChapterContent.trim().split(/\s+/).filter(Boolean).length / 220))} min read
                    </span>
                  )}
                </div>
                <textarea
                  value={postChapterContent}
                  onChange={(e) => setPostChapterContent(e.target.value)}
                  placeholder="Draft or paste the full manuscript content for this part..."
                  rows={8}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--ink-primary)] placeholder-[var(--ink-faint)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors resize-y leading-relaxed"
                />
              </div>
            </div>

            {/* Error Banner */}
            {postChapterError && (
              <div className="p-3.5 rounded-lg bg-[var(--bg-subtle)] border border-rose-300 dark:border-rose-900 text-xs font-mono text-rose-600 dark:text-rose-400 flex items-center gap-2.5">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{postChapterError}</span>
              </div>
            )}

            {/* Action Bar */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--border-subtle)]">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => { setShowPostChapterModal(false); resetPostChapterForm() }}
                disabled={isPostingChapter}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                isLoading={isPostingChapter}
                leftIcon={<Plus className="h-3.5 w-3.5" />}
                onClick={handlePostChapter}
              >
                Publish Part {postChapterNumber}
              </Button>
            </div>

          </div>
        </div>
      )}

      {/* CHANGE STORY COVER MODAL */}
      {coverTargetWork && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 sm:p-7 shadow-2xl space-y-5">

            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--ink-primary)] border border-[var(--border-strong)]">
                  <Camera className="h-5 w-5 stroke-[1.75]" />
                </div>
                <div>
                  <h3 className="font-serif text-lg font-bold text-[var(--ink-primary)]">
                    Change Story Cover
                  </h3>
                  <p className="text-xs text-[var(--ink-muted)] line-clamp-1">
                    "{coverTargetWork.title}" by {coverTargetWork.author.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCoverTargetWork(null)}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="space-y-4">
              {/* Preview */}
              <div className="flex gap-4 items-center p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
                <div className="relative h-28 w-20 shrink-0 rounded-lg overflow-hidden border border-[var(--border-strong)] bg-[var(--bg-canvas)] shadow-xs">
                  {newCoverUrl.trim() ? (
                    <img
                      src={newCoverUrl.trim()}
                      alt="Cover Preview"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="h-full w-full flex items-center justify-center text-[var(--ink-muted)]">
                      <BookOpen className="h-6 w-6" />
                    </div>
                  )}
                </div>
                <div className="space-y-1">
                  <span className="text-[11px] font-mono font-medium text-[var(--ink-muted)] uppercase tracking-wider">
                    Live Preview
                  </span>
                  <div className="font-serif text-sm font-bold text-[var(--ink-primary)] line-clamp-1">
                    {coverTargetWork.title}
                  </div>
                  <div className="text-xs text-[var(--ink-muted)]">
                    Recommended ratio: 2:3 portrait (600×900 px)
                  </div>
                </div>
              </div>

              {/* Cloudinary Upload */}
              <CloudinaryImageUpload
                label="Upload New Book Cover (Cloudinary CDN)"
                currentImageUrl={newCoverUrl}
                onImageUploaded={(url) => setNewCoverUrl(url)}
                onImageRemoved={() => setNewCoverUrl('')}
                onUploading={setIsCoverUploading}
                folder="covers"
                recommendedDimensions="512 × 763 px"
                aspectRatioHint="Portrait"
                maxSizeMb={10}
              />

              {/* Direct URL input */}
              <div className="space-y-1.5">
                <label className="block text-xs font-mono font-medium text-[var(--ink-secondary)]">
                  Or Paste External Image URL
                </label>
                <input
                  type="text"
                  value={newCoverUrl}
                  onChange={(e) => setNewCoverUrl(e.target.value)}
                  placeholder="https://images.unsplash.com/..."
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)]"
                />
              </div>

              {/* Quick Presets */}
              <div className="space-y-1.5">
                <span className="block text-[11px] font-mono text-[var(--ink-muted)]">Quick Presets:</span>
                <div className="flex flex-wrap gap-2">
                  {PRESET_WORK_COVERS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setNewCoverUrl(preset.url)}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--ink-primary)] text-[11px] font-mono text-[var(--ink-secondary)] cursor-pointer"
                    >
                      <img src={preset.url} alt="" className="h-3.5 w-3.5 rounded-full object-cover" />
                      <span>{preset.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--border-subtle)]">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCoverTargetWork(null)}
                disabled={isSavingCover}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                isLoading={isSavingCover || isCoverUploading}
                leftIcon={<Check className="h-3.5 w-3.5" />}
                onClick={handleSaveCover}
                disabled={!newCoverUrl.trim() || isCoverUploading}
              >
                Save Cover Image
              </Button>
            </div>

          </div>
        </div>
      )}

      {/* REASSIGN WORK OWNERSHIP MODAL */}
      {reassignTargetWork && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-2xl max-h-[92vh] overflow-hidden flex flex-col rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl">

            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 p-5 pb-4 border-b border-[var(--border-subtle)] shrink-0">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/30">
                  <UserCheck className="h-5 w-5 stroke-[1.75]" />
                </div>
                <div>
                  <h3 className="font-serif text-lg font-bold text-[var(--ink-primary)]">
                    Reassign Manuscript Ownership
                  </h3>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Transfer manuscript, all acts, chapters, and reader metrics to a new author profile.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReassignTargetWork(null)}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div className="p-5 space-y-5 overflow-y-auto max-h-[calc(92vh-140px)]">

              {/* Manuscript Summary Banner */}
              <div className="flex items-center gap-3.5 p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
                <div className="relative h-14 w-10 shrink-0 rounded overflow-hidden border border-[var(--border-strong)] bg-[var(--bg-canvas)]">
                  {reassignTargetWork.cover ? (
                    <img src={reassignTargetWork.cover} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="h-full w-full flex items-center justify-center text-[var(--ink-muted)]">
                      <BookOpen className="h-4 w-4" />
                    </div>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-serif text-sm font-bold text-[var(--ink-primary)] truncate">
                      {reassignTargetWork.title}
                    </span>
                    <Badge variant="outline" size="sm" className="font-mono text-[9px] uppercase">
                      {reassignTargetWork.status}
                    </Badge>
                  </div>
                  <div className="text-[11px] font-mono text-[var(--ink-muted)] truncate">
                    ID: {reassignTargetWork.id.slice(0, 18)}... • Slug: /{reassignTargetWork.slug || 'slug'}
                  </div>
                </div>
              </div>

              {/* Ownership Transfer Flow Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center relative">
                {/* Left Card: Current Owner */}
                <div className="p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] space-y-2">
                  <span className="text-[10px] font-mono font-medium text-[var(--ink-muted)] uppercase tracking-wider block">
                    Current Author (Releasing)
                  </span>
                  <div className="flex items-center gap-2.5">
                    <UnisexAvatar
                      avatarUrl={reassignTargetWork.author.avatar || undefined}
                      name={reassignTargetWork.author.name}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                        {reassignTargetWork.author.name}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--ink-muted)] truncate">
                        @{reassignTargetWork.author.handle}
                      </div>
                    </div>
                    {reassignTargetWork.author.isMock ? (
                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-500 border border-amber-500/30 shrink-0">
                        Mock
                      </span>
                    ) : (
                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/30 shrink-0">
                        Real
                      </span>
                    )}
                  </div>
                </div>

                {/* Right Card: Target Selected Author */}
                <div className={`p-3.5 rounded-xl border transition-colors space-y-2 ${
                  selectedAuthorProfileId
                    ? 'border-purple-500/40 bg-purple-500/5'
                    : 'border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
                }`}>
                  <span className="text-[10px] font-mono font-medium text-purple-400 uppercase tracking-wider block">
                    New Author (Recipient)
                  </span>
                  {selectedTargetAuthor ? (
                    <div className="flex items-center gap-2.5">
                      <UnisexAvatar
                        avatarUrl={selectedTargetAuthor.avatarUrl || undefined}
                        name={selectedTargetAuthor.displayName}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                          {selectedTargetAuthor.displayName}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--ink-muted)] truncate">
                          @{selectedTargetAuthor.username}
                        </div>
                      </div>
                      {selectedTargetAuthor.isMock ? (
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-500 border border-amber-500/30 shrink-0">
                          Mock
                        </span>
                      ) : (
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/30 shrink-0">
                          Real
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="text-xs text-[var(--ink-muted)] italic py-1">
                      Choose an author from the list below...
                    </div>
                  )}
                </div>
              </div>

              {/* Author Search & Filter Controls */}
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-mono font-medium text-[var(--ink-secondary)]">
                    Select Target Author
                  </label>
                  {/* Filter Pills */}
                  <div className="flex items-center gap-1">
                    {(['all', 'real', 'mock'] as const).map((filter) => (
                      <button
                        key={filter}
                        type="button"
                        onClick={() => setReassignAuthorFilter(filter)}
                        className={`px-2 py-0.5 text-[10px] font-mono rounded cursor-pointer transition-colors ${
                          reassignAuthorFilter === filter
                            ? 'bg-purple-500/20 text-purple-400 border border-purple-500/40 font-semibold'
                            : 'bg-[var(--bg-canvas)] text-[var(--ink-muted)] border border-[var(--border-subtle)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {filter === 'all' ? 'All' : filter === 'real' ? 'Real Users' : 'Mock Personas'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--ink-muted)]" />
                  <input
                    type="text"
                    value={reassignAuthorSearch}
                    onChange={(e) => setReassignAuthorSearch(e.target.value)}
                    placeholder="Search by author display name or @username..."
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-8 pr-3 py-1.5 text-xs text-[var(--ink-primary)] focus:outline-none focus:border-purple-500"
                  />
                </div>

                {/* Author Selection List */}
                <div className="max-h-56 overflow-y-auto rounded-lg border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                  {candidateAuthors.length === 0 ? (
                    <div className="p-4 text-center text-xs text-[var(--ink-muted)]">
                      No authors found matching your criteria.
                    </div>
                  ) : (
                    candidateAuthors.map((author) => {
                      const isCurrentOwner =
                        author.profileId === reassignTargetWork.author.id ||
                        author.username.toLowerCase() === reassignTargetWork.author.handle.toLowerCase()
                      const isSelected = selectedAuthorProfileId === author.profileId

                      return (
                        <div
                          key={author.profileId || author.username}
                          onClick={() => {
                            if (!isCurrentOwner) {
                              setSelectedAuthorProfileId(author.profileId)
                              setReassignWorkError(null)
                            }
                          }}
                          className={`flex items-center justify-between p-2.5 transition-colors ${
                            isCurrentOwner
                              ? 'opacity-40 cursor-not-allowed bg-[var(--bg-subtle)]'
                              : isSelected
                              ? 'bg-purple-500/10 border-l-2 border-l-purple-500 cursor-pointer'
                              : 'hover:bg-[var(--bg-subtle)] cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <UnisexAvatar
                              avatarUrl={author.avatarUrl || undefined}
                              name={author.displayName}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-medium text-[var(--ink-primary)] truncate">
                                  {author.displayName}
                                </span>
                                {author.isMock ? (
                                  <span className="text-[8px] font-mono px-1 py-0.2 rounded bg-amber-500/10 text-amber-500 border border-amber-500/30">
                                    Mock
                                  </span>
                                ) : (
                                  <span className="text-[8px] font-mono px-1 py-0.2 rounded bg-blue-500/10 text-blue-400 border border-blue-500/30">
                                    Real
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] font-mono text-[var(--ink-muted)] truncate">
                                @{author.username} • {author.works?.length || 0} stories
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {isCurrentOwner ? (
                              <span className="text-[9px] font-mono text-[var(--ink-muted)] px-1.5 py-0.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                                Current Owner
                              </span>
                            ) : (
                              <div className={`h-4 w-4 rounded-full border flex items-center justify-center transition-colors ${
                                isSelected
                                  ? 'border-purple-500 bg-purple-500 text-white'
                                  : 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
                              }`}>
                                {isSelected && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </div>

              {/* Informational Invariant Notice */}
              <div className="p-3 rounded-lg border border-purple-500/20 bg-purple-500/5 flex items-start gap-2.5 text-xs text-[var(--ink-muted)]">
                <ShieldCheck className="h-4 w-4 text-purple-400 shrink-0 mt-0.5" />
                <span>
                  <strong>Atomic Hierarchy Transfer:</strong> Updating manuscript ownership automatically transfers all Acts, Chapters, paragraphs, and discovery metrics. HatchPen also clears any preexisting reading bookmarks for the recipient on this story.
                </span>
              </div>

              {/* Error Alert */}
              {reassignWorkError && (
                <div className="p-3 rounded-lg border border-red-500/30 bg-red-500/10 text-xs text-red-400 flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{reassignWorkError}</span>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-end gap-3 p-4 border-t border-[var(--border-subtle)] shrink-0 bg-[var(--bg-canvas)]">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setReassignTargetWork(null)}
                disabled={isReassigningWork}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                isLoading={isReassigningWork}
                leftIcon={<Check className="h-3.5 w-3.5" />}
                onClick={handleConfirmReassignment}
                disabled={!selectedAuthorProfileId || selectedAuthorProfileId === reassignTargetWork.author.id}
                className="bg-purple-600 hover:bg-purple-700 text-white border-none"
              >
                Transfer Manuscript
              </Button>
            </div>

          </div>
        </div>
      )}

      {/* HEARTS BREAKDOWN MODAL */}
      {selectedWorkForHearts && (
        <HeartsBreakdownModal
          isOpen={Boolean(selectedWorkForHearts)}
          onClose={() => setSelectedWorkForHearts(null)}
          work={selectedWorkForHearts}
          adminToken={adminToken}
          allowAdminAdjust={true}
          onHeartsUpdated={(newTotal) => {
            if (adminToken) {
              fetchDashboard(adminToken, true)
            }
            reloadWorksFromDb()
            showToast(`Story hearts updated to ${newTotal.toLocaleString()}!`)
          }}
        />
      )}

      {/* SAVES ADJUSTMENT MODAL */}
      {selectedWorkForSaves && (
        <SavesAdjustmentModal
          isOpen={Boolean(selectedWorkForSaves)}
          onClose={() => setSelectedWorkForSaves(null)}
          work={selectedWorkForSaves}
          adminToken={adminToken}
          onSavesUpdated={(newTotal) => {
            if (adminToken) {
              fetchDashboard(adminToken, true)
              fetchWorks(adminToken, worksPage)
            }
            reloadWorksFromDb()
            showToast(`Story library saves updated to ${newTotal.toLocaleString()}!`)
          }}
        />
      )}

      {/* IMPRESSIONS ADJUSTMENT MODAL */}
      {selectedWorkForImpressions && (
        <ImpressionsAdjustmentModal
          isOpen={Boolean(selectedWorkForImpressions)}
          onClose={() => setSelectedWorkForImpressions(null)}
          work={selectedWorkForImpressions}
          adminToken={adminToken}
          onImpressionsUpdated={(newTotal) => {
            setAdminWorks((prev) =>
              prev.map((row) =>
                row.id === selectedWorkForImpressions.id
                  ? { ...row, impressionCount: newTotal }
                  : row
              )
            )
            if (adminToken) {
              fetchDashboard(adminToken, true)
              fetchWorks(adminToken, worksPage)
            }
            reloadWorksFromDb()
            showToast(`Story impressions updated to ${newTotal.toLocaleString()}!`)
          }}
        />
      )}

      {/* FULL WORK DETAILS INSPECTOR MODAL */}
      <AdminWorkDetailsModal
        isOpen={Boolean(selectedWorkForDetails)}
        onClose={() => setSelectedWorkForDetails(null)}
        workId={selectedWorkForDetails?.id || null}
        adminToken={adminToken}
        initialSummary={selectedWorkForDetails}
        onOpenImpressionsAdjust={(details) => {
          setSelectedWorkForImpressions({
            id: details.id,
            title: details.title,
            cover: details.cover,
            author: {
              name: details.author.name,
              handle: details.author.handle,
            },
            impressionCount: details.metrics.impressionCount,
            viewCount: details.metrics.viewCount,
          })
        }}
      />

      {/* EMAIL SENDING FORMATS & DELIVERABILITY GUIDE MODAL */}
      <Modal
        isOpen={showFormatsModal}
        onClose={() => setShowFormatsModal(false)}
        size="lg"
        title="Email Sending Formats & Link Guide"
        description="Supported formatting syntaxes for plain-text email composer and deliverability rules."
      >
        <div className="space-y-5 text-xs text-[var(--ink-primary)]">
          {/* Format 1: Sleek Black Button */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-neutral-900 dark:bg-white" />
                <h4 className="font-semibold text-sm">1. Sleek Black Action Button</h4>
              </div>
              <button
                type="button"
                onClick={() => handleCopySnippet('[button: Pick up where you left off](https://hatchpen.com/works/pleasure-after-dark)', 'btn')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] font-mono text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
              >
                {copiedSnippet === 'btn' ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-500" />
                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Copy Syntax</span>
                  </>
                )}
              </button>
            </div>

            <p className="text-[var(--ink-muted)] text-[11px] leading-relaxed">
              Use this when you want a high-converting call to action button. Renders as a solid rounded black button with white typography.
            </p>

            <div className="rounded-lg bg-[var(--bg-surface)] p-3 border border-[var(--border-subtle)] font-mono text-[11px] text-amber-600 dark:text-amber-400 select-all">
              [button: Button Text](https://link-url)
            </div>

            {/* Visual preview */}
            <div className="pt-1 flex items-center gap-3">
              <span className="text-[10px] font-mono text-[var(--ink-muted)]">Live Email Appearance:</span>
              <span className="inline-block bg-[#111111] text-white text-xs font-semibold px-4 py-2 rounded-lg shadow-xs">
                Pick up where you left off &rarr;
              </span>
            </div>
          </div>

          {/* Format 2: Simple Clean Link */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-blue-500" />
                <h4 className="font-semibold text-sm">2. Simple Clean Link (Natural Text)</h4>
              </div>
              <button
                type="button"
                onClick={() => handleCopySnippet('[Continue reading Pleasure After Dark](https://hatchpen.com/works/pleasure-after-dark)', 'link')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] font-mono text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
              >
                {copiedSnippet === 'link' ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-500" />
                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Copy Syntax</span>
                  </>
                )}
              </button>
            </div>

            <p className="text-[var(--ink-muted)] text-[11px] leading-relaxed">
              Recommended for personal 1-on-1 emails. Flows seamlessly inside normal prose without feeling like a marketing advertisement.
            </p>

            <div className="rounded-lg bg-[var(--bg-surface)] p-3 border border-[var(--border-subtle)] font-mono text-[11px] text-blue-600 dark:text-blue-400 select-all">
              [Link Text](https://link-url)
            </div>

            {/* Visual preview */}
            <div className="pt-1 flex items-center gap-3">
              <span className="text-[10px] font-mono text-[var(--ink-muted)]">Live Email Appearance:</span>
              <span className="text-xs text-blue-600 dark:text-blue-400 font-medium underline">
                Continue reading Pleasure After Dark
              </span>
            </div>
          </div>

          {/* Format 3: Auto-Detected Raw URL */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 space-y-2">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <h4 className="font-semibold text-sm">3. Direct Raw URL (Auto-Clickable)</h4>
            </div>
            <p className="text-[var(--ink-muted)] text-[11px]">
              Just paste any URL starting with <code className="font-mono text-emerald-600">https://</code> directly in your message body. It will automatically convert to a safe clickable link for the reader.
            </p>
          </div>

          {/* Deliverability Tips */}
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-2 text-[11px]">
            <div className="flex items-center gap-2 font-semibold text-amber-700 dark:text-amber-400">
              <Sparkles className="h-4 w-4" />
              <span>Primary (Main) Inbox Invariants</span>
            </div>
            <ul className="space-y-1 list-disc list-inside text-[var(--ink-muted)]">
              <li><strong>Select "✉️ Personal 1-on-1 Letter" mode</strong> to bypass Gmail's Promotions tab.</li>
              <li><strong>DMARC &amp; SPF are verified</strong> on <code className="font-mono text-[10px]">hatchpen.com</code> to protect against spam filters.</li>
              <li>Use friendly, natural sentences (avoid all-caps words like FREE, WINNER, or multiple exclamation marks).</li>
            </ul>
          </div>
        </div>
      </Modal>

    </div>
  )
}
