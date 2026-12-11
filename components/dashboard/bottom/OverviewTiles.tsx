'use client'

import { type ComponentType, type ReactNode } from 'react'
import Link from 'next/link'
import { FRAME_SURFACE } from '@/lib/dashboard/frame'
import { memberScope, scopeHref, servesPage, useOptionalSiteScope, type SitePage } from '@/lib/scope/SiteScope'
// The leaf module, not the skeletons index: these tiles' loading marks are built when the module loads.
import { SkeletonLine } from '@/components/skeleton/primitives'

// ---------------------------------------------------------------------------
// HOW THE SITE IS DOING: three small overviews under the dashboard's blocks (the new frame's bottom, owner ruling
// R35 of 15-11-2026), in the chart rail's own language: an icon and a name, a state or a change, one figure, a
// line of context, and the page's own marks along the floor. Each is a link to its page, so a press anywhere on a
// tile, on a candle or on a dial, opens the page behind it. This file holds their frame; each tile lives with its
// feature, all three paid in the self-hosted editions (components/dashboard/edition.tsx):
//   Search       clicks from Google against the range before; impressions and position; the daily trace
//                (components/search/SearchOverviewTile.tsx)
//   Uptime       the range's uptime, its state in a dot and a word; the Uptime page's own candles, one a day
//   Performance  the Performance page's own four dials, from the last check on a phone (the page's default)
//
// None of the three counts visitors, so none follows the page's filters: a monitor checks the site, a search
// click is Google's count, a dial is a lab run. A tile for something that is not set up says so in a sentence and
// still opens its page, which is where it is set up. A tile never states a figure it has not been given.
// ---------------------------------------------------------------------------

type Icon = ComponentType<{ className?: string }>

interface TileProps {
  page: SitePage
  siteId: string
  icon: Icon
  label: string
  right?: ReactNode
  /** The figure and its line of context; a tile that is all marks (Performance) has neither. */
  value?: ReactNode
  context?: ReactNode
  floor?: ReactNode
  className?: string
}

/** 164 px: what four of the Performance page's dials need under a tile's name. */
export function Tile({ page, siteId, icon: TileIcon, label, right, value, context, floor, className = '' }: TileProps) {
  const scope = useOptionalSiteScope() ?? memberScope(siteId)
  // A page this reader is not served has no tile: a link must lead somewhere.
  if (!servesPage(scope, page)) return null
  return (
    <Link
      href={scopeHref(scope, page)}
      className={`${FRAME_SURFACE} group relative flex h-full min-h-[164px] min-w-0 flex-col overflow-hidden px-6 pt-5 transition-colors duration-fast ease-apple hover:border-white/[0.16] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-orange ${className}`}
      data-overview-tile={page}
    >
      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2 text-[13px] text-neutral-400 transition-colors duration-fast ease-apple group-hover:text-white">
          <TileIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{label}</span>
        </span>
        {right}
      </div>
      {value !== undefined && <div className="relative z-10 mt-0.5 text-xl font-semibold tabular-nums text-white" data-tile-value="">{value}</div>}
      {context !== undefined && <div className="relative z-10 mt-0.5 truncate text-[11px] text-neutral-500" data-tile-context="">{context}</div>}
      {floor}
    </Link>
  )
}

/** No figure: a dash, never a zero. */
export const dash = <span className="text-neutral-600">—</span>
/** A line that keeps its height while its text is on the way. */
export const blank = ' '
/** The figure on its way (a first load, or a new period or filter, 08-12-2026): the loading mark, never the dash. */
export const loadingValue = <SkeletonLine className="mt-1.5 h-4 w-16" />
/** The figure's line on its way. */
export const loadingContext = <SkeletonLine className="mt-1 h-2.5 w-24 max-w-full" />

export interface TileOwnProps { siteId: string; dateRange: { start: string; end: string }; period?: string }
