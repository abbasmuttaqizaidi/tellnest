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
  X,
} from 'lucide-react'
import { Badge, Button } from '../../design-system'
import { UnisexAvatar } from '../UnisexAvatar'
import { formatHeartCount, formatRelativeTimestamp } from '../../lib/utils'
import { formatAdminDateShort } from '../../lib/adminWorkHelpers'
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
    userSortBy,
    setUserSortBy,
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

  const onlineCount = unifiedUsers.filter((u: any) => !u.isMock && u.activeStatus === 'online').length
  const todayCount = unifiedUsers.filter(
    (u: any) => !u.isMock && (u.activeStatus === 'online' || u.activeStatus === 'today')
  ).length
  const weekCount = unifiedUsers.filter(
    (u: any) =>
      !u.isMock &&
      (u.activeStatus === 'online' ||
        u.activeStatus === 'today' ||
        u.activeStatus === 'this_week')
  ).length
  const authorsCount = unifiedUsers.filter((u: any) => u.works.length > 0).length
  const realCount = unifiedUsers.filter((u: any) => !u.isMock).length
  const prodCount = unifiedUsers.filter((u: any) => !u.isMock && u.clerkEnvironment === 'production').length
  const stagingCount = unifiedUsers.filter((u: any) => !u.isMock && u.clerkEnvironment === 'staging').length
  const mockCount = unifiedUsers.filter((u: any) => u.isMock).length
  const readersCount = unifiedUsers.filter((u: any) => u.readingProgress.length > 0).length
  const savedCount = unifiedUsers.filter((u: any) => u.savedWorks.length > 0).length

  return (
    <div className="space-y-4">
      {/* COMPACT KPI STRIP (CLICKABLE TO FILTER) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setActiveFilter('all')}
          className={`text-left rounded-xl border px-4 py-3 shadow-2xs transition-colors cursor-pointer ${
            activeFilter === 'all'
              ? 'border-[var(--ink-primary)] bg-[var(--bg-surface)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
          }`}
        >
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            <span>Total Accounts</span>
            <Users className="h-3.5 w-3.5 text-[var(--ink-faint)]" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-mono font-bold text-[var(--ink-primary)]">
              {unifiedUsers.length}
            </span>
            <span className="text-[11px] font-mono text-[var(--ink-muted)]">
              {authorsCount} authors
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter('online')}
          className={`text-left rounded-xl border px-4 py-3 shadow-2xs transition-colors cursor-pointer ${
            activeFilter === 'online'
              ? 'border-emerald-500 bg-emerald-500/5'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
          }`}
        >
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            <span>Live Online</span>
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-mono font-bold text-[var(--ink-primary)]">
              {onlineCount}
            </span>
            <span className="text-[11px] font-mono text-[var(--ink-muted)]">last 5m</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter('today')}
          className={`text-left rounded-xl border px-4 py-3 shadow-2xs transition-colors cursor-pointer ${
            activeFilter === 'today'
              ? 'border-amber-500 bg-amber-500/5'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
          }`}
        >
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            <span>Active Today</span>
            <span className="h-2 w-2 rounded-full bg-amber-500" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-mono font-bold text-[var(--ink-primary)]">
              {todayCount}
            </span>
            <span className="text-[11px] font-mono text-[var(--ink-muted)]">24 hours</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter('this_week')}
          className={`text-left rounded-xl border px-4 py-3 shadow-2xs transition-colors cursor-pointer ${
            activeFilter === 'this_week'
              ? 'border-sky-500 bg-sky-500/5'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
          }`}
        >
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            <span>Weekly Active</span>
            <span className="h-2 w-2 rounded-full bg-sky-500" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-mono font-bold text-[var(--ink-primary)]">
              {weekCount}
            </span>
            <span className="text-[11px] font-mono text-[var(--ink-muted)]">7 days</span>
          </div>
        </button>
      </section>

      {/* UNIFIED SEARCH & FILTER TOOLBAR */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 shadow-2xs space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--ink-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, email, @handle, or Clerk ID..."
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-10 pr-9 py-2 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-muted)] focus:outline-none focus:border-[var(--ink-primary)] transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                title="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              value={activeFilter}
              onChange={(e) => setActiveFilter(e.target.value as any)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] cursor-pointer"
              aria-label="Filter by user type"
            >
              <option value="prod">User Type: Prod ({prodCount})</option>
              <option value="staging">User Type: Staging ({stagingCount})</option>
              <option value="real">User Type: Real ({realCount})</option>
              <option value="mock">User Type: Mock ({mockCount})</option>
              <option value="authors">User Type: Authors ({authorsCount})</option>
              <option value="readers">User Type: Readers ({readersCount})</option>
              <option value="saved">User Type: Saved ({savedCount})</option>
              <option value="online">User Type: Online ({onlineCount})</option>
              <option value="today">User Type: Active Today ({todayCount})</option>
              <option value="this_week">User Type: Weekly Active ({weekCount})</option>
              <option value="all">User Type: All ({unifiedUsers.length})</option>
            </select>

            <select
              value={userSortBy}
              onChange={(e) => setUserSortBy(e.target.value as any)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)] cursor-pointer"
              aria-label="Sort users by last login"
            >
              <option value="last_login_desc">Last Login: Latest First (Desc)</option>
              <option value="last_login_asc">Last Login: Oldest First (Asc)</option>
              <option value="default">Last Login: Default Order</option>
            </select>

            <span className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--ink-secondary)]">
              {filteredUsers.length} / {unifiedUsers.length} shown
            </span>

            {(searchQuery || activeFilter !== 'prod' || userSortBy !== 'last_login_desc') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('')
                  setActiveFilter('prod')
                  setUserSortBy('last_login_desc')
                }}
                className="text-[11px] font-mono text-[var(--ink-muted)] hover:text-[var(--ink-primary)] underline cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </section>

      {/* USER LIST CARDS */}
      <section className="space-y-4">
        {loading ? (
          <div className="py-20 text-center space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <RefreshCw className="h-6 w-6 mx-auto text-[var(--ink-muted)] animate-spin" />
            <p className="text-xs font-mono text-[var(--ink-muted)]">
              Loading Clerk &amp; Supabase user registry...
            </p>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="py-16 text-center space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <Users className="h-8 w-8 mx-auto text-[var(--ink-faint)]" />
            <h3 className="font-serif text-base font-semibold text-[var(--ink-primary)]">
              No matching accounts found
            </h3>
            <p className="text-xs text-[var(--ink-muted)]">
              Try adjusting your search or filter.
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
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-2xs space-y-4 transition-colors hover:border-[var(--border-strong)]"
              >
                {/* USER IDENTITY ROW */}
                <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <UnisexAvatar
                      src={user.avatarUrl}
                      name={user.displayName}
                      size="lg"
                      showStatus={true}
                      statusColor={statusColor}
                    />

                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="font-serif text-base font-bold text-[var(--ink-primary)]">
                          {user.displayName}
                        </h3>
                        <span className="font-mono text-xs text-[var(--ink-muted)]">
                          @{user.username}
                        </span>
                        {user.activeStatus === 'online' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            Online
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono text-[var(--ink-muted)] bg-[var(--bg-subtle)]">
                            {formatRelativeTimestamp(user.lastSeenAt)}
                          </span>
                        )}
                        {user.isMock && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-500/20">
                            Mock
                          </span>
                        )}
                        {!user.isMock && user.clerkEnvironment === 'production' && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/20">
                            Prod
                          </span>
                        )}
                        {!user.isMock && user.clerkEnvironment === 'staging' && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20">
                            Staging
                          </span>
                        )}
                        {user.clerkId === currentClerkUser?.id && (
                          <Badge variant="default" size="sm" className="font-mono text-[10px]">
                            You
                          </Badge>
                        )}
                        {inspectletSettings?.exclusions?.some(
                          (e: any) =>
                            e.identifier.toLowerCase() === user.clerkId.toLowerCase() ||
                            (user.email && e.identifier.toLowerCase() === user.email.toLowerCase()) ||
                            (user.username && e.identifier.toLowerCase() === user.username.toLowerCase())
                        ) && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-medium bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/20">
                            <VideoOff className="h-3 w-3" />
                            Excluded
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-[var(--ink-muted)]">
                        {user.email && <span className="truncate">{user.email}</span>}
                        <span className="inline-flex items-center gap-1 bg-[var(--bg-subtle)] px-1.5 py-0.5 rounded border border-[var(--border-subtle)]">
                          <span>{user.clerkId}</span>
                          <button
                            type="button"
                            onClick={() => handleCopyId(user.clerkId)}
                            className="hover:text-[var(--ink-primary)] cursor-pointer"
                            title="Copy Clerk ID"
                          >
                            {copiedId === user.clerkId ? (
                              <Check className="h-3 w-3 text-emerald-600" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                          </button>
                        </span>
                        <span>Joined {new Date(user.createdAt).toLocaleDateString()}</span>
                        {!user.isMock && (
                          <span>
                            Last Login:{' '}
                            {user.lastSignInAt
                              ? formatRelativeTimestamp(user.lastSignInAt)
                              : 'Never'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Compact Grouped Actions */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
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
                      Email
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<Sliders className="h-3.5 w-3.5" />}
                      onClick={() => openCustomizeUserModal(user)}
                      title={`Customize profile for ${user.displayName}`}
                    >
                      Customize
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<FileText className="h-3.5 w-3.5" />}
                      onClick={() => openPostWorkModal(user)}
                      title={`Post manuscript under ${user.displayName}`}
                    >
                      Post Work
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
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/20 px-3 py-1.5 text-xs font-mono font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Purge</span>
                    </button>
                  </div>
                </div>

                {/* USER DETAILS TABS */}
                <div className="space-y-4">
                  <div className="flex items-center gap-4 border-b border-[var(--border-subtle)] overflow-x-auto">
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
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                          {[...user.works]
                            .sort((a: any, b: any) => {
                              const rawA = a.createdAt || a.created_at
                              const rawB = b.createdAt || b.created_at
                              const tA = rawA ? new Date(rawA).getTime() : Number.MAX_SAFE_INTEGER
                              const tB = rawB ? new Date(rawB).getTime() : Number.MAX_SAFE_INTEGER
                              const safeA = Number.isNaN(tA) ? Number.MAX_SAFE_INTEGER : tA
                              const safeB = Number.isNaN(tB) ? Number.MAX_SAFE_INTEGER : tB
                              if (safeA !== safeB) return safeA - safeB
                              return String(a.id || '').localeCompare(String(b.id || ''))
                            })
                            .map((work: any) => (
                            <div
                              key={work.id}
                              className="min-w-0 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 p-4 flex flex-col justify-between gap-3"
                            >
                              <div className="space-y-2 min-w-0">
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <span className="font-mono text-[10px] text-[var(--ink-faint)] uppercase truncate">
                                    {work.categoryName || 'Manuscript'}
                                  </span>
                                  <div className="flex flex-wrap items-center gap-1">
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

                                <h4 className="font-serif text-sm font-bold text-[var(--ink-primary)] line-clamp-1 break-words">
                                  {work.title}
                                </h4>

                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono text-[var(--ink-muted)]">
                                  <span>{work.chapterCount} Parts</span>
                                  <span>•</span>
                                  <span>{Number(work.wordCount ?? work.word_count ?? 0).toLocaleString()} w</span>
                                  <span>•</span>
                                  <span className="inline-flex items-center gap-1" title={`${formatHeartCount(work.likeCount, false)} Hearts`}>
                                    <Heart className="h-3 w-3 fill-current text-[var(--ink-primary)]" />
                                    <span>{formatHeartCount(work.likeCount, true)}</span>
                                  </span>
                                  {(work.createdAt || work.created_at) && (
                                    <>
                                      <span>•</span>
                                      <span title="Created date">
                                        {formatAdminDateShort(work.createdAt || work.created_at)}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-[var(--border-subtle)]">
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
                                  className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-[11px] font-mono font-medium text-[var(--ink-primary)] hover:border-[var(--ink-primary)] whitespace-nowrap cursor-pointer"
                                  title={`Adjust hearts for "${work.title}"`}
                                >
                                  <Heart className="h-3 w-3 fill-current text-[var(--ink-primary)]" />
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
                                  className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-[11px] font-mono font-medium text-[var(--ink-primary)] hover:border-[var(--ink-primary)] whitespace-nowrap cursor-pointer"
                                  title={`Adjust library saves for "${work.title}"`}
                                >
                                  <Bookmark className="h-3 w-3 fill-current text-[var(--ink-primary)]" />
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
                                  className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-[11px] font-mono font-medium text-[var(--ink-primary)] hover:border-[var(--ink-primary)] whitespace-nowrap cursor-pointer"
                                  title={`Change cover image for "${work.title}"`}
                                >
                                  <Camera className="h-3 w-3 text-[var(--ink-muted)]" />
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
                                  className="inline-flex h-7 items-center gap-1 rounded-md border border-purple-500/30 bg-purple-500/10 px-2 text-[11px] font-mono font-medium text-purple-600 dark:text-purple-300 hover:bg-purple-500/20 hover:border-purple-500/50 whitespace-nowrap cursor-pointer"
                                  title={`Reassign "${work.title}" to another author`}
                                >
                                  <UserCheck className="h-3 w-3" />
                                  <span>Reassign</span>
                                </button>

                                <Link
                                  to="/admin-work-editor/$workId"
                                  params={{ workId: work.id }}
                                  className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 text-[11px] font-mono font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)] no-underline whitespace-nowrap cursor-pointer"
                                  title={`Edit "${work.title}" metadata, acts, and chapters`}
                                >
                                  <Edit className="h-3 w-3" />
                                  <span>Edit</span>
                                </Link>

                                <button
                                  type="button"
                                  onClick={() => openPostChapterModal(work, user.displayName)}
                                  className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 text-[11px] font-mono font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)] whitespace-nowrap cursor-pointer"
                                  title={`Add a new Part / Chapter to "${work.title}"`}
                                >
                                  <Plus className="h-3 w-3" />
                                  <span>Add Part</span>
                                </button>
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
                              className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 space-y-3"
                            >
                              <div className="flex items-center justify-between gap-2 min-w-0">
                                <div className="space-y-0.5 min-w-0">
                                  <h4 className="font-serif text-sm font-semibold text-[var(--ink-primary)] truncate">
                                    {item.workTitle}
                                  </h4>
                                  <p className="font-mono text-[11px] text-[var(--ink-muted)] truncate">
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
