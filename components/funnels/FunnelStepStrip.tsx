'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { motion } from 'framer-motion'
import { ArrowRight, CircleNotch, FileText, House } from '@phosphor-icons/react'
import type { FunnelBreakdownEntry, FunnelStepStats } from '@/lib/api/funnels'
import { useFunnelBreakdown } from '@/lib/swr/dashboard'
import { getFilterValueIcon } from '@/lib/utils/icons'
import { groupSameRows } from '@/lib/dashboard/sameRows'
import { dimensionValueName } from '@/lib/dimensions/valueName'
import { EVENT_KIND, type DimensionFilter } from '@/lib/filters'
import { CompactNumber } from '@/components/ui/compact-number'
import Select from '@/components/ui/select'
import { ErrorCard } from '@/components/ui/ErrorCard'
import { TermInfoTip } from '@/components/dashboard/MetricInfoTip'
import { DURATION_BASE, EASE_APPLE } from '@/lib/motion'
import { scopeHref, useSiteScope } from '@/lib/scope/SiteScope'
import { formatFunnelPct } from './FunnelColumns'

// ---------------------------------------------------------------------------
// The two panes under the funnel columns (31-08 overhaul):
//
//   Drop-off — WHERE the selected step's drop-offs went. The header NAMES the
//              step it describes (the old generic header forced a mental
//              cross-reference to a 40%-opacity ring 500px above), and the
//              page defaults selection to the biggest drop-off step.
//   Breakdown — FUNNEL-scoped: each segment's end-to-end conversion (entered →
//              completed). It used to follow the selected step, which made the
//              default view a tautology — "conversion to step 1" is 100% by
//              definition, and prod rendered "desktop · 100% conv" beside a 4%
//              funnel. All backend-valid dimensions are offered. Its rows are
//              named as every page names them (lib/dimensions/valueName), and a
//              press filters the page by a row, as the dashboard's blocks do.
//
// Panes height-morph on step change, loading follows the 150ms rule inside
// stable-height boxes, and empties only render on settled fetches.
// ---------------------------------------------------------------------------

// * Every key the backend's ValidDimension accepts (dimensionToColumn +
// * channel) — owner decision 30-08-2026: offer all of them, not a curated 7.
const DIMENSIONS = [
  { value: 'device', label: 'Device' },
  { value: 'browser', label: 'Browser' },
  { value: 'os', label: 'OS' },
  { value: 'country', label: 'Country' },
  { value: 'region', label: 'Region' },
  { value: 'city', label: 'City' },
  { value: 'language', label: 'Language' },
  { value: 'timezone', label: 'Timezone' },
  { value: 'screen_resolution', label: 'Screen size' },
  { value: 'referrer', label: 'Referrer' },
  { value: 'channel', label: 'Channel' },
  { value: 'page', label: 'Entry page' },
  { value: 'event_name', label: 'Entry event' },
  { value: 'utm_source', label: 'UTM source' },
  { value: 'utm_medium', label: 'UTM medium' },
  { value: 'utm_campaign', label: 'UTM campaign' },
  { value: 'utm_term', label: 'UTM term' },
  { value: 'utm_content', label: 'UTM content' },
]

/**
 * The filter a press on a breakdown row adds, by the breakdown's dimension (the dashboard's own: Technology and
 * Locations filter these keys, the Events block an event by `event`). Only values every event of a visit carries are
 * here: the funnel tests a dimension filter on each event, so a filter on a value only a visit's first event carries
 * (its referrer, channel, campaign or entry page) would leave the visit's later steps out, and the filtered funnel would
 * not count the row's visits. An event filter keeps whole visitors, so the entry event filters too. A dimension not
 * here is a plain row.
 */
const PRESS_FILTER: Record<string, string> = {
  device: 'device',
  browser: 'browser',
  os: 'os',
  screen_resolution: 'screen_resolution',
  country: 'country',
  region: 'region',
  city: 'city',
  language: 'language',
  timezone: 'timezone',
  event_name: EVENT_KIND,
}

/** The breakdown's label for a visit with no value (the server's own, for a NULL): no stored value to filter by. */
const NO_VALUE = '(unknown)'

/** Whether a stored value can be a filter's: never the empty value or the no-value label, nor a pageview as an event. */
function filterable(filterDimension: string, value: string): boolean {
  if (value === '' || value === NO_VALUE) return false
  // The server refuses a pageview as an event filter: every visitor has one.
  return !(filterDimension === EVENT_KIND && value === 'pageview')
}

/** One row of the breakdown: a segment as it is drawn, and every stored value it stands for. */
export interface BreakdownRow {
  /** What the row reads (lib/dimensions/valueName). */
  name: string
  /** The stored value the row is drawn from: of a merged row, its part with the most visitors. */
  value: string
  /** Every stored value the row stands for, the most visitors first: what a press filters by. */
  values: string[]
  visitors: number | null
  entrants: number
  conversion: number | null
}

/**
 * The breakdown's entries as rows, each named as every page names its value. Stored values that read the same
 * (`mobile` beside `Mobile`) are one row (a list never draws the same row twice): each visit is counted under one value,
 * so the parts add up, and the conversion is the merged row's own completions over its own entrants. With nothing to
 * merge, the rows keep the server's order.
 */
export function breakdownRows(dimension: string, entries: readonly FunnelBreakdownEntry[]): BreakdownRow[] {
  const nameOf = (value: string) => dimensionValueName(dimension, value)
  const groups = groupSameRows(entries, (entry) => nameOf(entry.value))
  const rows = groups.map((parts): BreakdownRow => {
    const ordered = [...parts].sort((a, b) => (b.visitors ?? 0) - (a.visitors ?? 0) || b.entrants - a.entrants)
    const lead = ordered[0]
    if (parts.length === 1) return { name: nameOf(lead.value), value: lead.value, values: [lead.value], visitors: lead.visitors, entrants: lead.entrants, conversion: lead.conversion }
    const measured = parts.filter((part) => part.visitors != null)
    const visitors = measured.length > 0 ? measured.reduce((sum, part) => sum + (part.visitors ?? 0), 0) : null
    const entrants = parts.reduce((sum, part) => sum + part.entrants, 0)
    return {
      name: nameOf(lead.value),
      value: lead.value,
      values: ordered.map((part) => part.value),
      visitors,
      entrants,
      conversion: visitors != null && entrants > 0 ? (visitors / entrants) * 100 : null,
    }
  })
  if (groups.length === entries.length) return rows
  return rows.sort((a, b) => (b.visitors ?? 0) - (a.visitors ?? 0) || b.entrants - a.entrants)
}

interface FunnelStepStripProps {
  siteId: string
  funnelId: string
  steps: FunnelStepStats[]
  /** 1-based selected step (matches ?step=) — scopes the Drop-off pane only. */
  selectedStep: number
  dateRange: { start: string; end: string }
  filters?: string
  /** Bumped after an edit so both panes refetch immediately (their SWR keys
   *  otherwise only carry ids and range — a step change would go stale for a
   *  poll cycle). */
  editEpoch?: number
  /** Sent instead of the dates when the SERVER resolves the view (All time). */
  apiPeriod?: string
  /** Adds a filter to the page: a press on a breakdown row. Absent, the rows are not pressable. */
  onFilter?: (filter: DimensionFilter) => void
}

function pathGlyph(path: string) {
  const cls = 'h-4 w-4 shrink-0 text-neutral-500'
  if (path === '/') return <House className={cls} />
  return <FileText className={cls} />
}

/** 150 ms-delayed spinner for stable-height loading boxes. */
function DelayedSpinner() {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setVisible(true), 150)
    return () => clearTimeout(t)
  }, [])
  if (!visible) return null
  return (
    <div className="flex h-full min-h-[160px] items-center justify-center">
      <CircleNotch className="h-5 w-5 animate-spin text-neutral-500" />
    </div>
  )
}

/** Animates its height to the measured content height on change. */
function HeightMorph({ children }: { children: React.ReactNode }) {
  const innerRef = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState<number | 'auto'>('auto')
  useLayoutEffect(() => {
    const el = innerRef.current
    if (!el) return
    const observer = new ResizeObserver(() => setHeight(el.offsetHeight))
    observer.observe(el)
    setHeight(el.offsetHeight)
    return () => observer.disconnect()
  }, [])
  return (
    <motion.div
      initial={false}
      animate={{ height }}
      transition={{ duration: DURATION_BASE, ease: EASE_APPLE }}
      className="overflow-hidden"
    >
      <div ref={innerRef}>{children}</div>
    </motion.div>
  )
}

function BarRow({
  icon,
  label,
  count,
  pct,
  trailing,
  onPress,
}: {
  icon: React.ReactNode
  label: string
  count: number | null
  pct: number
  trailing?: string
  /** A row that filters the page: a button with the dashboard rows' hover band, pointer and focus ring. */
  onPress?: () => void
}) {
  const Row = onPress ? 'button' : 'div'
  return (
    <Row
      {...(onPress ? { type: 'button' as const, onClick: onPress } : {})}
      className={`relative flex h-9 items-center gap-2.5 overflow-hidden rounded-none px-2.5${onPress ? ' interactive-row w-full cursor-pointer text-left' : ''}`}
    >
      <div
        className="absolute bottom-0.5 left-0 top-0.5 rounded-none bg-brand-orange/10"
        style={{ width: `${pct}%` }}
      />
      <span className="relative shrink-0">{icon}</span>
      <span className="relative min-w-0 flex-1 truncate text-sm text-neutral-200" title={label}>
        {label}
      </span>
      {trailing && (
        <span className="relative shrink-0 text-xs tabular-nums text-neutral-500">{trailing}</span>
      )}
      <CompactNumber value={count} className="relative shrink-0 text-sm font-semibold text-neutral-400" />
    </Row>
  )
}

export function FunnelStepStrip({
  siteId,
  funnelId,
  steps,
  selectedStep,
  dateRange,
  filters,
  editEpoch,
  apiPeriod,
  onFilter,
}: FunnelStepStripProps) {
  const [dimension, setDimension] = useState('device')
  const step = steps[selectedStep - 1]
  // * The link below goes to the Journeys page of the scope this funnel is drawn in, and only
  // * when that scope shares it: a link to a page the site's owner did not share would land on
  // * "not available".
  const scope = useSiteScope()
  const journeysShared = scope.pages.includes('journeys')
  // * Breakdown target is ALWAYS the final step: entered → completed per
  // * segment, end to end. (0-based on the wire.)
  const {
    data: breakdown,
    error: breakdownError,
    isLoading: breakdownLoading,
    mutate: retryBreakdown,
  } = useFunnelBreakdown(
    siteId,
    funnelId,
    steps.length - 1,
    dimension,
    dateRange.start,
    dateRange.end,
    filters,
    editEpoch,
    apiPeriod,
  )

  if (!step) return null

  const exits = step.exit_pages ?? []
  const maxExit = exits.length > 0 ? exits[0].visitors : 0
  // How many reached this step but not the next — the population whose exit
  // pages the backend looks up. Zero means there was nothing to look for,
  // which is not the same as looking and finding nothing.
  const dropped = Math.max(0, step.visitors - (steps[selectedStep]?.visitors ?? 0))
  const rows = breakdownRows(dimension, breakdown?.entries ?? [])
  const maxEntry = rows.reduce((m, e) => Math.max(m, e.visitors ?? 0), 0)
  const dimensionLabel = DIMENSIONS.find((d) => d.value === dimension)?.label ?? dimension
  const isFinalStep = selectedStep === steps.length
  const filterDimension = PRESS_FILTER[dimension]
  // A row filters by every stored value it stands for, as the dashboard's merged rows do.
  const pressOf = (row: BreakdownRow) =>
    onFilter && filterDimension && row.values.every((value) => filterable(filterDimension, value))
      ? () => onFilter({ dimension: filterDimension, operator: 'is', values: row.values })
      : undefined
  // An event step is named as the Events block names its event; a page is its path.
  const isEventStep = step.step.category === 'event'
  const stepTarget = isEventStep ? dimensionValueName('event_name', step.step.value) : step.step.value

  return (
    <div className="grid gap-3 md:grid-cols-2">
      {/* Drop-off pane — scoped to the selected step, and it says so */}
      <div className="rounded-none border border-border bg-card p-4">
        <div className="mb-3 flex h-10 items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-1 text-xs text-neutral-500">
            <span className="truncate">
              Drop-off · after step {selectedStep} ·{' '}
              <span className={`${isEventStep ? '' : 'font-mono '}text-neutral-400`} title={step.step.value}>
                {stepTarget}
              </span>
            </span>
            <TermInfoTip term="funnel_exit_pages" />
          </span>
          {journeysShared && step.step.category !== 'event' && step.step.type === 'exact' && (
            <Link
              href={scopeHref(scope, 'journeys', `?entry=${encodeURIComponent(step.step.value)}`)}
              className="inline-flex shrink-0 items-center gap-1 text-xs text-neutral-500 transition-colors duration-fast ease-apple hover:text-neutral-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
            >
              View journeys from here
              <ArrowRight className="h-3 w-3" />
            </Link>
          )}
        </div>
        <HeightMorph>
          {isFinalStep ? (
            // The final step has no onward drop-off — the backend never
            // queries exit pages for it, so the generic "no data" line would
            // present a non-measurement as an empty measurement (F3).
            <p className="px-2.5 pb-2 text-sm text-neutral-500">
              Final step — completions end here, so there is no drop-off to follow.
            </p>
          ) : dropped === 0 ? (
            // Nobody dropped off this step, so there was nothing to follow —
            // also a non-measurement, and distinct from "we looked and found
            // nothing" (same F3 rule as the final step above).
            <p className="px-2.5 pb-2 text-sm text-neutral-500">
              Everyone who reached this step continued, so there is no drop-off to follow.
            </p>
          ) : exits.length > 0 ? (
            <div className="space-y-0.5 pb-1">
              {exits.map((ep) => (
                <BarRow
                  key={ep.path}
                  icon={pathGlyph(ep.path)}
                  label={ep.path}
                  count={ep.visitors}
                  pct={maxExit > 0 ? (ep.visitors / maxExit) * 100 : 0}
                />
              ))}
            </div>
          ) : (
            <p className="px-2.5 pb-2 text-sm text-neutral-500">
              No exit page data for this step in this period.
            </p>
          )}
        </HeightMorph>
      </div>

      {/* Breakdown pane — funnel-scoped conversion per segment */}
      <div className="rounded-none border border-border bg-card p-4">
        <div className="mb-3 flex h-10 items-center justify-between gap-3">
          <span className="flex items-center gap-1 text-xs text-neutral-500">
            Breakdown · funnel conversion
          </span>
          <Select
            variant="input"
            className="w-40"
            value={dimension}
            onChange={setDimension}
            options={DIMENSIONS}
          />
        </div>
        <HeightMorph>
          {breakdownError ? (
            <ErrorCard
              title="Couldn't load the breakdown"
              onRetry={() => { void retryBreakdown() }}
              className="py-8"
            />
          ) : breakdownLoading && !breakdown ? (
            <DelayedSpinner />
          ) : rows.length > 0 ? (
            <div className="space-y-0.5 pb-1">
              {rows.map((row) => (
                <BarRow
                  key={row.value}
                  icon={getFilterValueIcon(dimension, row.value)}
                  label={row.name}
                  count={row.visitors}
                  // Every value is a row since the five-entrant floor went
                  // (21-10-2026); the null guards survive only as
                  // wire-robustness.
                  pct={row.visitors != null && maxEntry > 0 ? (row.visitors / maxEntry) * 100 : 0}
                  trailing={row.conversion != null ? `${formatFunnelPct(row.conversion)} conv` : '—'}
                  onPress={pressOf(row)}
                />
              ))}
            </div>
          ) : (
            <p className="px-2.5 pb-2 text-sm text-neutral-500">
              No {dimensionLabel.toLowerCase()} data for this funnel in this period.
            </p>
          )}
        </HeightMorph>
      </div>
    </div>
  )
}
