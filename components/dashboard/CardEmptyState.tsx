'use client'

import type { ComponentProps, ReactNode } from 'react'
import { Layout } from '@phosphor-icons/react'
import { EmptyState } from '@/components/ui/EmptyState'
import { Ghost, SkeletonNote, type Note } from '@/components/ui/SkeletonNote'
import { GhostPlot, GhostRows } from '@/components/ui/ghost'
import { DASHBOARD_REALTIME_MINUTES, REALTIME_EMPTY_LINE } from '@/lib/dashboard/realtimeRange'
import { useEmptyFacts } from '@/lib/dashboard/emptyFacts'
import { useCan } from '@/lib/auth/permissions'
import { canWrite, useOptionalSiteScope } from '@/lib/scope/SiteScope'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
// A dashboard block's empty state: what is TRUE about why it is empty (owner rulings R11, R21 to R23, 14-11-2026).
//
// A block used to say one thing whatever the reason, and six of them offered an orange "Install tracking script"
// button on sites whose script had reported for months. The page knows why a block is empty (lib/dashboard/
// emptyFacts.tsx), so this component says one of:
//
//   live        Realtime. Nobody on the site in the last five minutes: the one line of 25-09-2026, said when the
//               live counter is known to be at zero. With somebody on the site a block can still have none of
//               its own kind, and says exactly that: "No outbound clicks in the last 5 minutes." (R25).
//   off         The kind is switched off for the site (Outbound links): said so, with the way to the setting.
//   fresh       No visit has ever arrived: "No visitors yet" and what THIS block will show. The banner above the
//               chart asks for the install; no block repeats it.
//   filtered    A filter is on and nothing matches: change it or clear it.
//   range       The site has visits and this range has none of the kind: the block's own heading, and a longer
//               range to try where there is one.
//
// At most ONE action, and only where there is something to do: clear the filter, open the setting, or read how to send
// what the block counts (Events, Campaigns). EmptyState draws it in the app's bordered button (ruling R57 of
// 16-11-2026: one empty state format across Pulse).
//
// In a public view (the demo, a share link) the reader is not the site's owner: a block says its heading and
// nothing else, with no way into settings (PUL-34). A filter the reader set themselves is the one exception: the
// demo lets a visitor filter, so it lets them clear it.
//
// It is decided HERE, from the ambient scope and facts, so a block added later cannot get it wrong. Before a site's
// first visit `fresh` comes before `live`: realtime says what the rest of the dashboard says.
// ---------------------------------------------------------------------------

/** Where the tracking options live. The settings page reads which site from `pulse_active_site`, as the banner's link does. */
const SITE_SETTINGS = '/settings/site/general'

export const EMPTY_FRESH_TITLE = 'No visitors yet'
export const EMPTY_FILTER_TITLE = 'Nothing matches this filter'
export const EMPTY_FILTER_LINE = 'Change the filter or clear it to see this block again.'
export const EMPTY_FILTER_ACTION = 'Clear filter'
export const EMPTY_RANGE_LINE = 'Try a longer range.'
export const EMPTY_OFF_ACTION = 'Open site settings'
/** The Pages page under a filter that matches nothing (look E1, the round's E1 note for it). */
export const EMPTY_FILTER_PAGES_LINE = 'Change the filter or clear it to see your pages again.'
/** The whole dashboard under a filter that matches nothing (look E1). */
export const EMPTY_FILTER_DASHBOARD_LINE = 'Change the filter or clear it to see your dashboard again.'
/** The whole dashboard in realtime with nobody on the site (look E1): no action, the orb is the way out. */
export const NOBODY_NOW_TITLE = 'Nobody on the site right now'
export const NOBODY_NOW_LINE = 'Visitors show here the moment they arrive.'

/** A block's empty skeleton: its rows (a list), or its plot (the chart). */
export type BlockShape = 'rows' | 'chart'

/**
 * An empty block, in the look the page asks for (EmptyFacts.look). `today`: Pulse's one empty state, as every block
 * has drawn it. With the setup flow's beta (look E1, components/ui/SkeletonNote): `note`, the block's own skeleton
 * (six ghost rows, or the chart's plot) with the same words on a small glass note in its middle, the block's frame,
 * tabs and heads around it untouched; `ghost`, the skeleton alone, while one note speaks for the whole page.
 * `cells` are the classes of the block's number columns, so the rows' bars stand under its heads.
 */
export function BlockEmpty({
  icon,
  title,
  description,
  action,
  shape = 'rows',
  cells = BLOCK_CELLS,
  className,
}: Pick<ComponentProps<typeof EmptyState>, 'icon' | 'title' | 'description' | 'action'> & {
  shape?: BlockShape
  cells?: readonly string[]
  /** Today's look only: the state's own box. */
  className?: string
}) {
  const { look = 'today' } = useEmptyFacts()
  if (look === 'today') return <EmptyState icon={icon} title={title} description={description} action={action} className={className} />
  const box = shape === 'chart' ? 'h-full min-h-72 w-full self-stretch' : 'h-full'
  const skeleton = shape === 'chart' ? <GhostPlot className="min-h-72" /> : <GhostRows rows={6} cells={cells} />
  if (look === 'ghost') return <Ghost className={box}>{skeleton}</Ghost>
  return (
    <SkeletonNote centre="block" className={box} note={{ icon, title, description, action }}>
      {skeleton}
    </SkeletonNote>
  )
}

/**
 * The page's blocks, under the page's one note when the whole page has nothing to show (EmptyFacts.pageNote): drawn
 * as its skeleton, the note in the middle of the part the window shows. Otherwise the blocks as they are.
 */
export function DashboardEmptyNote({ children }: { children: ReactNode }) {
  const { pageNote } = useEmptyFacts()
  return pageNote ? <SkeletonNote note={pageNote}>{children}</SkeletonNote> : <>{children}</>
}

/** A block's one number column (Visitors), at the row's end. */
const BLOCK_CELLS: readonly string[] = ['w-10 inline-flex']

/**
 * The dashboard's one note, when the whole page has nothing to show (look E1, with the setup flow's beta): under a
 * filter that matches nothing ("Clear filter" where the reader can filter), or in realtime with nobody on the site (no
 * action: the orb is the way out). The page is then drawn as a skeleton under it (EmptyFacts.look `ghost`). `null`
 * when the page is drawn block by block, each empty block with its own note. `nothing`: the page's answer counted no
 * visitor and no pageview. Pure.
 */
export function wholeDashboardNote({ filtered, nothing, live, nobodyLive, clearFilters }: {
  filtered: boolean
  nothing: boolean
  live: boolean
  nobodyLive: boolean
  clearFilters?: () => void
}): Note | null {
  if (filtered && nothing) {
    return {
      icon: <Layout />,
      title: EMPTY_FILTER_TITLE,
      description: EMPTY_FILTER_DASHBOARD_LINE,
      action: clearFilters ? { label: EMPTY_FILTER_ACTION, onClick: clearFilters } : undefined,
    }
  }
  if (live && nobodyLive) return { icon: <Layout />, title: NOBODY_NOW_TITLE, description: NOBODY_NOW_LINE }
  return null
}

/**
 * Whether a block says "No visitors yet": the site has never had a visit (the dashboard's facts), and the reader is
 * the team's (a public reader gets a block's heading alone). For a block that draws its own empty state (the heat
 * map, the conversion block), so it reads the fact as every block here does.
 */
export function useNeverVisitedBlock(): boolean {
  const scope = useOptionalSiteScope()
  const facts = useEmptyFacts()
  return facts.neverVisited && !(scope && !canWrite(scope))
}

/** The heading of a block whose range has none of its kind: "No visits in this range". */
export const emptyRangeTitle = (kind: string) => `No ${kind} in this range`
/** Realtime's heading for a block with none of its kind while somebody may be on the site. */
export const emptyLiveTitle = (kind: string) => `No ${kind} in the last ${DASHBOARD_REALTIME_MINUTES} minutes.`

interface CardEmptyStateProps {
  icon?: ReactNode
  /**
   * What the block counts, as its headings name it: "visits", "page views", "outbound clicks", "events". Both
   * headings are made from it HERE, "No visits in this range" and realtime's "No visits in the last 5 minutes.",
   * so the two cannot drift apart.
   */
  kind: string
  /** Said under "No visitors yet" on a site that has never had a visit: what this block will show. */
  fresh: string
  /**
   * One docs link, for a block that stays empty until the customer does something (Events, Campaigns).
   * `whenFresh` keeps it on a site with no visits yet too (Events: sending events is set up beside the script).
   */
  docs?: { label: string; href: string; whenFresh?: boolean }
  /** The kind is switched off for this site: said in place of everything else. */
  off?: { title: string; description: string } | null
  /** Realtime mode: the one realtime line, or the block's own while somebody is on the site. */
  live?: boolean
  /** Look E1 only (BlockEmpty): the block's skeleton, rows or the chart's plot, and its number columns' classes. */
  shape?: BlockShape
  cells?: readonly string[]
  className?: string
}

export default function CardEmptyState({ icon, kind, fresh, docs, off, live = false, shape, cells, className }: CardEmptyStateProps) {
  const scope = useOptionalSiteScope()
  const facts = useEmptyFacts()
  const canEdit = useCan('sites.edit')
  // One block size: the state fills the block's body and sits in its middle. With the old 48 px of padding above
  // and under it, an empty block was taller than a block of seven rows.
  const box = cn('h-full py-6', className)

  const reader = Boolean(scope && !canWrite(scope))
  // A site that has never had a visit is said to be one in realtime too: the never-visited rule runs before the live
  // one, so pressing the orb does not trade "No visitors yet" for "Nobody on the site" (round of 07-12-2026, section
  // 3). Realtime then draws the block as it is drawn outside it.
  const neverVisited = useNeverVisitedBlock()

  // "Nobody on the site" is a claim about the whole site, so it is made only on a live count that is known and at
  // zero. Otherwise the block says what it has none of, which is true whoever is on the site, and true while the
  // count has not arrived.
  if (live && !neverVisited) return <BlockEmpty shape={shape} cells={cells} icon={icon} title={facts.nobodyLive ? REALTIME_EMPTY_LINE : emptyLiveTitle(kind)} className={box} />

  const title = emptyRangeTitle(kind)

  const filtered = facts.filtered

  if (off && !reader) {
    const siteId = scope?.siteId
    return (
      <BlockEmpty
        shape={shape}
        cells={cells}
        icon={icon}
        title={off.title}
        description={off.description}
        action={canEdit ? {
          label: EMPTY_OFF_ACTION,
          href: SITE_SETTINGS,
          onClick: siteId ? () => sessionStorage.setItem('pulse_active_site', siteId) : undefined,
        } : undefined}
        className={box}
      />
    )
  }

  if (neverVisited) {
    return (
      <BlockEmpty
        shape={shape}
        cells={cells}
        icon={icon}
        title={EMPTY_FRESH_TITLE}
        description={fresh}
        action={docs?.whenFresh ? { label: docs.label, href: docs.href, external: true } : undefined}
        className={box}
      />
    )
  }

  if (filtered) {
    return (
      <BlockEmpty
        shape={shape}
        cells={cells}
        icon={icon}
        title={EMPTY_FILTER_TITLE}
        description={EMPTY_FILTER_LINE}
        action={facts.clearFilters ? { label: EMPTY_FILTER_ACTION, onClick: facts.clearFilters } : undefined}
        className={box}
      />
    )
  }

  // A public reader: the heading alone.
  if (reader) return <BlockEmpty shape={shape} cells={cells} icon={icon} title={title} className={box} />

  return (
    <BlockEmpty
      shape={shape}
      cells={cells}
      icon={icon}
      title={title}
      description={facts.canWiden ? EMPTY_RANGE_LINE : undefined}
      action={docs ? { label: docs.label, href: docs.href, external: true } : undefined}
      className={box}
    />
  )
}
