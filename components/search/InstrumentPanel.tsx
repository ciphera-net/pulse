'use client'

import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'next/navigation'
import { curveLinear } from 'd3-shape'
import { useQueryParamsWriter } from '@/lib/hooks/useQueryParamsWriter'
import { useGSCDailyTotals } from '@/lib/swr/dashboard'
import { UpdatingChip } from '@/components/ui/UpdatingChip'
import { ErrorCard } from '@/components/ui/ErrorCard'
import { EmptyState } from '@/components/ui/EmptyState'
import { MagnifyingGlass } from '@phosphor-icons/react'
import { AnimatedNumber } from '@/components/ui/animated-number'
import { CompactNumber } from '@/components/ui/compact-number'
import { AreaChart, Area, Grid, YAxis, ChartTooltip } from '@/components/ui/area-chart'
import { ChartStack, ChartStackAxis, useChartStack, STRIP_INK, STRIP_MARKER } from '@/components/ui/chart-stack'
import { guardedPctChange, guardedPointChange, type PctChangeResult } from '@/lib/utils/pctChange'
import { formatDateFullUTC, formatDateShortUTC } from '@/lib/utils/formatDate'
import { cn } from '@/lib/utils'
import { TERMS } from '@/lib/dashboard/terms'
import type { GSCOverview } from '@/lib/api/gsc'
import {
  METRIC_ORDER,
  METRIC_LABEL,
  parseActiveMetrics,
  serializeActiveMetrics,
  rollupSeries,
  formatMetricValue,
  isCountMetric,
  overviewValue,
  overviewPrev,
  type Granularity,
  type MetricKey,
  type SeriesPoint,
} from './searchMetrics'

// ---------------------------------------------------------------------------
// The Search Console instrument — a rail of KPI rows beside a stack of strips,
// every strip the dashboard's chart at strip height (chart-consistency round,
// 05-09-2026, owner pick B: keep the stack, make each strip the instrument).
//
// What changed against the hand-rolled strips this replaced: the line is
// linear and in the brand ink with the 0.15 gradient beneath it; the grid is
// the instrument's faded rows on a nice-step ladder with HTML labels in the
// left gutter (the old right-edge "max×1.12 / 0" pair is gone); ONE cursor
// runs through every strip and ONE card — the dashboard's, fixed-size,
// pinned to the top of the stack — reads every visible metric; hover snaps by
// the bisector with the identity bail, and touch works. Position keeps its
// inverted axis (lower is better) and, being nullable, draws a GAP where it is
// unknown — never `?? 0`, which on an inverted scale plotted an unknown rank
// as the best rank ever.
// ---------------------------------------------------------------------------

const STRIP_H = 92
// Compact margin: enough gutter on the left for a "544.3"/"4.2%" label, the
// crosshair's fade needs a few px top and bottom, and no bottom axis (the
// stack draws one shared row).
const STRIP_MARGIN = { top: 8, right: 16, bottom: 6, left: 48 }
const RAIL_W = 'w-40 sm:w-48'

interface InstrumentPanelProps {
  siteId: string
  dateRange: { start: string; end: string }
  overview: GSCOverview
  granularity: Granularity
}

// ─── Deltas (same guarded language as the dashboard KPIs) ────────
//
// A count moves in percent, a rate in points and a position in places (03-12-2026, S-F8): a click rate from 2.0% to
// 2.2% read "up 10%" and a position from 10 to 9 "down 10%". A position's change counts the places gained, so it is
// up and green when the position's number falls, as the opened search's "4.2 → 6.4 ↓ 2.2" already said.

/** A row's change: a percent for a count, points for the click rate, places for the position. */
export type RowDelta = PctChangeResult | { type: 'places'; value: number }

/** The places a position gained (previous minus current, to one decimal); null when either side has no position or
 *  the period before had too few impressions to compare (the same guard as the other rows). */
export function guardedPlacesChange(current: number, previous: number, previousBase: number, minBase = 10): RowDelta {
  if (previousBase < minBase || !(current > 0) || !(previous > 0)) return null
  return { type: 'places', value: Math.round((previous - current) * 10) / 10 || 0 }
}

const DELTA_UNIT = { pct: '%', pp: 'pp', places: '' } as const

function DeltaBadge({ change }: { change: RowDelta }) {
  if (!change || change.type === 'new') return null
  const unit = DELTA_UNIT[change.type]
  const size = (v: number) => (change.type === 'pct' ? String(Math.abs(v)) : Math.abs(v).toFixed(1))
  if (change.value === 0) {
    return <span className="text-xs tabular-nums text-neutral-500">{`${size(0)}${unit}`}</span>
  }
  // Up is better for every row: a position's change already counts the places it gained.
  const up = change.value > 0
  return (
    <span className={`text-xs font-medium tabular-nums ${up ? 'text-green-400' : 'text-red-400'}`}>
      {up ? '↑' : '↓'} {size(change.value)}{unit}
    </span>
  )
}

// ─── Bucket identity ─────────────────────────────────────────────

function metricOf(p: SeriesPoint, key: MetricKey): number | null {
  if (key === 'position') return p.position
  if (key === 'ctr') return p.ctr
  return p[key]
}

/** The card header: the bucket's identity in the deck's own forms. Bucket
 *  dates are calendar days stamped as UTC — UTC getters, never local. */
function bucketTitle(p: SeriesPoint, granularity: Granularity): string {
  if (granularity === 'monthly') {
    return p.date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  }
  if (granularity === 'weekly') return `Week of ${formatDateShortUTC(p.date)}`
  return formatDateFullUTC(p.date)
}

/** The shared axis label for a bucket date. */
function axisLabel(d: Date, granularity: Granularity): string {
  if (granularity === 'monthly') return d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
  if (granularity === 'weekly') return `wk ${formatDateShortUTC(d)}`
  return formatDateShortUTC(d)
}

/**
 * Is the LAST bucket still accumulating? Derived from the bucket's own extent
 * against the range's end date (both server-resolved), never from `now()`.
 * Daily buckets are complete by construction — Google reports whole days with
 * a lag. A week or month whose end lies past the range's last day is partial.
 */
function lastBucketPartial(series: SeriesPoint[], granularity: Granularity, rangeEnd: string): boolean {
  if (granularity === 'daily' || series.length < 2) return false
  const last = series[series.length - 1].date
  const end = new Date(`${rangeEnd}T00:00:00Z`).getTime()
  if (!Number.isFinite(end)) return false
  const bucketEnd = new Date(last)
  if (granularity === 'weekly') bucketEnd.setUTCDate(bucketEnd.getUTCDate() + 6)
  else {
    bucketEnd.setUTCMonth(bucketEnd.getUTCMonth() + 1)
    bucketEnd.setUTCDate(0)
  }
  return bucketEnd.getTime() > end
}

// ─── One strip: the instrument at strip height ───────────────────

function Strip({ series, metric, dashedTail }: { series: SeriesPoint[]; metric: MetricKey; dashedTail: boolean }) {
  const { hoverIndex, setHoverIndex } = useChartStack()
  const inverted = metric === 'position'
  const isCount = metric === 'clicks' || metric === 'impressions'
  return (
    <div style={{ height: STRIP_H }}>
      <AreaChart
        animationDuration={400}
        data={series as unknown as Record<string, unknown>[]}
        fillParent
        hoverIndex={hoverIndex}
        integerYTicks={isCount}
        invertY={inverted}
        margin={STRIP_MARGIN}
        onHoverChange={setHoverIndex}
        xDataKey="date"
      >
        <Grid horizontal numTicksRows={3} stroke="var(--chart-grid)" vertical={false} />
        <Area
          // Position is nullable (legacy rows predate the gsc_daily backfill):
          // a gap, never a fabricated 0 on an inverted axis.
          breakAtMissing={inverted}
          curve={curveLinear}
          dashedTailFrom={dashedTail && series.length >= 2 ? series.length - 2 : undefined}
          dataKey={metric}
          fadeStrokeEdges={false}
          fill={STRIP_INK}
          // No fill under an inverted line: the area would shade the WORSE side.
          fillOpacity={inverted ? 0 : 0.15}
          gradientToOpacity={0}
          stroke={STRIP_INK}
          dotColor={STRIP_MARKER}
          strokeWidth={2}
        />
        <YAxis formatValue={(v) => formatMetricValue(metric, v)} numTicks={3} />
        <ChartTooltip showCard={false} showDatePill={false} />
      </AreaChart>
    </div>
  )
}

// ─── Core (engine-agnostic instrument) ───────────────────────────
//
// One device, two engines. The Google panel and the Bing panel render THIS —
// same rails, strips, cursor, card and x-axis — with the engine deciding only
// the metric set, the series and the delta arithmetic. The Bing view being
// smaller is honest (its API has three metrics); it being a different-looking
// instrument was not, which is why this core exists.

export interface InstrumentRow {
  key: MetricKey
  value: number
  delta: RowDelta
}

// * The rail row is a toggle <button> (Show / active), so its explanation
// * travels via aria-describedby + a sr-only span rather than a resident
// * glyph — the same accommodation as the uptime rail. termFor resolves a
// * row's registry key; a row with none gets no describedby at all, honestly
// * (the engine-agnostic core is shared by Google's four-metric rail and
// * Bing's three-metric one, whose source note differs).
export function InstrumentCore({
  rows,
  series,
  granularity,
  rangeEnd,
  active,
  onToggle,
  isValidating,
  isLoading,
  error,
  onRetry,
  errorTitle,
  emptyTitle,
  emptyHint,
  termFor,
}: {
  rows: InstrumentRow[]
  series: SeriesPoint[]
  granularity: Granularity
  /** The range's last day (server-resolved) — decides the dashed tail. */
  rangeEnd: string
  active: MetricKey[]
  onToggle: (key: MetricKey) => void
  isValidating: boolean
  isLoading: boolean
  error: boolean
  onRetry: () => void
  errorTitle: string
  emptyTitle: string
  emptyHint: string
  termFor?: (key: MetricKey) => string | undefined
}) {
  // * Transitional state while a site's gsc_daily backfill runs: the series
  // * exists but carries no position. The strip says so instead of plotting 0s.
  const hasPositionSeries = useMemo(() => series.some((p) => p.position != null), [series])
  const dashedTail = useMemo(() => lastBucketPartial(series, granularity, rangeEnd), [series, granularity, rangeEnd])

  const title = useCallback((p: Record<string, unknown>) => bucketTitle(p as unknown as SeriesPoint, granularity), [granularity])
  const cardRows = useCallback(
    (p: Record<string, unknown>) =>
      active.map((key) => {
        const v = metricOf(p as unknown as SeriesPoint, key)
        return { color: 'var(--chart-1)', label: METRIC_LABEL[key], value: v == null ? '—' : formatMetricValue(key, v) }
      }),
    [active],
  )
  const fmtAxis = useCallback((d: Date) => axisLabel(d, granularity), [granularity])

  return (
    <ChartStack
      className="rounded-none border border-border bg-card"
      data={series as unknown as Record<string, unknown>[]}
      margin={STRIP_MARGIN}
      rows={cardRows}
      title={title}
      xDataKey="date"
    >
      <div data-tour="search-instrument" className="relative">
        <UpdatingChip active={isValidating} className="right-2 top-2" />

        {rows.map(({ key, value, delta }, rowIndex) => {
          const isOn = active.includes(key)
          const term = termFor?.(key)
          // The first rail cell is the stack's measured rail — one is enough.
          const railProps = rowIndex === 0 ? { 'data-chart-stack-rail': '' } : {}

          if (!isOn) {
            return (
              <button
                key={key}
                type="button"
                aria-pressed={false}
                aria-describedby={term ? `search-def-${key}` : undefined}
                onClick={() => onToggle(key)}
                className="group flex h-11 w-full items-stretch border-t border-border text-left transition-colors duration-fast ease-apple first:border-t-0 hover:bg-neutral-800/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-orange"
              >
                <span {...railProps} className={cn(RAIL_W, 'flex shrink-0 items-center justify-between gap-2 border-r border-border px-4')}>
                  <span className="truncate text-sm text-neutral-500">{METRIC_LABEL[key]}</span>
                  {isCountMetric(key) ? (
                    <CompactNumber value={value} className="text-xs text-neutral-500" />
                  ) : (
                    <span className="text-xs tabular-nums text-neutral-500">{formatMetricValue(key, value)}</span>
                  )}
                </span>
                <span className="flex items-center px-4 text-xs text-neutral-600 transition-colors duration-fast ease-apple group-hover:text-neutral-400">
                  Show
                </span>
                {term && (
                  <span id={`search-def-${key}`} className="sr-only">
                    {TERMS[term]?.definition}
                  </span>
                )}
              </button>
            )
          }

          return (
            <div key={key} className="flex items-stretch border-t border-border first:border-t-0">
              <button
                {...railProps}
                type="button"
                aria-pressed={true}
                aria-describedby={term ? `search-def-${key}` : undefined}
                onClick={() => onToggle(key)}
                className={cn(
                  RAIL_W,
                  'relative flex shrink-0 flex-col justify-center border-r border-border px-4 py-3 text-left transition-colors duration-fast ease-apple hover:bg-neutral-800/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-orange',
                )}
              >
                <span aria-hidden="true" className="absolute bottom-0 left-0 top-0 w-[2px] bg-brand-orange" />
                <span className="text-sm text-neutral-400">{METRIC_LABEL[key]}</span>
                {isCountMetric(key) ? (
                  <CompactNumber value={value} className="mt-0.5 text-xl font-semibold tabular-nums text-white">
                    <AnimatedNumber value={value} format={(v) => formatMetricValue(key, v)} />
                  </CompactNumber>
                ) : (
                  <AnimatedNumber
                    value={value}
                    format={(v) => formatMetricValue(key, v)}
                    className="mt-0.5 text-xl font-semibold tabular-nums text-white"
                  />
                )}
                <DeltaBadge change={delta} />
                {term && (
                  <span id={`search-def-${key}`} className="sr-only">
                    {TERMS[term]?.definition}
                  </span>
                )}
              </button>

              <div className="relative min-w-0 flex-1">
                {key === 'position' && series.length > 0 && hasPositionSeries && (
                  <span className="pointer-events-none absolute right-4 top-1.5 z-10 text-xs text-neutral-500">
                    lower is better
                  </span>
                )}
                {series.length === 0 ? null : key === 'position' && !hasPositionSeries ? (
                  <div className="flex h-full items-center px-4">
                    <p className="text-xs text-neutral-500">
                      Daily position lands with the next Search Console sync.
                    </p>
                  </div>
                ) : (
                  <Strip dashedTail={dashedTail} metric={key} series={series} />
                )}
              </div>
            </div>
          )
        })}

        {/* Shared x-axis, offset past the rail column — the instrument's chrome */}
        <div className="flex border-t border-border">
          <div className={cn(RAIL_W, 'shrink-0 border-r border-border')} />
          <div className="min-w-0 flex-1">
            {series.length > 0 && (
              <ChartStackAxis formatLabel={fmtAxis} numTicks={10} ticks={granularity === 'daily' ? 'nice' : 'buckets'} />
            )}
          </div>
        </div>

        {/* Empty / error states cover the band area, rails stay visible */}
        {error ? (
          <div className="absolute inset-y-0 left-40 right-0 flex items-center justify-center sm:left-48">
            <ErrorCard title={errorTitle} onRetry={onRetry} className="py-4" />
          </div>
        ) : !isLoading && series.length === 0 ? (
          // Pulse's one empty state (R57), over the band area: the rails stay visible.
          <div className="pointer-events-none absolute inset-y-0 left-40 right-0 flex items-center justify-center sm:left-48">
            <EmptyState icon={<MagnifyingGlass />} title={emptyTitle} description={emptyHint} />
          </div>
        ) : null}
      </div>
    </ChartStack>
  )
}

// ─── Google wrapper ──────────────────────────────────────────────

// * Google's rail carries FOUR registry entries, one per metric — each row's
// * own source/caveat, not one generic caption repeated four times.
const GOOGLE_METRIC_TERM: Record<MetricKey, string> = {
  clicks: 'search_clicks',
  impressions: 'search_impressions',
  ctr: 'search_avg_ctr',
  position: 'search_avg_position',
}

export default function InstrumentPanel({ siteId, dateRange, overview, granularity }: InstrumentPanelProps) {
  const searchParams = useSearchParams()
  const write = useQueryParamsWriter()

  const active = parseActiveMetrics(searchParams.get('m'))

  const toggleMetric = useCallback(
    (key: MetricKey) => {
      const next = active.includes(key) ? active.filter((k) => k !== key) : [...active, key]
      if (next.length === 0) return // at least one strip stays
      write({ m: serializeActiveMetrics(next) })
    },
    [active, write],
  )

  const { data, error, isLoading, isValidating, mutate } = useGSCDailyTotals(siteId, dateRange.start, dateRange.end)

  const series = useMemo(
    () => rollupSeries(data?.daily_totals ?? [], granularity),
    [data, granularity],
  )

  const rows: InstrumentRow[] = METRIC_ORDER.map((key) => {
    const value = overviewValue(overview, key)
    const prev = overviewPrev(overview, key)
    // The rates and the position compare only with enough impressions before; the counts with enough of themselves.
    const delta: RowDelta =
      key === 'ctr'
        ? guardedPointChange(value * 100, prev * 100, overview.prev_impressions)
        : key === 'position'
          ? guardedPlacesChange(value, prev, overview.prev_impressions)
          : guardedPctChange(value, prev, prev)
    return { key, value, delta }
  })

  return (
    <InstrumentCore
      rows={rows}
      series={series}
      granularity={granularity}
      rangeEnd={dateRange.end}
      active={active}
      onToggle={toggleMetric}
      isValidating={isValidating && !!data}
      isLoading={isLoading}
      error={!!error}
      onRetry={() => { void mutate() }}
      errorTitle="Couldn't load search traffic"
      emptyTitle="No search data in this period"
      emptyHint="Google reports about two days late. Try a wider range."
      termFor={(key) => GOOGLE_METRIC_TERM[key]}
    />
  )
}
