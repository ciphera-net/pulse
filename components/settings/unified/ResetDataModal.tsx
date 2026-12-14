'use client'

import { useState } from 'react'
import { Checkbox, toast } from '@ciphera-net/facet'
import { HoldDialog, useUndo } from '@ciphera-net/facet-hold'
import { ArrowCounterClockwise, WarningCircle } from '@phosphor-icons/react'
import { whilePending } from '@/lib/hold/pending'
import { resetSiteData, type ResetModule } from '@/lib/api/sites'
import { KitDialogRow, KitDialogTitle, KitWarningLine } from '@/components/settings/kit/Kit'
import { hasFeature, type Feature } from '@/lib/edition'

/**
 * Reset data, General's dialog (settings overhaul R11, style C: the kit inside the dialog, the list in two groups;
 * copy deck §3.8). "Permanently" was not true of Bunny CDN and Search Console, which Pulse fetches again from the
 * service, so they are their own group (finding 8).
 */
const ALL_MODULES: { id: ResetModule; label: string; caption: string; refetched?: boolean; feature?: Feature }[] = [
  { id: 'analytics', label: 'Visits and events', caption: 'Every pageview, visit and event, and the totals made from them. An import in progress stops.' },
  { id: 'journeys', label: 'Journeys', caption: 'The paths people take from page to page.' },
  { id: 'funnels', label: 'Funnels and event names', caption: 'The funnels and event names themselves, not only their numbers.' },
  { id: 'uptime', label: 'Uptime history', caption: 'Checks, daily uptime and incidents. Your monitor stays.', feature: 'uptime' },
  { id: 'pagespeed', label: 'Performance history', caption: 'Past performance checks. Your check settings stay.', feature: 'performance' },
  { id: 'cdn', label: 'Bunny CDN', caption: "Pulse's copy of your bandwidth data. Pulse fetches it again from Bunny.", refetched: true, feature: 'cdn' },
  { id: 'search_console', label: 'Search Console', caption: "Pulse's copy of your search data. Pulse fetches it again from Google.", refetched: true, feature: 'search' },
]

// * The rows of this edition: uptime, page speed, CDN and Search Console history only where it has them (lib/edition).
const MODULES = ALL_MODULES.filter((module) => !module.feature || hasFeature(module.feature))
// * The connected services' rows (fetched again): none in an edition without them, which then has no group for them and
// * no line about connected services.
const REFETCHED = MODULES.filter((m) => m.refetched)

/**
 * "Visits and events" for a team with Analyst (the barry beta): an analytics reset also deletes the site's Analyst chats,
 * since their answers quote the figures it erases (pulse-backend: barry_turns is on the reset's analyticsDerivedTables).
 * Wording picked 14-11-2026 (option A, Pulse/docs/plans/09-11-2026-barry-ai-analyst-plan.md, Log 14:00).
 */
const ANALYTICS_CAPTION_WITH_ANALYST =
  "Every pageview, visit and event, the totals made from them, and your team's Analyst chats about this site. An import in progress stops."

interface ResetDataModalProps {
  open: boolean
  onClose: () => void
  onReset: () => void
  siteDomain: string
  siteId: string
}

/** The Undo bar's line, past tense, naming what was picked (PUL-28). */
function resetMessage(selected: Set<ResetModule>): string {
  if (selected.size === MODULES.length) return 'All data reset'
  const labels = MODULES.filter((m) => selected.has(m.id)).map((m) => m.label)
  // Two labels joined by "and" would read "Visits and events and Journeys", so more than one is counted.
  if (labels.length === 1) return `${labels[0]} reset`
  return `${labels.length} kinds of data reset`
}

export default function ResetDataModal({ open, onClose, onReset, siteDomain, siteId }: ResetDataModalProps) {
  const [selected, setSelected] = useState<Set<ResetModule>>(new Set())
  const { defer } = useUndo()
  const all = selected.size === MODULES.length
  // * null until the team's betas load: the chats are named only once the team is known to have Analyst.

  const handleClose = () => {
    setSelected(new Set())
    onClose()
  }
  const toggle = (id: ResetModule) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const toggleAll = () => setSelected(all ? new Set() : new Set(MODULES.map((m) => m.id)))

  // Nothing to hide: resetting data does not remove a row from any list, so this goes straight through useUndo()
  // rather than useDeferredRemoval. The failure says its own words (Facet's helper would replace them).
  const handleConfirm = () => {
    if (selected.size === 0) return
    const modules = Array.from(selected)
    defer(whilePending(`reset:${siteId}`, {
      message: resetMessage(selected),
      commit: ({ keepalive }) => resetSiteData(siteId, modules, { keepalive }),
      onCommitted: () => onReset(),
      onError: () => toast.error("Couldn't reset data. Try again."),
    }))
    setSelected(new Set())
  }

  const row = (m: (typeof MODULES)[number]) => (
    <KitDialogRow
      key={m.id}
      label={m.label}
      caption={m.id === 'analytics' ? ANALYTICS_CAPTION_WITH_ANALYST : m.caption}
      control={<Checkbox checked={selected.has(m.id)} onChange={() => toggle(m.id)} aria-label={m.label} />}
    />
  )
  const group = (heading: string, items: typeof MODULES) =>
    items.length === 0 ? null : (
      <div data-dialog-group={heading}>
        <p className="pb-1 pt-4 text-xs font-medium text-muted-foreground">{heading}</p>
        {items.map(row)}
      </div>
    )

  return (
    <HoldDialog
      open={open}
      onOpenChange={(isOpen) => { if (!isOpen) handleClose() }}
      title={<KitDialogTitle icon={<ArrowCounterClockwise weight="bold" />}>Reset data for {siteDomain}?</KitDialogTitle>}
      description={REFETCHED.length > 0 ? 'Pick what to delete. Connected services stay connected.' : 'Pick what to delete.'}
      holdLabel="Hold to reset"
      icon={<ArrowCounterClockwise weight="bold" className="h-4 w-4" aria-hidden="true" />}
      disabled={selected.size === 0}
      onConfirm={handleConfirm}
      className="max-w-[480px]"
    >
      <div data-dialog-style="groups">
        <KitDialogRow
          label="Everything"
          caption={`${selected.size} of ${MODULES.length} picked`}
          control={<Checkbox checked={all} indeterminate={selected.size > 0 && !all} onChange={toggleAll} aria-label="Everything" />}
        />
        {group('Deleted for good', MODULES.filter((m) => !m.refetched))}
        {group('Fetched again', REFETCHED)}
        {/* Kept in the layout while nothing is picked, so the dialog does not jump when the first box is ticked. */}
        <div className={selected.size === 0 ? 'invisible border-t border-border pt-4' : 'border-t border-border pt-4'}>
          <KitWarningLine icon={<WarningCircle weight="fill" />}>After 6 seconds this can&apos;t be undone.</KitWarningLine>
        </div>
      </div>
    </HoldDialog>
  )
}
