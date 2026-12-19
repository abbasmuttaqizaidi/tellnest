import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import {
  Eye,
  BookOpen,
  Bookmark,
  Heart,
  TrendingUp,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  HelpCircle,
  BarChart2,
  ShieldCheck,
  Trophy,
  Sparkles,
} from 'lucide-react'
import { RouteHeader } from '../components/RouteHeader'
import { generateMeta } from '../lib/seo'

const METRICS_FAQS = [
  {
    question: 'What is the difference between likes, views, impressions, and saves on HatchPen stories?',
    answer:
      'On HatchPen, Impressions count unique visitors who land on your story overview page (/works), Views (Reads) count unique readers who open and read published chapters (/read), Library Saves count signed-in readers who bookmark your story to return later, and Likes (Hearts) count explicit appreciation taps from signed-in readers.',
  },
  {
    question: 'What is the difference between likes and impressions on HatchPen?',
    answer:
      'An impression means someone visited your story landing page to inspect the synopsis, cover, or table of contents. A like (heart) is an intentional endorsement that requires a signed-in reader to tap the Heart button on your story or chapters. Impressions measure top-of-funnel reach; likes measure reader satisfaction and decide monthly contest winners.',
  },
  {
    question: 'What are Library Saves on HatchPen and how do they differ from Likes?',
    answer:
      'A Library Save means a signed-in reader bookmarked your novel into their personal HatchPen Library so they can follow new chapter updates or continue reading later. Unlike a Like (which expresses enjoyment of what they already read), a Save signals long-term reader retention and ongoing intent to keep reading.',
  },
  {
    question: 'What is the difference between views and impressions on HatchPen stories?',
    answer:
      'Impressions only record a visit to the story overview page—even if the visitor leaves without opening Chapter 1. Views (also displayed as Total Reads) only increment when a reader opens a published chapter. Comparing Views to Impressions gives your Read-Through Rate.',
  },
  {
    question: 'Why are my story impressions higher than my views (reads)?',
    answer:
      'Every story starts with visitors checking the cover, blurb, and tags on the story page before deciding whether to read Chapter 1. Having more impressions than views is normal across every story—strengthening your cover, synopsis, and Chapter 1 hook increases the percentage of impressions that convert into chapter views.',
  },
  {
    question: 'Can refreshing my own page or switching devices inflate HatchPen impressions, views, or saves?',
    answer:
      'No. HatchPen deduplicates unique impressions and unique chapter views across devices for signed-in members and via persistent browser identifiers for guests. Library Saves and Likes are tied strictly to one authenticated account per story (toggleable on or off), so repeated clicks or page reloads never inflate counts.',
  },
  {
    question: 'Where can writers see impressions, likes, views, and saves on their novel?',
    answer:
      'Writers can see Impressions, Likes, and Views on their Writer Studio story cards (/write), all four metrics (Impressions, Likes, Views, and Saves) in Manage Manuscript (/write/manage) and Manuscript Analytics (/write/analytics), and public Views, Saves, and Likes plus the author-only Impressions bar directly on the story folio page (/works).',
  },
] as const

export const Route = createFileRoute('/story-metrics-guide')({
  head: () =>
    generateMeta({
      title: 'Difference Between Likes, Views, Impressions, and Saves on HatchPen Stories',
      description:
        'Learn the exact difference between likes (hearts), views (reads), impressions, and library saves on HatchPen stories—how each metric is counted, deduplicated, and used to grow your novel.',
      canonicalUrl: 'https://hatchpen.com/story-metrics-guide',
      keywords: [
        'difference between likes and impressions on hatchpen',
        'diff bw likes and impressions on hatchpen stories',
        'hatchpen likes vs views vs impressions vs saves',
        'what are library saves on hatchpen stories',
        'what are impressions on hatchpen stories',
        'what is the difference between views and impressions on hatchpen',
        'hatchpen story metrics guide',
        'hatchpen hearts vs reads vs saves vs impressions',
      ],
      ogType: 'article',
      publishedTime: '2026-12-20T00:00:00Z',
      modifiedTime: '2026-12-20T00:00:00Z',
      breadcrumbs: [
        { name: 'Home', url: 'https://hatchpen.com/' },
        { name: 'Story Metrics Guide', url: 'https://hatchpen.com/story-metrics-guide' },
      ],
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: 'Difference Between Likes, Views, Impressions, and Saves on HatchPen Stories',
          description:
            'A complete guide to understanding Impressions, Views (Reads), Library Saves, and Likes (Hearts) on HatchPen novels and serialized stories.',
          mainEntityOfPage: {
            '@type': 'WebPage',
            '@id': 'https://hatchpen.com/story-metrics-guide',
          },
          author: {
            '@type': 'Organization',
            name: 'HatchPen',
            url: 'https://hatchpen.com',
          },
          publisher: {
            '@type': 'Organization',
            name: 'HatchPen',
            url: 'https://hatchpen.com',
          },
          datePublished: '2026-12-20T00:00:00Z',
          dateModified: '2026-12-20T00:00:00Z',
        },
        {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: METRICS_FAQS.map((faq) => ({
            '@type': 'Question',
            name: faq.question,
            acceptedAnswer: {
              '@type': 'Answer',
              text: faq.answer,
            },
          })),
        },
      ],
    }),
  component: StoryMetricsGuidePage,
})

export default function StoryMetricsGuidePage() {
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0)

  return (
    <div className="min-h-screen pb-24 bg-[var(--bg-canvas)]">
      <RouteHeader
        title="Story Metrics Guide"
        subtitle="Likes, Views, Impressions & Saves on HatchPen"
      />

      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-12">
        {/* Hero & Direct Featured-Snippet Answer */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-8 space-y-5 shadow-xs">
          <div className="inline-flex items-center gap-2 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-subtle)] px-3 py-1 text-[11px] font-mono font-semibold text-[var(--ink-secondary)]">
            <BarChart2 className="h-3.5 w-3.5 text-[var(--ink-primary)]" />
            <span>Creator Analytics Explained</span>
          </div>

          <h1 className="font-serif text-2xl sm:text-4xl font-bold text-[var(--ink-primary)] leading-tight tracking-tight">
            What Is the Difference Between Likes, Views, Impressions, and Saves on HatchPen Stories?
          </h1>

          <p className="text-sm sm:text-base text-[var(--ink-muted)] leading-relaxed">
            On HatchPen, every novel tracks four distinct signals as readers discover and stay with your manuscript.
            Understanding how <strong className="text-[var(--ink-primary)]">Impressions</strong>,{' '}
            <strong className="text-[var(--ink-primary)]">Views (Reads)</strong>,{' '}
            <strong className="text-[var(--ink-primary)]">Library Saves</strong>, and{' '}
            <strong className="text-[var(--ink-primary)]">Likes (Hearts)</strong> differ helps you see whether your
            cover and blurb attract clicks, whether readers start Chapter 1, whether they bookmark your book to follow
            updates, and whether chapters earn hearts.
          </p>

          {/* TL;DR Quick Answer Box */}
          <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-4 sm:p-5 space-y-2">
            <p className="font-mono text-[11px] uppercase tracking-wider font-bold text-[var(--ink-primary)]">
              In Short (30-Second Summary)
            </p>
            <ul className="space-y-1.5 text-xs sm:text-sm text-[var(--ink-secondary)] list-none p-0 m-0">
              <li>
                <strong className="text-[var(--ink-primary)]">Impressions:</strong> Unique visitors who landed on your
                story overview page (even if they did not open a chapter).
              </li>
              <li>
                <strong className="text-[var(--ink-primary)]">Views (Reads):</strong> Unique readers who actually opened
                and started reading your published chapters.
              </li>
              <li>
                <strong className="text-[var(--ink-primary)]">Library Saves:</strong> Signed-in readers who bookmarked
                your story into their Library to follow future updates or read later.
              </li>
              <li>
                <strong className="text-[var(--ink-primary)]">Likes (Hearts):</strong> Signed-in readers who explicitly
                tapped the Heart button on your story or chapters to endorse your work.
              </li>
            </ul>
          </div>
        </section>

        {/* Four Metric Breakdown Cards */}
        <section aria-labelledby="four-metrics-heading" className="space-y-5">
          <div>
            <h2 id="four-metrics-heading" className="font-serif text-xl sm:text-2xl font-bold text-[var(--ink-primary)]">
              The 4 Core HatchPen Story Metrics Explained
            </h2>
            <p className="text-xs sm:text-sm text-[var(--ink-muted)] mt-1">
              Each metric measures a different stage of a reader’s journey—from first impression to loyal follower.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Impressions */}
            <article className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--ink-primary)]">
                    <Eye className="h-4.5 w-4.5" />
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--ink-muted)]">
                    Stage 1 • Reach
                  </span>
                </div>
                <h3 className="font-serif text-lg font-bold text-[var(--ink-primary)]">
                  Impressions
                </h3>
                <p className="text-xs sm:text-sm text-[var(--ink-muted)] leading-relaxed">
                  An <strong className="text-[var(--ink-primary)]">Impression</strong> counts each unique visitor who
                  opens your story’s main landing page (the folio with your cover, synopsis, tags, and chapter list).
                  Opening a chapter directly does not add an impression, and landing on the story page without reading a
                  chapter still counts as +1 impression.
                </p>
              </div>
              <div className="pt-3 border-t border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-secondary)]">
                Deduplicated once per viewer across devices.
              </div>
            </article>

            {/* Views */}
            <article className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--ink-primary)]">
                    <BookOpen className="h-4.5 w-4.5" />
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--ink-muted)]">
                    Stage 2 • Reading
                  </span>
                </div>
                <h3 className="font-serif text-lg font-bold text-[var(--ink-primary)]">
                  Views (Reads)
                </h3>
                <p className="text-xs sm:text-sm text-[var(--ink-muted)] leading-relaxed">
                  A <strong className="text-[var(--ink-primary)]">View</strong> (often shown alongside Lifetime Reads)
                  is recorded when a reader actually clicks into and reads a published chapter inside the reader view.
                  Views are deduplicated per viewer at both the story level and individual chapter level so page reloads
                  never inflate your read count.
                </p>
              </div>
              <div className="pt-3 border-t border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-secondary)]">
                Measures genuine chapter opens, not accidental clicks.
              </div>
            </article>

            {/* Library Saves */}
            <article className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-amber-600 dark:text-amber-400">
                    <Bookmark className="h-4.5 w-4.5" />
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300">
                    Stage 3 • Retention
                  </span>
                </div>
                <h3 className="font-serif text-lg font-bold text-[var(--ink-primary)]">
                  Library Saves
                </h3>
                <p className="text-xs sm:text-sm text-[var(--ink-muted)] leading-relaxed">
                  A <strong className="text-[var(--ink-primary)]">Library Save</strong> tracks how many signed-in
                  readers bookmarked your novel into their HatchPen Library. Because saving requires signing in and
                  creates a persistent bookmark for returning when new chapters drop, Saves are one of the strongest
                  indicators of long-term reader retention.
                </p>
              </div>
              <div className="pt-3 border-t border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-secondary)]">
                Requires signed-in account • 1 active save per story.
              </div>
            </article>

            {/* Likes */}
            <article className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-rose-600 dark:text-rose-400">
                    <Heart className="h-4.5 w-4.5" />
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-700 dark:text-rose-300">
                    Stage 4 • Endorsement
                  </span>
                </div>
                <h3 className="font-serif text-lg font-bold text-[var(--ink-primary)]">
                  Likes (Hearts)
                </h3>
                <p className="text-xs sm:text-sm text-[var(--ink-muted)] leading-relaxed">
                  A <strong className="text-[var(--ink-primary)]">Like</strong> (Heart) is an active endorsement tapped
                  by a signed-in reader on your story page or individual chapters. Because anonymous visitors cannot like,
                  likes represent high-intent support from real readers—and verified likes determine HatchPen Monthly
                  Writing Contest winners.
                </p>
              </div>
              <div className="pt-3 border-t border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-secondary)]">
                Requires signed-in account • 1 heart per story/chapter.
              </div>
            </article>
          </div>
        </section>

        {/* Side-by-Side Comparison Table */}
        <section aria-labelledby="comparison-table-heading" className="space-y-4">
          <h2 id="comparison-table-heading" className="font-serif text-xl sm:text-2xl font-bold text-[var(--ink-primary)]">
            Side-by-Side Comparison: Impressions vs. Views vs. Saves vs. Likes
          </h2>

          <div className="overflow-x-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-[11px] uppercase tracking-wider text-[var(--ink-secondary)]">
                  <th className="py-3.5 px-4 font-semibold">Feature</th>
                  <th className="py-3.5 px-4 font-semibold">Impressions</th>
                  <th className="py-3.5 px-4 font-semibold">Views (Reads)</th>
                  <th className="py-3.5 px-4 font-semibold">Library Saves</th>
                  <th className="py-3.5 px-4 font-semibold">Likes (Hearts)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-[var(--ink-muted)]">
                <tr>
                  <td className="py-3.5 px-4 font-semibold text-[var(--ink-primary)]">What Triggers It</td>
                  <td className="py-3.5 px-4">Visiting the story folio page</td>
                  <td className="py-3.5 px-4">Opening &amp; reading a published chapter</td>
                  <td className="py-3.5 px-4">Bookmarking the story to Library</td>
                  <td className="py-3.5 px-4">Tapping the Heart button on story/chapters</td>
                </tr>
                <tr>
                  <td className="py-3.5 px-4 font-semibold text-[var(--ink-primary)]">Requires Sign-In?</td>
                  <td className="py-3.5 px-4">No (guests &amp; members counted)</td>
                  <td className="py-3.5 px-4">No (guests &amp; members counted)</td>
                  <td className="py-3.5 px-4">Yes (verified account required)</td>
                  <td className="py-3.5 px-4">Yes (verified account required)</td>
                </tr>
                <tr>
                  <td className="py-3.5 px-4 font-semibold text-[var(--ink-primary)]">Spam &amp; Reload Protection</td>
                  <td className="py-3.5 px-4">1 unique impression per viewer across devices</td>
                  <td className="py-3.5 px-4">Deduplicated per viewer per story &amp; chapter</td>
                  <td className="py-3.5 px-4">Strictly 1 active save per user (toggleable)</td>
                  <td className="py-3.5 px-4">Strictly 1 like per signed-in user (toggleable)</td>
                </tr>
                <tr>
                  <td className="py-3.5 px-4 font-semibold text-[var(--ink-primary)]">Who Can See It</td>
                  <td className="py-3.5 px-4">Author Studio, Manage, Analytics &amp; private bar on Folio</td>
                  <td className="py-3.5 px-4">Public on story pages &amp; all author dashboards</td>
                  <td className="py-3.5 px-4">Public on story pages, Manage &amp; Analytics</td>
                  <td className="py-3.5 px-4">Public on story pages, contests &amp; all author dashboards</td>
                </tr>
                <tr>
                  <td className="py-3.5 px-4 font-semibold text-[var(--ink-primary)]">Primary Purpose</td>
                  <td className="py-3.5 px-4">Measures top-of-funnel discovery reach</td>
                  <td className="py-3.5 px-4">Measures real readership &amp; trending momentum</td>
                  <td className="py-3.5 px-4">Measures reader retention &amp; returning audience</td>
                  <td className="py-3.5 px-4">Measures reader love &amp; Writing Contest rankings</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Funnel Example & Optimization Tips */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-2.5">
            <TrendingUp className="h-5 w-5 text-[var(--ink-primary)]" />
            <h2 className="font-serif text-xl sm:text-2xl font-bold text-[var(--ink-primary)]">
              Example: How Impressions Turn Into Views, Saves, and Likes
            </h2>
          </div>

          <p className="text-xs sm:text-sm text-[var(--ink-muted)] leading-relaxed">
            Imagine <strong className="text-[var(--ink-primary)]">1,000 readers</strong> click onto your novel’s story
            page this week, <strong className="text-[var(--ink-primary)]">320 of them</strong> open Chapter 1 to start
            reading, <strong className="text-[var(--ink-primary)]">64 readers</strong> save your story to their Library
            for upcoming chapters, and <strong className="text-[var(--ink-primary)]">48 signed-in readers</strong> tap
            the Heart button:
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 font-mono">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
              <p className="text-[10px] uppercase tracking-wider text-[var(--ink-faint)]">Step 1: Story Visit</p>
              <p className="text-lg font-bold text-[var(--ink-primary)] mt-1">1,000 Impressions</p>
              <p className="text-[11px] text-[var(--ink-muted)] mt-1">100% top-of-funnel visitors</p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
              <p className="text-[10px] uppercase tracking-wider text-[var(--ink-faint)]">Step 2: Chapter Open</p>
              <p className="text-lg font-bold text-[var(--ink-primary)] mt-1">320 Views</p>
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1">32% read-through rate</p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
              <p className="text-[10px] uppercase tracking-wider text-[var(--ink-faint)]">Step 3: Bookmark</p>
              <p className="text-lg font-bold text-[var(--ink-primary)] mt-1">64 Saves</p>
              <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1">20% reader save rate</p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
              <p className="text-[10px] uppercase tracking-wider text-[var(--ink-faint)]">Step 4: Reader Love</p>
              <p className="text-lg font-bold text-[var(--ink-primary)] mt-1">48 Likes</p>
              <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">15% like-to-view ratio</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 text-xs sm:text-sm text-[var(--ink-muted)]">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-1.5">
              <p className="font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-amber-500" />
                <span>High Impressions, Low Views?</span>
              </p>
              <p className="leading-relaxed">
                Visitors are finding your story page, but hesitating to open Chapter 1. Sharpen your synopsis hook,
                choose accurate genre/trope tags, and make sure Chapter 1 has a clear title.
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-1.5">
              <p className="font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
                <span>High Views, Low Saves or Likes?</span>
              </p>
              <p className="leading-relaxed">
                Readers are opening chapters—end serialized chapters with compelling cliffhangers so readers Save to
                Library for future updates, and share your link directly so fans tap Heart to support you.
              </p>
            </div>
          </div>
        </section>

        {/* FAQ Accordion (Matches Schema.org FAQPage) */}
        <section aria-labelledby="metrics-faq-heading" className="space-y-4">
          <div className="flex items-center gap-2">
            <HelpCircle className="h-5 w-5 text-[var(--ink-primary)]" />
            <h2 id="metrics-faq-heading" className="font-serif text-xl sm:text-2xl font-bold text-[var(--ink-primary)]">
              Frequently Asked Questions
            </h2>
          </div>

          <div className="space-y-3">
            {METRICS_FAQS.map((faq, idx) => {
              const isOpen = openFaqIndex === idx
              return (
                <div
                  key={faq.question}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left cursor-pointer hover:bg-[var(--bg-canvas)] transition-colors"
                  >
                    <h3 className="font-serif text-sm sm:text-base font-semibold text-[var(--ink-primary)]">
                      {faq.question}
                    </h3>
                    {isOpen ? (
                      <ChevronUp className="h-4 w-4 text-[var(--ink-muted)] shrink-0" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-[var(--ink-muted)] shrink-0" />
                    )}
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-xs sm:text-sm text-[var(--ink-muted)] leading-relaxed border-t border-[var(--border-subtle)] pt-3">
                      {faq.answer}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>

        {/* Helpful Next Links */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-serif text-lg font-bold text-[var(--ink-primary)]">
              Track Your Novel’s Growth on HatchPen
            </h2>
            <p className="text-xs sm:text-sm text-[var(--ink-muted)]">
              View live Impressions, Views, Saves, and Likes on your manuscripts inside Writer Studio.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              to="/write"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ink-primary)] text-[var(--accent-contrast)] px-4 py-2 text-xs font-semibold no-underline hover:opacity-90 transition-opacity"
            >
              <span>Open Writer Studio</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              to="/writing-contests"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--ink-primary)] px-4 py-2 text-xs font-semibold no-underline hover:bg-[var(--bg-subtle)] transition-colors"
            >
              <Trophy className="h-3.5 w-3.5 text-amber-500" />
              <span>Monthly Contest</span>
            </Link>
          </div>
        </section>
      </main>
    </div>
  )
}
