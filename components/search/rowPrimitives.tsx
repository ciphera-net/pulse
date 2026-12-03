'use client'

import * as React from 'react'
import { Monitor, DeviceMobile, DeviceTablet } from '@phosphor-icons/react'
import { CountryFlag as CdnFlag } from '@/components/ui/CountryFlag'
import { cn } from '@/lib/utils'
import { formatCompactNumber } from '@/lib/utils/format'
import { CompactNumber } from '@/components/ui/compact-number'
import { alpha3ToAlpha2 } from '@/lib/utils/countryCodes'
import { SkeletonLine } from '@/components/skeletons'
import { ErrorCard } from '@/components/ui/ErrorCard'
import { TermInfoTip } from '@/components/dashboard/MetricInfoTip'
import { canWrite, useOptionalSiteScope } from '@/lib/scope/SiteScope'
import { CardPager } from '@/components/dashboard/CardPager'

// ---------------------------------------------------------------------------
// The one row grammar for the Search views. A card, sentence-case column
// headers, h-9 rows with a proportional orange bar behind the label and a
// fixed-width tabular metric block on the right (Clicks, Impressions, Click rate,
// Position) that headers and rows share so columns always line up. Impressions
// and Click rate fold away below sm to keep the label legible on narrow screens.
// Every figure is a plain grey number, as the dashboard's rows draw theirs
// (03-12-2026, R169: the position was a coloured chip, orange on the first page).
// ---------------------------------------------------------------------------

// Shared column widths — identical class strings in the header and every row.
const W = {
  clicks: 'w-14 sm:w-20',
  impressions: 'sm:w-24',
  // Wide enough for its name, "Click rate", the figures' own word for it (R139, 03-12-2026; it said CTR).
  ctr: 'sm:w-20',
  position: 'w-14',
} as const

export const formatCTR = (ctr: number) => `${(ctr * 100).toFixed(1)}%`

/** A position, to one decimal, as the figure at the top writes it. */
export const formatPosition = (position: number) => position.toFixed(1)

// Protocol + trailing slash stripped for a cleaner page URL; full URL goes in title.
export const stripProtocol = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '')

// ─── Bar behind the label ────────────────────────────────────────

export function RowBar({ share }: { share: number }) {
  if (!(share > 0)) return null
  // A <span> (phrasing content) so it's valid inside the row <button>; absolute
  // positioning blockifies it, so width still applies.
  return (
    <span
      aria-hidden="true"
      className="absolute bottom-0.5 left-0 top-0.5 rounded-none bg-brand-orange/10 transition-[width] duration-base ease-apple"
      style={{ width: `${Math.min(1, share) * 100}%` }}
    />
  )
}

// ─── Metric block (Clicks / Impressions / CTR / Position) ────────

interface StandardMetricsProps {
  clicks: number
  impressions: number
  ctr: number
  // * null = position unknown for this row (e.g. Days rows before the daily
  // * backfill lands) — rendered as an em dash, never a fabricated number.
  position: number | null
}

export function StandardMetrics({ clicks, impressions, ctr, position }: StandardMetricsProps) {
  // <span> wrapper (phrasing content) — the expandable rows render this inside a
  // <button>, where a <div> would be invalid.
  return (
    <span className="relative ml-3 flex shrink-0 items-center gap-3 text-sm tabular-nums">
      <CompactNumber value={clicks} className={cn(W.clicks, 'text-right text-neutral-300')} />
      <CompactNumber value={impressions} className={cn('hidden sm:inline-block', W.impressions, 'text-right text-neutral-400')} />
      <span className={cn('hidden sm:inline-block', W.ctr, 'text-right text-neutral-400')}>{formatCTR(ctr)}</span>
      {position == null ? (
        <span className={cn(W.position, 'text-right text-neutral-600')}>&mdash;</span>
      ) : (
        <span className={cn(W.position, 'text-right text-neutral-400')}>{formatPosition(position)}</span>
      )}
    </span>
  )
}

// ─── Column sorting (client-side, over the fetched rows) ─────────

// Pure sort logic lives in tableSort.ts; re-exported here so every view keeps
// one import site for the table grammar.
export { parseSort, serializeSort, sortRows, barShares, SORT_FETCH, type SortCol, type SortState } from './tableSort'
import { SORT_FETCH, type SortCol, type SortState } from './tableSort'

// * Footnote shown when a sort is active but the period holds more rows than
// * the API returns in one page — the sort is honest about its horizon.
export function SortHorizonNote({ total, label }: { total: number; label: string }) {
  if (total <= SORT_FETCH) return null
  return (
    <p className="border-t border-border px-3 py-2 text-xs text-neutral-500">
      Sorted across the {SORT_FETCH} {label} with the most clicks. Narrow the range to reach the rest.
    </p>
  )
}

function HeaderCell({
  col,
  label,
  width,
  hideBelowSm,
  sort,
  onSort,
}: {
  col: SortCol
  label: string
  width: string
  hideBelowSm?: boolean
  sort?: SortState | null
  onSort?: (col: SortCol) => void
}) {
  const base = cn(hideBelowSm && 'hidden sm:inline-block', width, 'text-right')
  if (!onSort) return <span className={base}>{label}</span>
  const active = sort?.col === col
  return (
    <button
      type="button"
      onClick={() => onSort(col)}
      aria-sort={active ? (sort?.dir === 'asc' ? 'ascending' : 'descending') : undefined}
      className={cn(
        base,
        'rounded-none transition-colors duration-fast ease-apple hover:text-neutral-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange',
        active && 'text-neutral-200',
      )}
    >
      {label}
      {active && <span aria-hidden="true"> {sort?.dir === 'asc' ? '↑' : '↓'}</span>}
    </button>
  )
}

export function StandardHeader({
  label,
  sort,
  onSort,
  term,
}: {
  label: string
  sort?: SortState | null
  onSort?: (col: SortCol) => void
  // Which registry entry explains this VIEW's rows — shared across the
  // sibling views that read the same source (Queries/Pages/Countries/Devices
  // all undercount the same way; Days reads a different sync entirely), so
  // only one view's header ever carries it, never two disagreeing ones.
  term?: string
}) {
  return (
    <div className="flex h-8 items-center border-b border-border px-3 text-xs text-neutral-500">
      <span className="flex min-w-0 flex-1 items-center gap-1">
        {label}
        {term && <TermInfoTip term={term} />}
      </span>
      <div className="ml-3 flex shrink-0 items-center gap-3">
        <HeaderCell col="clicks" label="Clicks" width={W.clicks} sort={sort} onSort={onSort} />
        <HeaderCell col="impressions" label="Impressions" width={W.impressions} hideBelowSm sort={sort} onSort={onSort} />
        <HeaderCell col="ctr" label="Click rate" width={W.ctr} hideBelowSm sort={sort} onSort={onSort} />
        <HeaderCell col="position" label="Position" width={W.position} sort={sort} onSort={onSort} />
      </div>
    </div>
  )
}

// A contributing sub-row inside an expanded panel — same columns, no bar.
export function SubRow({ label, title, clicks, impressions, ctr, position }: { label: string; title?: string } & StandardMetricsProps) {
  return (
    <div className="flex h-8 items-center">
      <span className="min-w-0 flex-1 truncate text-sm text-neutral-300" title={title}>{label}</span>
      <StandardMetrics clicks={clicks} impressions={impressions} ctr={ctr} position={position} />
    </div>
  )
}

// ─── Country flag + device glyph ─────────────────────────────────

export function CountryFlag({ alpha3 }: { alpha3: string }) {
  return (
    <CdnFlag
      code={alpha3ToAlpha2(alpha3)}
      className="h-3.5 w-5 shrink-0 rounded-none"
      fallback={<span className="h-3.5 w-5 shrink-0 rounded-none bg-neutral-800" aria-hidden="true" />}
    />
  )
}

export function deviceIcon(device: string) {
  switch (device.toUpperCase()) {
    case 'MOBILE': return DeviceMobile
    case 'TABLET': return DeviceTablet
    default: return Monitor
  }
}

// ─── Pagination ──────────────────────────────────────────────────

/**
 * The dashboard's pager under a list (R116: every Pulse list pages with CardPager), in place of the Previous and Next
 * buttons this page had (03-12-2026). `page` is the address's 0-based page; the pager counts from 1.
 */
export function Pagination({ page, pageSize, total, onPage, label }: { page: number; pageSize: number; total: number; onPage: (p: number) => void; label: string }) {
  if (total <= pageSize) return null
  return (
    <div className="border-t border-border pb-2.5">
      <CardPager page={page + 1} pageCount={Math.ceil(total / pageSize)} onPageChange={(p) => onPage(p - 1)} label={label} />
    </div>
  )
}

// ─── First-load skeleton rows ────────────────────────────────────

export function ViewSkeleton({ rows = 10 }: { rows?: number }) {
  return (
    <div className="p-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex h-9 items-center">
          <SkeletonLine className="h-4 w-1/3" />
          <div className="ml-auto flex items-center gap-3">
            <SkeletonLine className="h-4 w-12" />
            <SkeletonLine className="hidden h-4 w-16 sm:block" />
            <SkeletonLine className="hidden h-4 w-10 sm:block" />
            <SkeletonLine className="h-4 w-10" />
          </div>
        </div>
      ))}
    </div>
  )
}

/**
 * A page number past the list's end (an old link, a list a sync made shorter) goes to the list's last page. It said
 * "No queries in this period" there, with no pager to go back by (03-12-2026, S-F7).
 */
export function useClampPage(page: number, pageSize: number, total: number, ready: boolean, setPage: (p: number) => void) {
  React.useEffect(() => {
    if (!ready || page === 0) return
    const last = Math.max(0, Math.ceil(total / pageSize) - 1)
    if (page > last) setPage(last)
  }, [ready, page, pageSize, total, setPage])
}

// ─── Stateful card body (skeleton / error / empty / rows) ────────

// Shared by every view: first-load skeleton (only when isLoading && !data, so
// keepPreviousData never flashes), an explicit ErrorCard + Retry (no fake-empty
// on failure), a settled EmptyState, otherwise the rows and optional footer.
export function ViewBody({
  isLoading,
  hasData,
  error,
  isEmpty,
  emptyNode,
  footer,
  onRetry,
  children,
}: {
  isLoading: boolean
  hasData: boolean
  error: unknown
  isEmpty: boolean
  emptyNode: React.ReactNode
  footer?: React.ReactNode
  onRetry: () => void
  children: React.ReactNode
}) {
  // * The reassurance is for members, whose data it is. A public visitor (/demo) has none
  // * of their own to be told is safe; outside any scope the member copy stands.
  const scope = useOptionalSiteScope()
  const memberCopy = !scope || canWrite(scope)
  if (isLoading && !hasData) return <ViewSkeleton />
  if (error) {
    return (
      <ErrorCard
        title="Couldn't load this view"
        description={
          memberCopy
            ? 'The Search Console request failed for this period. Your data is safe. Only loading it failed.'
            : 'The Search Console request failed for this period.'
        }
        onRetry={onRetry}
        className="py-10"
      />
    )
  }
  if (isEmpty) return <>{emptyNode}</>
  return (
    <>
      {children}
      {footer}
    </>
  )
}
