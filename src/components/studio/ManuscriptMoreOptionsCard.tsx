import React from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { DropdownSelect, type SelectOption } from '../../design-system'

interface ManuscriptMoreOptionsCardProps {
  subtitle: string
  onSubtitleChange: (val: string) => void
  language: string
  onLanguageChange: (val: string) => void
  status: 'Ongoing' | 'Completed'
  onStatusChange: (val: 'Ongoing' | 'Completed') => void
  visibility: 'Public' | 'Unlisted' | 'Draft'
  onVisibilityChange: (val: 'Public' | 'Unlisted' | 'Draft') => void
  isMature: boolean
  onIsMatureChange: (val: boolean) => void
  languageOptions: SelectOption[]
  statusOptions: SelectOption[]
  visibilityOptions: SelectOption[]
}

export const ManuscriptMoreOptionsCard: React.FC<ManuscriptMoreOptionsCardProps> = ({
  subtitle,
  onSubtitleChange,
  language,
  onLanguageChange,
  status,
  onStatusChange,
  visibility,
  onVisibilityChange,
  isMature,
  onIsMatureChange,
  languageOptions,
  statusOptions,
  visibilityOptions,
}) => {
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3 space-y-2.5">
      <div className="flex items-center gap-1.5 pb-1.5 border-b border-[var(--border-strong)]/40">
        <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--ink-secondary)] shrink-0" />
        <h3 className="text-xs font-semibold text-[var(--ink-primary)]">
          More options
        </h3>
        <span className="text-[11px] text-[var(--ink-muted)] font-normal">
          (Optional)
        </span>
      </div>

      <div>
        <label className="block text-[11px] font-medium text-[var(--ink-primary)] mb-1">
          Subtitle / Tagline
        </label>
        <input
          type="text"
          value={subtitle}
          onChange={(e) => onSubtitleChange(e.target.value)}
          placeholder="Optional short tagline"
          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ink-secondary)] focus:outline-none focus:border-[var(--ink-primary)] placeholder-[var(--ink-faint)]"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div>
          <label className="block text-[11px] font-medium text-[var(--ink-primary)] mb-1">
            Language
          </label>
          <DropdownSelect
            options={languageOptions}
            value={language}
            onChange={onLanguageChange}
            size="sm"
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[var(--ink-primary)] mb-1">
            Status
          </label>
          <DropdownSelect
            options={statusOptions}
            value={status}
            onChange={(val) => onStatusChange(val as 'Ongoing' | 'Completed')}
            size="sm"
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[var(--ink-primary)] mb-1">
            Visibility
          </label>
          <DropdownSelect
            options={visibilityOptions}
            value={visibility}
            onChange={(val) => onVisibilityChange(val as 'Public' | 'Unlisted' | 'Draft')}
            size="sm"
          />
        </div>
      </div>

      <label className="pt-2 border-t border-[var(--border-strong)]/40 flex items-center justify-between gap-3 cursor-pointer">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[var(--ink-primary)]">Mature Content (18+)</p>
          <p className="text-[11px] text-[var(--ink-muted)]">
            Mark if this story contains adult themes or explicit violence.
          </p>
        </div>
        <input
          type="checkbox"
          checked={isMature}
          onChange={(e) => onIsMatureChange(e.target.checked)}
          className="h-3.5 w-3.5 rounded border-[var(--border-strong)] accent-black cursor-pointer shrink-0"
        />
      </label>
    </div>
  )
}
