import { Trophy, RefreshCw, Sparkles, Users, Copy, Check } from 'lucide-react'
import { Button } from '../../design-system'
import { formatHeartCount } from '../../lib/utils'
import { useAdminPanel } from './AdminPanelContext'

export function AdminContestsSection() {
  const {
    adminContestData,
    loadAdminContest,
    isLoadingContest,
    handleSaveContest,
    contestTitleInput,
    setContestTitleInput,
    contestThemeInput,
    setContestThemeInput,
    contestGenreInput,
    setContestGenreInput,
    contestCategoryInput,
    setContestCategoryInput,
    contestPrizeInput,
    setContestPrizeInput,
    contestStatusInput,
    setContestStatusInput,
    contestStartDateInput,
    setContestStartDateInput,
    contestEndDateInput,
    setContestEndDateInput,
    contestRulesInput,
    setContestRulesInput,
    contestBoostInput,
    setContestBoostInput,
    contestUpdateNotice,
    isSavingContest,
    copiedId,
    setCopiedId,
    handleSelectWinner,
  } = useAdminPanel()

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
  const totalPublicCount = activeParticipantsCount + Math.max(0, Number(contestBoostInput) || 0)

  return (
    <section className="space-y-4">
      {/* COMPACT CONTEST SUMMARY STRIP */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 items-stretch">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            <span>Prize Pool</span>
            <Trophy className="h-3.5 w-3.5 text-amber-500" />
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-xl font-mono font-bold text-[var(--ink-primary)]">
              ₹{Number(adminContestData?.contest?.prize_inr || 2000).toLocaleString()}
            </span>
            <span className="text-[11px] font-mono text-[var(--ink-muted)]">payout</span>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            <span>Verified Entries</span>
            <Users className="h-3.5 w-3.5 text-[var(--ink-faint)]" />
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-xl font-mono font-bold text-[var(--ink-primary)]">
              {activeParticipantsCount}
            </span>
            <span className="text-[11px] font-mono text-[var(--ink-muted)]">
              {totalPublicCount} public
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            <span>Window Status</span>
            <Sparkles className="h-3.5 w-3.5 text-[var(--ink-faint)]" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-sm font-mono font-bold uppercase text-[var(--ink-primary)]">
              {adminContestData?.contest?.status || contestStatusInput}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-2xs flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
              Sync Contest
            </div>
            <div className="text-[11px] font-mono text-[var(--ink-muted)] truncate mt-0.5">
              {adminContestData?.contest?.genre || 'All Genres'}
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={loadAdminContest}
            disabled={isLoadingContest}
            className="font-mono text-xs shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${isLoadingContest ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* CONFIGURATION + PARTICIPANTS GRID */}
      <div className="grid grid-cols-1 xl:grid-cols-[360px_minmax(0,1fr)] gap-5 items-start">
        {/* CONFIGURATION FORM */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xs space-y-4">
          <div className="flex items-center gap-2 text-[var(--ink-primary)] font-serif text-base font-bold pb-2 border-b border-[var(--border-subtle)]">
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
                Authors can enter their stories via the public{' '}
                <code className="font-mono bg-[var(--bg-subtle)] px-1 py-0.5 rounded">/writing-contests</code> page.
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
                    .sort((a: any, b: any) => Number(b.work?.like_count || 0) - Number(a.work?.like_count || 0))
                    .map((entry: any, idx: number) => {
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
  )
}
