import { createFileRoute, Link } from '@tanstack/react-router'
import { useApp } from '../context/AppContext'
import {
  ArrowLeft,
  Users,
  Eye,
  Bookmark,
  TrendingUp,
  BarChart2,
  Calendar,
  Clock,
  Heart,
} from 'lucide-react'
import { ProtectedRoute } from '../components/ProtectedRoute'
import { generateMeta } from '../lib/seo'
import { formatViewCount, formatHeartCount } from '../lib/utils'
import { getWriterWorkDetailsServerFn } from '../server/writer'
import { getPublicWorkServerFn } from '../server/works'
import { getWorkSlug } from '../data/mockData'

export const Route = createFileRoute('/write/analytics/$workId')({
  loader: async ({ params }) => {
    try {
      const dbWork = await getWriterWorkDetailsServerFn({ data: { workId: params.workId } })
      if (dbWork) return { work: dbWork }
    } catch (e) {
      console.warn('[Route /write/analytics] Loader DB lookup error:', e)
    }

    try {
      const publicDbWork = await getPublicWorkServerFn({ data: params.workId })
      if (publicDbWork) return { work: publicDbWork }
    } catch (e) {}

    return { work: null }
  },
  head: () =>
    generateMeta({
      title: 'Manuscript Analytics',
      noindex: true,
    }),
  component: () => (
    <ProtectedRoute
      title="Writer Folio Analytics"
      description="Sign in to view reader retention curves, chapter completion rates, and demographic engagement metrics."
      featureBadge="Writer Analytics"
    >
      <WorkAnalyticsPage />
    </ProtectedRoute>
  ),
})

function WorkAnalyticsPage() {
  const { workId } = Route.useParams()
  const loaderData = Route.useLoaderData()
  const { getWorkById } = useApp()

  const work = loaderData?.work || getWorkById(workId)

  if (!work) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center space-y-4">
        <h2 className="text-lg font-serif font-bold text-[var(--ink-primary)]">
          Manuscript Not Found
        </h2>
        <p className="text-xs text-[var(--ink-muted)] max-w-sm">
          The requested manuscript could not be found or is still synchronizing.
        </p>
        <Link
          to="/write"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-black hover:bg-stone-800 text-white dark:bg-white dark:text-black text-xs font-semibold no-underline cursor-pointer"
        >
          Return to Studio
        </Link>
      </div>
    )
  }

  // Chapter drop-off / completion statistics
  const chapterPerformance = [
    { number: 1, title: 'The Concrete Meridian', reads: 142000, completionRate: 94 },
    { number: 2, title: 'Signal in the Static', reads: 128500, completionRate: 91 },
    { number: 3, title: 'The Subterranean Vaults', reads: 112000, completionRate: 88 },
    { number: 4, title: 'The Perimeter Line', reads: 99500, completionRate: 85 }
  ]

  // Weekly readership trend mockup
  const weeklyTrends = [
    { day: 'Mon', reads: 4200 },
    { day: 'Tue', reads: 5800 },
    { day: 'Wed', reads: 7100 },
    { day: 'Thu', reads: 6400 },
    { day: 'Fri', reads: 8900 },
    { day: 'Sat', reads: 12400 },
    { day: 'Sun', reads: 10800 }
  ]

  const maxReads = Math.max(...weeklyTrends.map(t => t.reads))

  return (
    <div className="min-h-screen py-10 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
      
      {/* Back to Work Management */}
      <Link
        to="/write/manage/$workId"
        params={{ workId: work.id }}
        className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--ink-muted)] hover:text-[var(--ink-primary)] mb-6 no-underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Return to {work.title} Management</span>
      </Link>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-8 border-b border-[var(--border-subtle)] gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[var(--ink-muted)] mb-1">
            <BarChart2 className="h-3.5 w-3.5" />
            <span>Readership Dynamics</span>
          </div>
          <h1 className="font-serif text-3xl font-semibold text-[var(--ink-primary)]">
            Analytics for {work.title}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[var(--ink-muted)]">
            Creator-focused metrics detailing reader retention, chapter engagement, and discovery.
          </p>
        </div>

        <div className="flex items-center gap-3 font-mono text-xs text-[var(--ink-faint)]">
          <Link
            to="/story-metrics-guide"
            className="underline hover:text-[var(--ink-primary)] transition-colors"
          >
            Likes, Views, Saves &amp; Impressions Guide
          </Link>
          <span>•</span>
          <span>Last 30 Days Activity</span>
        </div>
      </div>

      {/* 4 Top Level Creator Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 my-8">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center justify-between text-[var(--ink-muted)] mb-2">
            <span className="font-mono text-[10px] uppercase tracking-wider">Total Views (Reads)</span>
            <Eye className="h-4 w-4" />
          </div>
          <p className="font-serif text-2xl font-semibold text-[var(--ink-primary)]" title={`${formatViewCount(work.totalReads, false)} Views`}>
            {formatViewCount(work.totalReads, true)}
          </p>
          <p className="font-mono text-[11px] text-[var(--ink-faint)] mt-1">Lifetime story &amp; chapter views</p>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center justify-between text-[var(--ink-muted)] mb-2">
            <span className="font-mono text-[10px] uppercase tracking-wider">Story Impressions</span>
            <Users className="h-4 w-4" />
          </div>
          <p className="font-serif text-2xl font-semibold text-[var(--ink-primary)]" title={`${(Number(work.impressionCount) || 0).toLocaleString()} Unique Impressions`}>
            {formatViewCount(work.impressionCount || 0, true)}
          </p>
          <p className="font-mono text-[11px] text-[var(--ink-faint)] mt-1">
            {Number(work.impressionCount) > 0
              ? `${Math.min(100, Math.round(((parseInt(String(work.totalReads || '0').replace(/,/g, ''), 10) || 0) / (Number(work.impressionCount) || 1)) * 100))}% read-through rate`
              : 'Unique landing visits'}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center justify-between text-[var(--ink-muted)] mb-2">
            <span className="font-mono text-[10px] uppercase tracking-wider">Total Likes</span>
            <Heart className="h-4 w-4" />
          </div>
          <p
            className="font-serif text-2xl font-semibold text-[var(--ink-primary)]"
            title={`${formatHeartCount((work as any).likeCount ?? (work as any).like_count ?? 0, false)} Likes`}
          >
            {formatHeartCount((work as any).likeCount ?? (work as any).like_count ?? 0, true)}
          </p>
          <p className="font-mono text-[11px] text-[var(--ink-faint)] mt-1">Verified reader appreciation</p>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center justify-between text-[var(--ink-muted)] mb-2">
            <span className="font-mono text-[10px] uppercase tracking-wider">Library Saves</span>
            <Bookmark className="h-4 w-4" />
          </div>
          <p className="font-serif text-2xl font-semibold text-[var(--ink-primary)]">{(work.totalSaves || 0).toLocaleString()}</p>
          <p className="font-mono text-[11px] text-[var(--ink-faint)] mt-1">Added to reader libraries</p>
        </div>
      </div>

      {/* Weekly Readership Bar Chart (Clean monochrome minimalist chart) */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 mb-8">
        <div className="flex items-center justify-between pb-4 border-b border-[var(--border-subtle)] mb-6">
          <div>
            <h3 className="font-serif text-lg font-semibold text-[var(--ink-primary)]">
              Daily Reading Cadence
            </h3>
            <p className="text-xs text-[var(--ink-muted)]">Readership volume over the past 7 days</p>
          </div>
          <span className="font-mono text-xs text-[var(--ink-muted)]">Peak on Saturdays</span>
        </div>

        <div className="h-48 flex items-end justify-between gap-3 pt-4">
          {weeklyTrends.map((trend) => {
            const heightPercent = (trend.reads / maxReads) * 100
            return (
              <div key={trend.day} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                  {(trend.reads / 1000).toFixed(1)}k
                </span>
                <div
                  className="w-full max-w-[42px] bg-[var(--ink-primary)] rounded-t transition-all duration-300 hover:opacity-80"
                  style={{ height: `${heightPercent}%` }}
                />
                <span className="font-mono text-xs text-[var(--ink-faint)]">{trend.day}</span>
              </div>
            )
          })}
        </div>
      </div>

      {/* Chapter Retention & Drop-Off Performance */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <div className="pb-4 border-b border-[var(--border-subtle)] mb-6">
          <h3 className="font-serif text-lg font-semibold text-[var(--ink-primary)]">
            Chapter Retention & Flow
          </h3>
          <p className="text-xs text-[var(--ink-muted)]">
            Examine how readers progress from opening chapters into later installments.
          </p>
        </div>

        <div className="space-y-4">
          {chapterPerformance.map((chap) => (
            <div key={chap.number} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="font-serif text-sm font-medium text-[var(--ink-primary)]">
                  Ch. {String(chap.number).padStart(2, '0')}: {chap.title}
                </span>
                <span className="text-[var(--ink-muted)]">
                  {(chap.reads || 0).toLocaleString()} reads • <strong>{chap.completionRate}% completion</strong>
                </span>
              </div>

              <div className="h-2 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                <div
                  className="h-full bg-[var(--ink-primary)] rounded-full"
                  style={{ width: `${chap.completionRate}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

    </div>
  )
}
