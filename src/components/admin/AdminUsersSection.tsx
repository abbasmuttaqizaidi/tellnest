import { Link, useNavigate } from '@tanstack/react-router'
import {
  Search,
  RefreshCw,
  Users,
  VideoOff,
  Check,
  Copy,
  Mail,
  Sliders,
  FileText,
  Video,
  Trash2,
  Heart,
  Bookmark,
  Camera,
  UserCheck,
  Edit,
  Plus,
} from 'lucide-react'
import { Badge, Button } from '../../design-system'
import { UnisexAvatar } from '../UnisexAvatar'
import { formatHeartCount, formatRelativeTimestamp } from '../../lib/utils'
import type { AdminWorkRow } from '../../server/admin'
import { useAdminPanel } from './AdminPanelContext'

export function AdminUsersSection() {
  const navigate = useNavigate()
  const {
    unifiedUsers,
    setActiveFilter,
    searchQuery,
    setSearchQuery,
    activeFilter,
    loading,
    filteredUsers,
    activeTabByUser,
    setActiveTabByUser,
    currentClerkUser,
    inspectletSettings,
    handleCopyId,
    copiedId,
    setMailCustomRecipients,
    setMailRecipientsMode,
    showToast,
    openCustomizeUserModal,
    openPostWorkModal,
    handleToggleInspectletExclusion,
    isInspectletLoading,
    setPurgeTarget,
    setPurgeConfirmText,
    setPurgeResult,
    allWorks,
    setSelectedWorkForHearts,
    setSelectedWorkForSaves,
    openChangeCoverModal,
    adminWorks,
    openReassignModal,
    openPostChapterModal,
  } = useAdminPanel()

  return (
    <div className="space-y-6">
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
              {unifiedUsers.filter((u: any) => u.activeStatus === 'online').length}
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
              {unifiedUsers.filter((u: any) => u.activeStatus === 'online' || u.activeStatus === 'today').length}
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
              {unifiedUsers.filter((u: any) => u.activeStatus === 'online' || u.activeStatus === 'today' || u.activeStatus === 'this_week').length}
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
            Online ({unifiedUsers.filter((u: any) => u.activeStatus === 'online').length})
          </button>
          <button
            onClick={() => setActiveFilter('today')}
            className={`px-3 py-1.5 rounded-full text-xs font-mono transition-all cursor-pointer ${
              activeFilter === 'today'
                ? 'bg-amber-600 text-white font-semibold shadow-xs'
                : 'bg-[var(--bg-surface)] text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800 hover:bg-amber-50 dark:hover:bg-amber-950/40'
            }`}
          >
            Active Today ({unifiedUsers.filter((u: any) => u.activeStatus === 'online' || u.activeStatus === 'today').length})
          </button>
          <button
            onClick={() => setActiveFilter('this_week')}
            className={`px-3 py-1.5 rounded-full text-xs font-mono transition-all cursor-pointer ${
              activeFilter === 'this_week'
                ? 'bg-sky-600 text-white font-semibold shadow-xs'
                : 'bg-[var(--bg-surface)] text-sky-700 dark:text-sky-400 border border-sky-200 dark:border-sky-800 hover:bg-sky-50 dark:hover:bg-sky-950/40'
            }`}
          >
            Active This Week ({unifiedUsers.filter((u: any) => u.activeStatus === 'online' || u.activeStatus === 'today' || u.activeStatus === 'this_week').length})
          </button>
          <button
            onClick={() => setActiveFilter('real')}
            className={`px-3 py-1.5 rounded-full text-xs font-mono transition-all cursor-pointer ${
              activeFilter === 'real'
                ? 'bg-[var(--ink-primary)] text-[var(--accent-contrast)] font-semibold shadow-xs'
                : 'bg-[var(--bg-surface)] text-[var(--ink-muted)] border border-[var(--border-subtle)] hover:text-[var(--ink-primary)]'
            }`}
          >
            Real ({unifiedUsers.filter((u: any) => !u.isMock).length})
          </button>
          <button
            onClick={() => setActiveFilter('mock')}
            className={`px-3 py-1.5 rounded-full text-xs font-mono transition-all cursor-pointer ${
              activeFilter === 'mock'
                ? 'bg-[var(--ink-primary)] text-[var(--accent-contrast)] font-semibold shadow-xs'
                : 'bg-[var(--bg-surface)] text-[var(--ink-muted)] border border-[var(--border-subtle)] hover:text-[var(--ink-primary)]'
            }`}
          >
            Mock ({unifiedUsers.filter((u: any) => u.isMock).length})
          </button>
          <button
            onClick={() => setActiveFilter('authors')}
            className={`px-3 py-1.5 rounded-full text-xs font-mono transition-all cursor-pointer ${
              activeFilter === 'authors'
                ? 'bg-[var(--ink-primary)] text-[var(--accent-contrast)] font-semibold shadow-xs'
                : 'bg-[var(--bg-surface)] text-[var(--ink-muted)] border border-[var(--border-subtle)] hover:text-[var(--ink-primary)]'
            }`}
          >
            Authors ({unifiedUsers.filter((u: any) => u.works.length > 0).length})
          </button>
          <button
            onClick={() => setActiveFilter('readers')}
            className={`px-3 py-1.5 rounded-full text-xs font-mono transition-all cursor-pointer ${
              activeFilter === 'readers'
                ? 'bg-[var(--ink-primary)] text-[var(--accent-contrast)] font-semibold shadow-xs'
                : 'bg-[var(--bg-surface)] text-[var(--ink-muted)] border border-[var(--border-subtle)] hover:text-[var(--ink-primary)]'
            }`}
          >
            Readers ({unifiedUsers.filter((u: any) => u.readingProgress.length > 0).length})
          </button>
          <button
            onClick={() => setActiveFilter('saved')}
            className={`px-3 py-1.5 rounded-full text-xs font-mono transition-all cursor-pointer ${
              activeFilter === 'saved'
                ? 'bg-[var(--ink-primary)] text-[var(--accent-contrast)] font-semibold shadow-xs'
                : 'bg-[var(--bg-surface)] text-[var(--ink-muted)] border border-[var(--border-subtle)] hover:text-[var(--ink-primary)]'
            }`}
          >
            Holders ({unifiedUsers.filter((u: any) => u.savedWorks.length > 0).length})
          </button>
        </div>
      </section>

      {/* USER LIST CARDS */}
      <section className="space-y-6">
        {loading ? (
          <div className="py-24 text-center space-y-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <RefreshCw className="h-8 w-8 mx-auto text-[var(--ink-muted)] animate-spin" />
            <p className="font-serif text-lg text-[var(--ink-primary)]">
              Querying Clerk &amp; Supabase Database Registries...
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
          filteredUsers.map((user: any) => {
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
                          (e: any) =>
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
                        void navigate({ to: '/secret-adminpanel/mailer' })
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
                          (e: any) =>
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
                        setActiveTabByUser((prev: any) => ({ ...prev, [user.clerkId]: 'works' }))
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
                        setActiveTabByUser((prev: any) => ({ ...prev, [user.clerkId]: 'reading' }))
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
                        setActiveTabByUser((prev: any) => ({ ...prev, [user.clerkId]: 'interests' }))
                      }
                      className={`pb-2 text-xs font-mono transition-colors border-b-2 cursor-pointer ${
                        currentTab === 'interests'
                          ? 'border-[var(--ink-primary)] text-[var(--ink-primary)] font-semibold'
                          : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      Interests &amp; Library ({user.interests.length})
                    </button>
                  </div>

                  {/* TAB 1: AUTHORED WORKS */}
                  {currentTab === 'works' && (
                    <div>
                      {user.works.length > 0 ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                          {user.works.map((work: any) => (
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
                                  <span>{Number(work.wordCount ?? work.word_count ?? 0).toLocaleString()} w</span>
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
                                      const matched = allWorks.find((w: any) => w.id === work.id) || {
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
                                        (m: any) =>
                                          m.id === work.id ||
                                          m.title?.toLowerCase().trim() === work.title?.toLowerCase().trim()
                                      )
                                      const effectiveSaves = Math.max(
                                        0,
                                        Number(
                                          work.saveCount ??
                                            work.totalSaves ??
                                            work.save_count ??
                                            matchedMock?.totalSaves ??
                                            matchedMock?.saveCount ??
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
                                            work.totalSaves ??
                                            work.save_count ??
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
                                        cover: work.coverImage || work.cover || null,
                                        author: {
                                          id: user.id,
                                          name: user.displayName,
                                          handle: user.username,
                                          isMock: Boolean(user.isMock),
                                        },
                                        postedAt: work.publishedAt || new Date().toISOString(),
                                        viewCount: work.views || 0,
                                        likeCount: work.likeCount || 0,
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
                                      const matched = adminWorks.find((w: any) => w.id === work.id) || {
                                        id: work.id,
                                        title: work.title,
                                        cover: work.coverImage || work.cover || null,
                                        author: {
                                          id: user.profileId || user.id,
                                          name: user.displayName,
                                          handle: user.username,
                                          avatar: user.avatarUrl || null,
                                          isMock: Boolean(user.isMock),
                                        },
                                        postedAt: work.publishedAt || new Date().toISOString(),
                                        viewCount: work.views || 0,
                                        likeCount: work.likeCount || 0,
                                        saveCount: work.saveCount || 0,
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
                          {user.readingProgress.map((item: any) => (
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
                      <div className="space-y-1.5">
                        <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                          Literary Preferences &amp; Genres:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {user.interests.length > 0 ? (
                            user.interests.map((interest: string) => (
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

                      <div className="space-y-2 pt-2">
                        <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                          Saved in Personal Library ({user.savedWorks.length}):
                        </span>
                        {user.savedWorks.length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {user.savedWorks.map((sw: any) => (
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
    </div>
  )
}
