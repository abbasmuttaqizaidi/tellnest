import { Video, ShieldCheck, CheckCircle2, X } from 'lucide-react'
import { Button } from '../../design-system'
import { isLocalhostEnvironment } from '../InspectletTracker'
import { useAdminPanel } from './AdminPanelContext'

export function AdminInspectletSection() {
  const {
    inspectletSettings,
    handleSaveInspectletConfig,
    isInspectletLoading,
    inspectletWidInput,
    setInspectletWidInput,
    handleAddManualExclusion,
    manualExclusionInput,
    setManualExclusionInput,
    manualExclusionReason,
    setManualExclusionReason,
    handleToggleInspectletExclusion,
  } = useAdminPanel()

  return (
    <section className="space-y-4">
      {/* COMPACT INSPECTLET CONTROLS STRIP */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Tile 1: Environment + Toggle */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3.5 shadow-2xs flex items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
              <Video className="h-3.5 w-3.5" />
              <span>Session Replay</span>
            </div>
            <div className="flex items-center gap-2">
              {isLocalhostEnvironment() ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono text-amber-700 dark:text-amber-300">
                  <ShieldCheck className="h-3 w-3" />
                  Localhost Blocked
                </span>
              ) : (
                <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300">
                  Production Ready
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleSaveInspectletConfig(undefined, !inspectletSettings?.enabled)}
            disabled={isInspectletLoading}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-mono font-semibold transition-colors cursor-pointer ${
              inspectletSettings?.enabled
                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100'
                : 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 hover:bg-rose-100'
            }`}
          >
            {inspectletSettings?.enabled ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                <span>Enabled</span>
              </>
            ) : (
              <>
                <X className="h-3.5 w-3.5 text-rose-600" />
                <span>Disabled</span>
              </>
            )}
          </button>
        </div>

        {/* Tile 2: Website ID (WID) */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3.5 shadow-2xs space-y-2">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
            <span>Inspectlet WID</span>
            <code className="text-[10px] text-[var(--ink-primary)] font-semibold">
              {inspectletSettings?.wid || 'Unset'}
            </code>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={inspectletWidInput}
              onChange={(e) => setInspectletWidInput(e.target.value)}
              placeholder="e.g. 881680291"
              className="flex-1 min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-mono text-[var(--ink-primary)] focus:outline-none focus:border-[var(--ink-primary)]"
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
        </div>

        {/* Tile 3: Excluded Accounts Count */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3.5 shadow-2xs flex items-center justify-between">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
              Excluded Accounts
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-xl font-mono font-bold text-[var(--ink-primary)]">
                {inspectletSettings?.exclusions?.length || 0}
              </span>
              <span className="text-[11px] font-mono text-[var(--ink-muted)]">blocked</span>
            </div>
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--ink-muted)]">
            Cross-session
          </span>
        </div>
      </div>

      {/* EXCLUSION MANAGEMENT PANEL */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xs space-y-5">
        <div className="pb-3 border-b border-[var(--border-subtle)]">
          <h3 className="font-serif text-base font-bold text-[var(--ink-primary)]">
            Exclude Account From Recording
          </h3>
          <p className="text-xs text-[var(--ink-muted)] mt-0.5">
            Enter a Clerk User ID, email address, or @username to block session recording.
          </p>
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
                  {inspectletSettings.exclusions.map((item: any) => (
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
                          variant="outline"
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
  )
}
