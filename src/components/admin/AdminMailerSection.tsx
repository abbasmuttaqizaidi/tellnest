import {
  ShieldCheck,
  Mail,
  AtSign,
  CheckCircle2,
  AlertTriangle,
  Check,
  AlertCircle,
  Inbox,
  HelpCircle,
  Send,
  Eye,
  Info,
} from 'lucide-react'
import { Button } from '../../design-system'
import { useAdminPanel } from './AdminPanelContext'

export function AdminMailerSection() {
  const {
    realUsersWithEmail,
    targetRecipientEmails,
    mailFromPreset,
    setMailFromPreset,
    mailCustomName,
    setMailCustomName,
    mailCustomPrefix,
    setMailCustomPrefix,
    mailReplyTo,
    setMailReplyTo,
    mailRecipientsMode,
    setMailRecipientsMode,
    mailCustomRecipients,
    setMailCustomRecipients,
    mailLayoutMode,
    setMailLayoutMode,
    spamAnalysis,
    mailSubject,
    setMailSubject,
    mailHeadline,
    setMailHeadline,
    mailBody,
    setMailBody,
    mailCtaText,
    setMailCtaText,
    mailCtaUrl,
    setMailCtaUrl,
    mailSendResult,
    setMailSendResult,
    isSendingTestMail,
    handleSendTestEmailToMyself,
    setShowFormatsModal,
    isSendingMail,
    handleSendDirectEmail,
    resolvedFromSender,
  } = useAdminPanel()

  return (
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
                Domain: <strong className="font-semibold">hatchpen.com</strong> (Verified SPF, DKIM &amp; DMARC)
              </span>
            </div>
            <h2 className="font-serif text-lg font-semibold text-[var(--ink-primary)]">
              High-Deliverability Editorial Mailer
            </h2>
            <p className="text-xs text-[var(--ink-muted)] max-w-2xl leading-relaxed">
              All outgoing emails are signed cryptographically with DKIM and verified with SPF on{' '}
              <code className="font-mono text-emerald-700 dark:text-emerald-300">hatchpen.com</code>. Every dispatch auto-generates dual multipart MIME (HTML + Clean Plain-Text) and includes CAN-SPAM compliant footers so messages land directly in Primary Inboxes rather than Spam or Promotions.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
            <div className="rounded-lg bg-[var(--bg-surface)] border border-emerald-200 dark:border-emerald-900/40 p-2.5 text-center">
              <div className="text-[10px] font-mono text-[var(--ink-muted)]">DKIM &amp; SPF</div>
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
                  Audience &amp; Recipients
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

                {spamAnalysis.warnings.length > 0 && (
                  <div className="space-y-1 pt-1">
                    {spamAnalysis.warnings.map((warn: string, i: number) => (
                      <div key={i} className="flex items-center gap-1.5 text-[11px] font-mono text-amber-600 dark:text-amber-400">
                        <AlertCircle className="h-3 w-3 shrink-0" />
                        <span>{warn}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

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

                <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-mono">
                  <span className="text-[var(--ink-muted)]">Insert:</span>
                  <button
                    type="button"
                    onClick={() => {
                      setMailBody((prev: string) => `${prev.trim()}\n\n[button: Pick up where you left off](https://hatchpen.com/works/pleasure-after-dark)`)
                    }}
                    className="px-2 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-surface)] text-[var(--ink-primary)] cursor-pointer text-[10px]"
                    title="Inserts an email-safe black action button snippet"
                  >
                    + Black Button
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMailBody((prev: string) => `${prev.trim()}\n\n[Continue reading](https://hatchpen.com/works/pleasure-after-dark)`)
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

              <div className="p-6 space-y-4">
                {mailHeadline && (
                  <h3 className="font-serif text-base font-semibold text-neutral-900 leading-snug">
                    {mailHeadline}
                  </h3>
                )}

                <div className="text-xs text-neutral-700 space-y-2.5 leading-relaxed font-sans">
                  {mailBody.trim() ? (
                    mailBody.split(/\n{2,}/).map((p: string, idx: number) => {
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

                <div className="pt-4 border-t border-neutral-100 text-xs text-neutral-600">
                  <div>Warm regards,</div>
                  <div className="font-serif italic font-semibold text-neutral-800">
                    {resolvedFromSender.includes('<') ? resolvedFromSender.split('<')[0].trim() : 'The HatchPen Team'}
                  </div>
                </div>
              </div>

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
  )
}
