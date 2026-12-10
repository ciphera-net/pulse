'use client'

import { useCallback, useMemo, useState, type CSSProperties } from 'react'
import { AreaChart as VisxAreaChart, Area as VisxArea, Grid as VisxGrid, XAxis as VisxXAxis, YAxis as VisxYAxis, ChartTooltip as VisxChartTooltip, ReferenceLine as VisxReferenceLine } from '@/components/ui/area-chart'
import { curveLinear } from 'd3-shape'
import { PERIOD_ENDS_NOW } from '@/lib/constants/periods'
import { Card } from '@ciphera-net/facet'
import { formatCompactNumber, formatDuration } from '@/lib/utils/format'
import { ChartLine } from '@phosphor-icons/react'
import { motion } from 'framer-motion'
import { SPRING } from '@/lib/motion'
import { AnimatedNumber } from '@/components/ui/animated-number'
import { CompactNumber } from '@/components/ui/compact-number'
import { cn } from '@/lib/utils'
import { formatDateShortUTC, formatTimeUTC, formatDateFullUTC, parseSiteWallClock } from '@/lib/utils/formatDate'
import { guardedPctChange, guardedPointChange, type PctChangeResult } from '@/lib/utils/pctChange'
import { RailDelta } from '@/components/funnels/FunnelRail'
import RailSparkline from '@/components/dashboard/RailSparkline'
import CardEmptyState from '@/components/dashboard/CardEmptyState'
import type { DailyStat, ImportedProvenance, Stats } from '@/lib/api/stats'
import { importBoundaryDay, importBoundaryLabel, importBoundaryX, railIncludesImported } from '@/lib/dashboard/importBoundary'
import { METRIC_TERMS } from '@/lib/dashboard/terms'
import { MetricInfoTip, buildExample } from '@/components/dashboard/MetricInfoTip'
import { pairPreviousSeries } from '@/lib/dashboard/previousSeries'
import type { MetricType } from '@/lib/dashboard/metrics'
import { useDashboardFrame } from '@/lib/dashboard/frame'
import { useEmptyFacts } from '@/lib/dashboard/emptyFacts'
import { GhostFigure } from '@/components/ui/ghost'

// ---------------------------------------------------------------------------
// The command deck — Direction C's headline device (dashboard overhaul Phase 2,
// design record 18-08-2026): a vertical KPI rail beside a FULL-HEIGHT hero
// chart, replacing the six-tile strip. The rail rides the funnels instrument
// grammar (RailDelta: numeric-direction arrows, good/bad colour, pp for
// rates); each row states its own semantics in a context line. The chart is
// ONE ink (brand orange) — the per-metric colour rotation is gone, the metric
// is named in the toolbar. Engagement was REMOVED from the product 01-09-2026
// (Vemetric comparison audit §2a): the rail is five metrics, and selection
// affects ONLY the chart — the dimension blocks are decoupled by owner
// decision and hold fixed columns.
//
// Since 02-09-2026 the share surface mounts this deck too (the /demo
// catch-up: the authed dashboard is the spec) — with prevStats absent, the
// constraint the public-scoped read imposes. The chart has no bucket picker
// for any reader since the dashboard became the frame (removed 16-11-2026):
// its buckets follow the range.
// ---------------------------------------------------------------------------

interface CommandDeckProps {
  data: DailyStat[]
  stats: Stats
  prevStats?: Stats
  // Controlled metric selection (deck metric propagation, 22-08-2026): the
  // page owns the state so the dimension blocks below can follow it and the
  // URL can carry it.
  metric: MetricType
  onMetricChange: (metric: MetricType) => void
  /**
   * The bucket the series is IN — the server's echo when it has one ("All time" past a
   * year arrives in weeks or months, picked by the server), else the one requested.
   */
  interval: 'minute' | 'hour' | 'day' | 'week' | 'month'
  dateRange: { start: string; end: string }
  period?: string
  /** Realtime mode: an empty window says so in one line (CardEmptyState). */
  live?: boolean
  /**
   * Imported-history provenance, as the responses said it (PULSE-118, dashboard
   * option 2): the current range's (the dashboard's `imported`) and the
   * comparison period's (`/stats`' `imported`). Absent means nothing to say.
   */
  imported?: ImportedProvenance | null
  prevImported?: ImportedProvenance | null
  /**
   * The previous period's series (PUL-19): the window before `dateRange`, same
   * interval and same filters, drawn as a dashed grey line behind this one.
   * Absent or empty: no comparison is drawn (All time, realtime, rolling
   * windows, minute buckets, the share surface).
   */
  prevData?: DailyStat[] | null
  prevRange?: { start: string; end: string } | null
  /** The first day the dashboard has data for (data window `from`): earlier previous buckets stay empty. */
  prevFloor?: string | null
  /**
   * The Key numbers widget (dashboard widgets, PUL-88, ruling W14): the rail as a READOUT beside a chart that owns
   * the metric. No row is selected and no orange line is drawn, and a row is not a button, because pressing it would
   * change nothing. The trace still lifts on hover, as the rail's does.
   */
  readout?: boolean
  /**
   * How a dashboard widget draws the deck (PUL-88, review I1). Left out, the deck is exactly as it has always been:
   * no class below changes. See DeckLayout.
   */
  layout?: DeckLayout
}

/**
 * The deck at a dashboard widget's size (PUL-88, review I1; agreed with the deck's owners 27-11-2026). Replaces the
 * stylesheet that widgets/chartVariants.ts laid over the deck's data-deck-* hooks: a size is the deck's own now, so
 * restyling the deck cannot silently undo one.
 *   rail    'side' (the rail beside the chart, as the page draws it), 'none' (the chart alone; its title gives way to
 *           the widget's metric picker), 'row' (the five across, from 768 px), 'stack' (the five stacked at the
 *           cell's full width) or 'one' (`pick`'s row alone, its label giving way to the widget's picker).
 *   chart   'show', or 'none': no chart at all (Key numbers).
 *   height  the deck's height in px from 768 px up (the widget's cell); below it the deck keeps its natural height.
 */
export interface DeckLayout {
  rail?: 'side' | 'none' | 'row' | 'stack' | 'one'
  chart?: 'show' | 'none'
  height?: number
  pick?: MetricType
}

// The rail's container at each of a widget's rails (DeckLayout). 'side' is the page's own, unchanged: a 2-column grid
// over the chart on a phone, the column beside it from 768 px.
const RAIL_CLASS: Record<NonNullable<DeckLayout['rail']>, string> = {
  side: 'grid grid-cols-2 border-b border-neutral-800 md:flex md:flex-col md:border-b-0 md:border-r',
  none: 'hidden',
  row: 'grid grid-cols-2 border-b border-neutral-800 md:h-full md:grid-cols-5 md:border-b-0',
  stack: 'flex h-full flex-col',
  one: 'flex h-full flex-col',
}

// The previous period's ink: the established secondary-line token (grey in both
// themes), so orange stays reserved for the period being read.
const PREV_INK = 'var(--chart-line-secondary)'
const PREV_DASH = '4 4'

// Rates, durations and ratios are null in an hour with no visits (no
// denominator). Every line that draws them plots that null AT ZERO (owner
// decision 19-08-2026: "no disappearing charts"); the tooltip still reads the
// null and shows '—'. Counts are never null there: an empty hour is a real 0.
const plotsMissingAsZero = (key: string) =>
  key === 'bounce_rate' || key === 'avg_duration' || key === 'pages_per_visit'

/** A signed change, minus sign not hyphen: "−73%", "+4.2 pp", "New", or "—". */
function formatChange(c: PctChangeResult): string {
  if (!c) return '—'
  if (c.type === 'new') return 'New'
  const sign = c.value > 0 ? '+' : c.value < 0 ? '\u2212' : ''
  return c.type === 'pp' ? `${sign}${Math.abs(c.value)} pp` : `${sign}${Math.abs(c.value)}%`
}

/** A signed whole-number difference: "+2", "−8", "0". */
function formatDiff(d: number): string {
  if (d === 0) return '0'
  return `${d > 0 ? '+' : '\u2212'}${Math.abs(Math.round(d))}`
}

function LegendLine({ color, dash }: { color: string; dash?: string }) {
  return (
    <svg aria-hidden="true" width="16" height="8" viewBox="0 0 16 8" className="shrink-0">
      <line x1="1" y1="4" x2="15" y2="4" stroke={color} strokeWidth={dash ? 1.5 : 2} strokeDasharray={dash} strokeLinecap={dash ? undefined : 'round'} />
    </svg>
  )
}

/**
 * The rail rows whose numbers imported days merge into. Bounce rate and visit
 * duration stay Pulse's own on every range (D2), so "incl. imported days" under
 * them would be false.
 */
const IMPORT_MERGED_METRICS: ReadonlySet<MetricType> = new Set(['visitors', 'pageviews', 'pages_per_visit'])

// The four rail metrics read straight off Stats. Named explicitly rather than
// `keyof Stats`, which also spans the InfoTip example counts — optional fields
// the rail must never plot.
type RailStatKey = 'visitors' | 'pageviews' | 'bounce_rate' | 'avg_duration'

// format receives null for "not measured" and renders an em dash — never a
// fabricated zero (F11).
//
// `label` and `title` come from lib/dashboard/terms: one registry feeds the
// rail's sentence, the toolbar's InfoTip and the glossary page, so the three
// can never drift (metric info layer, 22-08-2026).
const METRICS: {
  key: MetricType
  label: string
  // The context line under the value: what this number actually counts.
  context: string
  // The canonical sentence. Reaches the reader through aria-describedby on the
  // row (never a title= tooltip: invisible to touch and keyboard) and through
  // the toolbar InfoTip when this metric is selected.
  title: string
  format: (v: number | null) => string
  isNegative?: boolean
  isRate?: boolean
  // A raw count (not a ratio/percentage/duration) — PULSE-190 renders these
  // compact with the exact value on hover/focus; the other three rows are
  // already-formatted strings a compact notation can't apply to.
  isCount?: boolean
}[] = [
  {
    key: 'visitors', label: 'Unique visitors', context: 'visitors, not visits',
    title: METRIC_TERMS.visitors.definition,
    format: (v) => formatCompactNumber(v == null ? null : Math.round(v)),
    isCount: true,
  },
  {
    key: 'pageviews', label: 'Total pageviews', context: 'across the site',
    title: METRIC_TERMS.pageviews.definition,
    format: (v) => formatCompactNumber(v == null ? null : Math.round(v)),
    isCount: true,
  },
  {
    key: 'pages_per_visit', label: 'Pages / visit', context: 'depth',
    title: METRIC_TERMS.pages_per_visit.definition,
    format: (v) => v == null ? '—' : v.toFixed(1),
  },
  {
    key: 'bounce_rate', label: 'Bounce rate', context: 'single-page visits',
    title: METRIC_TERMS.bounce_rate.definition,
    format: (v) => v == null ? '—' : `${Math.round(v)}%`, isNegative: true, isRate: true,
  },
  {
    key: 'avg_duration', label: 'Visit duration', context: 'average',
    title: METRIC_TERMS.avg_duration.definition,
    format: (v) => v == null ? '—' : formatDuration(Math.round(v)),
  },
]

export default function CommandDeck({
  data,
  stats,
  prevStats,
  metric,
  onMetricChange,
  interval,
  live = false,
  dateRange,
  period,
  imported,
  prevImported,
  prevData,
  prevRange,
  prevFloor,
  readout = false,
  layout,
}: CommandDeckProps) {
  const frame = useDashboardFrame()
  // The whole dashboard with nothing to show, with the setup flow's beta (look E1, EmptyFacts.look): the deck is drawn
  // as a skeleton under the page's one note. Each figure is a bar under its name and line, without its change or its
  // trace; the chart is its empty state's plot. The selected metric keeps its mark.
  const ghost = useEmptyFacts().look === 'ghost'
  // A widget's layout (DeckLayout); without one, 'side' and a chart: the page's deck.
  const rail = layout?.rail ?? 'side'
  const besideChart = rail === 'side' && layout?.chart !== 'none'
  // A row's figure: the tiles' size, or the Small widget's larger one (one number in a tile). Plain strings in the
  // page's own order, so the deck without a layout renders byte for byte as before.
  const figure = (rest: string) => (rail === 'one' ? `mt-3 block text-3xl ${rest}` : `mt-0.5 block text-xl ${rest}`)
  // On by default; the legend's "Previous period" entry hides it (PUL-19).
  const [showPrev, setShowPrev] = useState(true)
  const endsNow = Boolean(period && PERIOD_ENDS_NOW[period])
  // ─── Chart data (site wall clock, F10) ─────────────────────────────
  const chartData = useMemo(() => {
    const prev = prevData && prevData.length > 0 && prevRange
      ? pairPreviousSeries(data, prevData, dateRange.start, prevRange.start, prevFloor)
      : null
    return data.map((item, i) => {
      const wallClock = parseSiteWallClock(item.date) ?? new Date(item.date)
      const p = prev?.[i] ?? null
      return {
        // The previous period, by place in the window (lib/dashboard/previousSeries).
        prevDateObj: p ? (parseSiteWallClock(p.date) ?? new Date(p.date)) : null,
        prev_pageviews: p?.pageviews ?? null,
        prev_visitors: p?.visitors ?? null,
        prev_pages_per_visit: p?.pages_per_visit ?? null,
        prev_bounce_rate: p?.bounce_rate ?? null,
        prev_avg_duration: p?.avg_duration ?? null,
        // Where the previous line BREAKS, as opposed to plotting an empty hour
        // at zero: no partner bucket (a DST hour) or a day before the site's
        // data; for visit duration also a day before engaged time began, and
        // for pages per visit a day with visitors but no visit count.
        prevWithheld: p == null || p.predatesData,
        prevDurationWithheld: p == null || p.durationWithheld,
        prevPagesWithheld: p == null || p.predatesData || p.visitsUnknown,
        // The in-progress bucket: its tooltip says "(so far)".
        isPartial: endsNow && i === data.length - 1,
        dateObj: wallClock,
        originalDate: item.date,
        pageviews: item.pageviews,
        visitors: item.visitors,
        // Divide by VISITS, never visitors. `visits` is null on daily_stats rows
        // frozen before migration 164 — the point plots as a gap rather than
        // silently reporting pages per PERSON under a label that says per visit.
        pages_per_visit: item.visits != null && item.visits > 0 ? item.pageviews / item.visits : null,
        bounce_rate: item.bounce_rate,
        avg_duration: item.avg_duration,
      }
    })
  }, [data, prevData, prevRange, prevFloor, dateRange.start, endsNow])
  const prevKey = `prev_${metric}`
  const hasPrevSeries = chartData.some((d) => d.prevDateObj !== null)
  const drawPrev = hasPrevSeries && showPrev
  // The previous line has a point wherever there is something to compare.
  // An hour with no visits counts: under missingAsZero it plots at zero,
  // exactly as the current line does, so the dashed line no longer breaks
  // at every hour the previous day happened to be empty.
  const prevDefined = useCallback((d: Record<string, unknown>) => {
    const withheld = metric === 'avg_duration' ? d.prevDurationWithheld
      : metric === 'pages_per_visit' ? d.prevPagesWithheld
      : d.prevWithheld
    if (withheld === true) return false
    return plotsMissingAsZero(metric) || typeof d[prevKey] === 'number'
  }, [metric, prevKey])

  // ─── Rail rows ─────────────────────────────────────────────────────
  const rows = useMemo(() => {
    const prevBase = prevStats?.visitors ?? 0
    return METRICS.map((m) => {
      const value: number | null = m.key === 'pages_per_visit'
        ? (stats.visits != null && stats.visits > 0 ? stats.pageviews / stats.visits : null)
        : stats[m.key as RailStatKey]
      const previousValue: number | null | undefined = m.key === 'pages_per_visit'
        ? (prevStats?.visits != null && prevStats.visits > 0 ? prevStats.pageviews / prevStats.visits : undefined)
        : prevStats?.[m.key as RailStatKey]
      const change: PctChangeResult = value != null && previousValue != null
        ? (m.isRate
            ? guardedPointChange(value, previousValue, prevBase)
            : guardedPctChange(value, previousValue, prevBase))
        : null
      return { ...m, value, change }
    })
  }, [stats, prevStats])

  // Imported history (M11-h), all server-said: the boundary line on the hero
  // chart, and the rail's word when this range or its comparison includes it.
  const boundaryDay = importBoundaryDay(imported, dateRange)
  const railImported = railIncludesImported(imported, prevImported)

  const hasData = data.length > 0
  // "No visits in this range" says what the RANGE holds, never the selected figure (R159, audit
  // 25-11-2026-dashboard-chart-empty-beside-numbers): a figure that is zero everywhere (a 0% bounce rate) draws its line
  // at zero, and one never measured its gaps, beside a rail that counts the visits.
  const hasVisits = hasData && chartData.some((d) => ((d.visitors as number | null) ?? 0) > 0)
  const activeMetric = METRICS.find((m) => m.key === metric)

  // ─── Render ────────────────────────────────────────────────────────
  return (
    // In the new frame the deck is glass like the blocks under it (styles/globals.css, `.glass-block`): the fill
    // comes from the class, so the Card's own is switched off.
    <Card className={cn('w-full overflow-hidden rounded-none', frame && 'glass-block border-white/[0.08] bg-transparent', layout && 'h-full')}>
      <div
        className={layout
          ? cn('grid md:grid-rows-[var(--deck-h)]', besideChart ? 'md:grid-cols-[236px_1fr]' : 'md:grid-cols-[minmax(0,1fr)]')
          : 'grid md:grid-cols-[236px_1fr] md:grid-rows-[500px]'}
        style={layout ? ({ '--deck-h': `${layout.height ?? 500}px` } as CSSProperties) : undefined}
        data-deck-grid=""
      >
        {/* KPI rail. On md+ the rows flex-stretch so the rail bottoms out level
            with the chart; on mobile it is a 2-column grid above the chart. */}
        <div data-deck-rail="" className={RAIL_CLASS[rail]}>
          {(rail === 'one' ? rows.filter((m) => m.key === (layout?.pick ?? 'visitors')) : rows).map((m, i) => {
            const selected = !readout && metric === m.key
            const Row = readout ? 'div' : 'button'
            return (
            <Row
              key={m.key}
              {...(readout ? {} : { type: 'button' as const, onClick: () => onMetricChange(m.key) })}
              data-deck-row={m.key}
              // The canonical sentence, reachable by screen readers without a
              // control nested inside this button (metric info layer,
              // 22-08-2026). It replaces a title= attribute that no touch or
              // keyboard user could ever reach; sighted users read the same
              // sentence in the toolbar InfoTip once the row is selected.
              aria-describedby={`deck-def-${m.key}${readout ? '-readout' : ''}`}
              className={cn(
                rail === 'stack'
                  ? 'group relative flex-1 overflow-hidden px-6 py-3.5 text-start transition-colors ease-apple'
                  : rail === 'one'
                    ? 'group relative flex flex-1 flex-col justify-start overflow-hidden px-4 pb-0 pt-3 text-start transition-colors ease-apple'
                    : 'group relative flex-1 overflow-hidden px-4 py-3 text-start transition-colors ease-apple',
                readout ? 'cursor-default' : 'cursor-pointer',
                rail === 'stack' ? 'border-neutral-800' : rail === 'one' ? null : 'border-neutral-800 max-md:odd:border-r max-md:[&:nth-child(-n+4)]:border-b',
                rail === 'row' && 'md:flex md:min-w-0 md:flex-col md:justify-start md:px-6 md:pb-0 md:pt-5',
                i > 0 && (rail === 'row' ? 'md:border-l' : rail === 'stack' ? 'border-t' : rail === 'one' ? null : 'md:border-t'),
                selected && 'bg-neutral-800/40',
              )}
            >
              {/* The ghost trace: grey at rest, orange on hover, orange while
                  active — the pre-deck tile sparkline, restored (owner pick
                  S4, 19-08-2026). Sits at z-0 under the z-10 content. */}
              {!ghost && <RailSparkline
                // chartData, not the raw payload: the mini must plot the SAME
                // series the big chart plots — incl. pages_per_visit divided
                // by VISITS (migration-164 rule), never re-derived per person.
                data={chartData}
                dataKey={m.key}
                active={selected}
                dashedTail={Boolean(period && PERIOD_ENDS_NOW[period])}
                // Mirror the big chart's missing-as-zero rule (its VisxArea
                // flag below) — the mini must draw the shape the chart draws.
                missingAsZero={plotsMissingAsZero(m.key)}
              />}
              {selected && (
                <motion.span
                  data-deck-active-line=""
                  layoutId="deckActiveMetric"
                  className="absolute bottom-0 left-0 top-0 z-10 w-[2px] bg-brand-orange"
                  transition={SPRING}
                />
              )}
              <div className="relative z-10">
                <div className={rail === 'one' ? 'flex min-h-7 items-center justify-between gap-2' : 'flex items-baseline justify-between gap-2'} data-deck-row-head="">
                  <span className={cn('truncate text-[13px]', selected ? 'text-brand-ink' : 'text-neutral-400', rail === 'one' && 'invisible')} data-deck-row-label="">
                    {m.label}
                  </span>
                  {!ghost && <RailDelta change={m.change} invert={m.isNegative} />}
                </div>
                {ghost
                  ? <GhostFigure className={rail === 'one' ? 'mt-3 h-6' : undefined} />
                  : m.value == null
                    ? <span className={figure('font-semibold text-neutral-600')}>—</span>
                    : m.isCount
                      ? (
                          <CompactNumber value={m.value} className={figure('font-semibold tabular-nums text-white')}>
                            <AnimatedNumber value={m.value} format={m.format as (v: number) => string} />
                          </CompactNumber>
                        )
                      : <AnimatedNumber value={m.value} format={m.format as (v: number) => string} className={figure('font-semibold tabular-nums text-white')} />}
                <span className="mt-0.5 block truncate text-[11px] text-neutral-500" data-deck-row-context="">
                  {m.context}
                  {railImported && IMPORT_MERGED_METRICS.has(m.key) && ' · incl. imported days'}
                </span>
              </div>
              <span id={`deck-def-${m.key}${readout ? '-readout' : ''}`} className="sr-only">
                {m.title}
              </span>
            </Row>
            )
          })}
        </div>

        {/* Hero chart — fills the deck; the rail stretches to match. */}
        {layout?.chart !== 'none' && (
        <div className="flex min-w-0 flex-col" data-deck-chart="">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 pt-3">
            {/* The toolbar names the selected metric, so ONE resident glyph
                here reaches all six definitions — the rail rows stay clean
                (metric info layer, 22-08-2026). */}
            <span data-deck-toolbar="" className={cn('flex items-center gap-1 text-xs font-medium text-neutral-400', rail === 'none' && 'invisible')}>
              {metric === 'visitors' && interval === 'day' ? 'Daily unique visitors' : activeMetric?.label}
              <MetricInfoTip metric={metric} example={buildExample(metric, stats)} />
            </span>
            {/* The legend: one entry per series, so the two inks are never a
                guess. On a phone it takes its own row under the toolbar. The
                "Previous period" entry is also the switch that hides it. The
                previous dates are not repeated here — the tooltip names the
                previous day of every bucket. */}
            {hasPrevSeries && !ghost && (
              // md:mr-4: the 16 px the bucket picker's slot left after the legend, kept when the picker went
              // (16-11-2026), so the legend stays where it was.
              <div className="order-last flex w-full items-center gap-4 md:order-none md:ml-auto md:mr-4 md:w-auto">
                <span className="flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-neutral-400">
                  <LegendLine color="var(--chart-1)" />
                  {activeMetric?.label}
                </span>
                <button
                  type="button"
                  aria-pressed={showPrev}
                  onClick={() => setShowPrev((v) => !v)}
                  className={cn(
                    'flex items-center gap-1.5 whitespace-nowrap text-xs font-medium transition-colors ease-apple',
                    showPrev ? 'text-neutral-400 hover:text-neutral-200' : 'text-neutral-600 hover:text-neutral-400',
                  )}
                >
                  <span className={cn('flex items-center', !showPrev && 'opacity-40')}>
                    <LegendLine color={PREV_INK} dash="3 3" />
                  </span>
                  Previous period
                </button>
              </div>
            )}
          </div>

          {/* The GRID ROW is the deck's height authority (H2 pick, 01-09-2026:
              500px block — the rail's natural tile height had been silently
              deciding 552). The row pin lives on the grid; the chart takes
              what flex-1 gives it and the rail tiles flex-stretch into the
              same 500. Mobile keeps its smaller floor. fillParent (not
              aspectRatio) lets the plot use all of it. */}
          <div className={cn('min-h-[288px] flex-1 px-2.5 pb-2 pt-1', rail === 'none' && 'md:min-h-0')} data-deck-plot="">
            {!hasData || !hasVisits ? (
              // One state for the chart with nothing to draw. In realtime it reads the realtime line (or, while
              // somebody is on the site, that the window has no visits), as every block does.
              <div className="flex h-full min-h-72 flex-col items-center justify-center">
                <CardEmptyState
                  live={live}
                  icon={<ChartLine />}
                  kind="visits"
                  fresh="Visitors are drawn here from the first visit on."
                  shape="chart"
                  className="py-0"
                />
              </div>
            ) : (
              <VisxAreaChart
                data={chartData as Record<string, unknown>[]}
                xDataKey="dateObj"
                yCap={metric === 'bounce_rate' ? 100 : undefined}
                integerYTicks={metric === 'visitors' || metric === 'pageviews'}
                fillParent
                margin={{ top: 20, right: 20, bottom: 40, left: 50 }}
                animationDuration={400}
              >
                <VisxGrid horizontal vertical={false} stroke="var(--chart-grid)" numTicksRows={6} />
                {/* The previous period, drawn FIRST so it sits behind. A dashed
                    line with no fill (owner pick A, 12-10-2026); the chart's
                    y-domain spans both series, so a taller previous day is
                    never cut off. An hour with no visits plots at zero like
                    the current line (prevDefined); gaps only where a bucket
                    has no partner or predates the site's data — never a
                    drawn zero there. */}
                {drawPrev && (
                  <VisxArea
                    dataKey={prevKey}
                    curve={curveLinear}
                    fill={PREV_INK}
                    fillOpacity={0}
                    stroke={PREV_INK}
                    strokeWidth={1.5}
                    strokeDasharray={PREV_DASH}
                    fadeStrokeEdges={false}
                    missingAsZero={plotsMissingAsZero(metric)}
                    defined={prevDefined}
                  />
                )}
                <VisxArea
                  dataKey={metric}
                  // curveLinear — the sharp-chart round (01-09-2026, artifact
                  // "The Sharp Line") SUPERSEDES the 21-08 revert to monotone:
                  // the owner picked the sharp instrument on mocks of their
                  // own data, three rounds deep. The overshoot argument is
                  // retired with it — linear cannot overshoot either.
                  curve={curveLinear}
                  fill="var(--chart-1)"
                  fillOpacity={0.15}
                  stroke="var(--chart-1)"
                  strokeWidth={2}
                  gradientToOpacity={0}
                  // Crisp to both edges + the dashed in-progress tail
                  // (period-token semantics; custom ranges never dash).
                  fadeStrokeEdges={false}
                  dashedTailFrom={period && PERIOD_ENDS_NOW[period] && chartData.length >= 2 ? chartData.length - 2 : undefined}
                  // Rates/durations/ratios are null where unmeasured. They
                  // PLOT at zero so the line never disappears (owner decision
                  // 19-08-2026, superseding F11's gap rendering here); the
                  // tooltip still reads the null and shows '—', so an empty
                  // hour is never claimed as a measured zero.
                  missingAsZero={plotsMissingAsZero(metric)}
                />
                {/* The first day Pulse measured, when the range includes imported
                    days before it (dashboard option 2): the label reads what lies
                    to its left. Drawn by the server's provenance only. */}
                {boundaryDay && (
                  <VisxReferenceLine x={importBoundaryX(boundaryDay)} label={importBoundaryLabel(imported)} />
                )}
                <VisxXAxis
                  numTicks={Math.min(chartData.length, 10)}
                  // Time-only labels are unambiguous inside one day (or the
                  // rolling 24h window); an hourly range spanning several
                  // days repeats them ("00:00, 00:00, 00:00" — refuted 05-09),
                  // so those carry the date too.
                  formatLabel={interval === 'minute' || (interval === 'hour' && (dateRange.start === dateRange.end || period === '24h'))
                    ? (d) => formatTimeUTC(d)
                    : interval === 'hour'
                      ? (d) => `${formatDateShortUTC(d)} ${formatTimeUTC(d)}`
                      : (d) => formatDateShortUTC(d)
                  }
                />
                <VisxYAxis
                  numTicks={6}
                  formatValue={(v) => activeMetric ? activeMetric.format(v) : v.toString()}
                />
                <VisxChartTooltip
                  // The instrument's header-strip card owns the markup now;
                  // the date pill retires — the bucket identity lives in the
                  // strip (hourly buckets show their SPAN, per the copied
                  // behaviour).
                  showDatePill={false}
                  title={(point) => {
                    const dateObj = point.dateObj instanceof Date ? point.dateObj : new Date(point.dateObj as string || Date.now())
                    if (interval === 'minute') return formatTimeUTC(dateObj)
                    // Server-picked buckets for "All time" past a year: name the bucket,
                    // not one day of it.
                    if (interval === 'week') return `Week of ${formatDateFullUTC(dateObj)}`
                    if (interval === 'month') {
                      return dateObj.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
                    }
                    if (interval === 'hour') {
                      // Boundary to boundary (owner ruling 02-09-2026:
                      // “19:00 – 20:00”, not the reference's literal :59).
                      const end = new Date(dateObj.getTime() + 60 * 60_000)
                      return `${formatTimeUTC(dateObj)} – ${formatTimeUTC(end)}`
                    }
                    return point.isPartial ? `${formatDateFullUTC(dateObj)} (so far)` : formatDateFullUTC(dateObj)
                  }}
                  rows={(point) => {
                    // An hour with no events measurably HAD zero visitors —
                    // counts' empty buckets read 0 (owner ruling 04-09-2026,
                    // revising the 19-08 tooltip em dash for COUNTS only).
                    // Rates keep the em dash: no visits, no denominator.
                    const raw = point[metric] as number | null
                    const v = (metric === 'visitors' || metric === 'pageviews') ? (raw ?? 0) : raw
                    const current = {
                      color: 'var(--chart-1)',
                      label: activeMetric?.label || metric,
                      value: activeMetric ? activeMetric.format(v) : String(v ?? '—'),
                    }
                    if (!drawPrev) return [current]
                    // The previous bucket at the same place in its window,
                    // named by its own date so "previous" is never a guess.
                    const pd = point.prevDateObj instanceof Date ? point.prevDateObj : null
                    const pv = (point[prevKey] as number | null | undefined) ?? null
                    const isCount = metric === 'visitors' || metric === 'pageviews'
                    // The rail's guard (base 10): below it a percentage is noise.
                    const base = isCount ? (pv ?? 0) : ((point.prev_visitors as number | null) ?? 0)
                    const change: PctChangeResult = v != null && pv != null
                      ? (activeMetric?.isRate ? guardedPointChange(v, pv, base) : guardedPctChange(v, pv, base))
                      : null
                    const pLabel = !pd ? 'Previous period'
                      : interval === 'hour'
                        ? `${formatDateShortUTC(pd)} ${formatTimeUTC(pd)}`
                        : formatDateFullUTC(pd)
                    return [
                      current,
                      { color: PREV_INK, label: pLabel, value: pv == null ? '—' : (activeMetric ? activeMetric.format(pv) : String(pv)) },
                      {
                        color: 'transparent',
                        label: 'Change',
                        // A count's difference means something at any size; its
                        // percentage only past the base (small sites read an
                        // em dash most days otherwise — 26 of 30, measured).
                        value: isCount && v != null && pv != null
                          ? (change?.type === 'pct' ? `${formatDiff(v - pv)} (${formatChange(change)})` : formatDiff(v - pv))
                          : formatChange(change),
                      },
                    ]
                  }}
                />
              </VisxAreaChart>
            )}
          </div>
        </div>
        )}
      </div>
    </Card>
  )
}
