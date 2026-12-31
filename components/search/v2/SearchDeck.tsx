'use client'
// The rebuilt Search page's top (beta new-search): the dashboard's own command deck (components/dashboard/CommandDeck,
// its markup and classes) applied to Search. A rail of the four figures, each with its change and its trace, beside
// ONE chart in the brand's ink with the period before dashed behind it. A press on a figure draws it. Position is
// drawn with 1 at the top (R175) and no fill (the area would shade the worse side). Under any filter it draws what the
// filters keep, the period before included: the server answers both from the same rows.
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { curveLinear } from 'd3-shape'
import { motion } from 'framer-motion'
import { Card } from '@ciphera-net/facet'
import { AreaChart, Area, Grid, XAxis, YAxis, ChartTooltip } from '@/components/ui/area-chart'
import { Sparkline } from '@/components/ui/sparkline'
import { RailDelta } from '@/components/funnels/FunnelRail'
import { SPRING } from '@/lib/motion'
import { formatCompactNumber, formatNumber } from '@/lib/utils/format'
import { formatDateFullUTC, formatDateShortUTC } from '@/lib/utils/formatDate'
import { guardedPctChange, guardedPointChange } from '@/lib/utils/pctChange'
import { cn } from '@/lib/utils'
import { SkeletonLine } from '@/components/skeletons'
import { fillDays, type SearchDailyV2, type SearchOverviewV2 } from '@/lib/api/searchV2'

export type DeckMetric = 'clicks' | 'impressions' | 'ctr' | 'position'
const PREV_INK = 'var(--chart-line-secondary)'
const DASH = '—'

const LABEL: Record<DeckMetric, string> = { clicks: 'Clicks', impressions: 'Impressions', ctr: 'Click rate', position: 'Position' }
const CONTEXT: Record<DeckMetric, string> = { clicks: 'from Google Search', impressions: 'times a result was shown', ctr: 'clicks per time shown', position: 'average place on Google' }
const CHART_NAME: Record<DeckMetric, string> = { clicks: 'Clicks a day', impressions: 'Impressions a day', ctr: 'Click rate by day', position: 'Position by day' }
const fmt: Record<DeckMetric, (v: number | null) => string> = {
  clicks: (v) => (v == null ? DASH : formatCompactNumber(Math.round(v))),
  impressions: (v) => (v == null ? DASH : formatCompactNumber(Math.round(v))),
  ctr: (v) => (v == null ? DASH : `${v.toFixed(1)}%`),
  position: (v) => (v == null ? DASH : v.toFixed(1)),
}

const formatCtr = (ctr: number) => `${(ctr * 100).toFixed(1)}%`
const formatPosition = (p: number) => p.toFixed(1)

/** A position's change: a lower number is better, so a fall is green; no unit (places, not points). */
export function PositionDelta({ now, before }: { now: number | null | undefined; before: number | null | undefined }) {
  if (now == null || before == null || before <= 0) return null
  const diff = Math.round((now - before) * 10) / 10
  if (diff === 0) return <span className="shrink-0 text-[11px] tabular-nums text-neutral-500">0</span>
  const better = diff < 0
  return (
    <span className={cn('shrink-0 text-[11px] font-medium tabular-nums', better ? 'text-green-400' : 'text-red-400')}>
      {diff > 0 ? '↑' : '↓'} {Math.abs(diff).toFixed(1)}
    </span>
  )
}

function LegendLine({ color, dash }: { color: string; dash?: string }) {
  return (
    <svg aria-hidden="true" width="16" height="8" viewBox="0 0 16 8" className="shrink-0">
      <line x1="1" y1="4" x2="15" y2="4" stroke={color} strokeWidth={dash ? 1.5 : 2} strokeDasharray={dash} strokeLinecap={dash ? undefined : 'round'} />
    </svg>
  )
}

const utc = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`)

/**
 * `figuresLoading` / `chartLoading`: that read is on its way (a first load, or a new period or filter, which keeps no
 * old answer since 08-12-2026). The figures and the chart then show the loading marks the opened funnel shows (its rail
 * and chart, components/funnels/deck/OpenedFunnel.tsx), never the dash, which says nothing was measured, or an empty
 * chart. A failed read has neither flag and keeps its dash.
 */
export function SearchDeck({ overview, daily, figuresLoading = false, chartLoading = false, height = 420 }: { overview: SearchOverviewV2 | undefined; daily: SearchDailyV2 | undefined; figuresLoading?: boolean; chartLoading?: boolean; height?: number }) {
  const [metric, setMetric] = useState<DeckMetric>('clicks')
  const [showPrev, setShowPrev] = useState(true)

  // Every day of the range the server read, and of its period before, the missing ones at zero (no position).
  const chartData = useMemo(() => {
    if (!daily) return []
    const now = fillDays(daily.days, daily.range.start, daily.range.end)
    const before = fillDays(daily.before, daily.range.before_start, daily.range.before_end)
    return now.map((d, i) => {
      const p = before[i] ?? null
      return {
        dateObj: utc(d.date),
        clicks: d.clicks, impressions: d.impressions, ctr: d.ctr * 100, position: d.position,
        prevDateObj: p ? utc(p.date) : null,
        prev_clicks: p?.clicks ?? null, prev_impressions: p?.impressions ?? null, prev_ctr: p ? p.ctr * 100 : null, prev_position: p?.position ?? null,
      }
    })
  }, [daily])
  const worst = useMemo(() => {
    const all = chartData.flatMap((d) => [d.position, d.prev_position]).filter((v): v is number => typeof v === 'number')
    return all.length ? Math.ceil(Math.max(...all) * 1.15) : 20
  }, [chartData])
  const hasPrev = chartData.some((d) => d.prevDateObj !== null && (d.prev_impressions ?? 0) > 0)
  const drawPrev = hasPrev && showPrev
  const inverted = metric === 'position'
  const prevKey = `prev_${metric}`

  const o = overview
  const rows: { key: DeckMetric; value: string | null; change: ReactNode; spark: (number | null)[] }[] = [
    { key: 'clicks', value: o ? formatNumber(o.now.clicks) : null, change: o ? <RailDelta change={guardedPctChange(o.now.clicks, o.before.clicks, o.before.clicks)} /> : null, spark: chartData.map((d) => d.clicks) },
    { key: 'impressions', value: o ? formatCompactNumber(o.now.impressions) : null, change: o ? <RailDelta change={guardedPctChange(o.now.impressions, o.before.impressions, o.before.impressions)} /> : null, spark: chartData.map((d) => d.impressions) },
    { key: 'ctr', value: o && o.now.impressions > 0 ? formatCtr(o.now.ctr) : null, change: o ? <RailDelta change={guardedPointChange(o.now.ctr * 100, o.before.ctr * 100, o.before.impressions)} /> : null, spark: chartData.map((d) => d.ctr) },
    // The trace of a position rises when the site climbs: the worst place of the range is its floor. Discover has no
    // position (Google shows its pages without a search): a dash, and no change.
    { key: 'position', value: o?.now.position != null ? formatPosition(o.now.position) : null, change: o ? <PositionDelta now={o.now.position} before={o.before.position} /> : null, spark: chartData.map((d) => (d.position == null ? null : worst - d.position)) },
  ]

  return (
    <Card className="glass-block w-full overflow-hidden rounded-none border-white/[0.08] bg-transparent" data-search-deck="">
      <div className="grid md:grid-cols-[236px_1fr] md:grid-rows-[var(--deck-h)]" style={{ '--deck-h': `${height}px` } as CSSProperties}>
        <div className="grid grid-cols-2 border-b border-neutral-800 md:flex md:flex-col md:border-b-0 md:border-r">
          {rows.map((m, i) => {
            const selected = metric === m.key
            return (
              <button
                key={m.key}
                type="button"
                onClick={() => setMetric(m.key)}
                aria-pressed={selected}
                data-search-deck-row={m.key}
                className={cn(
                  'group relative flex-1 cursor-pointer overflow-hidden border-neutral-800 px-4 py-3 text-start transition-colors ease-apple max-md:odd:border-r max-md:[&:nth-child(-n+2)]:border-b',
                  i > 0 && 'md:border-t',
                  selected && 'bg-neutral-800/40',
                )}
              >
                {m.spark.length >= 2 && (
                  <Sparkline
                    active={selected}
                    className="absolute bottom-0 left-0 right-0 z-0 w-full opacity-30 transition-opacity duration-base ease-apple group-hover:opacity-60"
                    height={52}
                    padBottom={2}
                    padTop={4}
                    style={{ height: 52 }}
                    values={m.spark}
                  />
                )}
                {selected && <motion.span layoutId="searchDeckActive" className="absolute bottom-0 left-0 top-0 z-10 w-[2px] bg-brand-orange" transition={SPRING} />}
                <div className="relative z-10">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className={cn('truncate text-[13px]', selected ? 'text-brand-ink' : 'text-neutral-400')}>{LABEL[m.key]}</span>
                    {m.change}
                  </div>
                  <span className={cn('mt-0.5 block text-xl font-semibold tabular-nums', m.value == null ? 'text-neutral-600' : 'text-white')} data-search-deck-value="">
                    {figuresLoading ? <SkeletonLine className="h-6 w-16" /> : m.value ?? DASH}
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-neutral-500">{CONTEXT[m.key]}</span>
                </div>
              </button>
            )
          })}
        </div>

        <div className="flex min-w-0 flex-col">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 pt-3">
            <span className="flex items-center gap-1 text-xs font-medium text-neutral-400">
              {CHART_NAME[metric]}
              {inverted && <span className="font-normal text-neutral-600">· 1 is the top of Google</span>}
            </span>
            {hasPrev && (
              <div className="order-last flex w-full items-center gap-4 md:order-none md:ml-auto md:mr-4 md:w-auto">
                <span className="flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-neutral-400">
                  <LegendLine color="var(--chart-1)" />
                  {LABEL[metric]}
                </span>
                <button
                  type="button"
                  aria-pressed={showPrev}
                  data-legend-switch=""
                  onClick={() => setShowPrev((v) => !v)}
                  className={cn('flex items-center gap-1.5 whitespace-nowrap text-xs font-medium transition-colors ease-apple', showPrev ? 'text-neutral-400 hover:text-neutral-200' : 'text-neutral-600 hover:text-neutral-400')}
                >
                  <span className={cn('flex items-center', !showPrev && 'opacity-40')}><LegendLine color={PREV_INK} dash="3 3" /></span>
                  Previous period
                </button>
              </div>
            )}
          </div>
          <div className="min-h-[288px] flex-1 px-2.5 pb-2 pt-1" data-search-deck-plot="" aria-busy={chartLoading || undefined}>
            {chartLoading && <SkeletonLine className="h-full min-h-[280px] w-full" />}
            {!chartLoading && chartData.length >= 2 && (
              <AreaChart
                data={chartData as unknown as Record<string, unknown>[]}
                xDataKey="dateObj"
                integerYTicks={metric === 'clicks' || metric === 'impressions'}
                invertY={inverted}
                yDomain={inverted ? [1, worst] : undefined}
                fillParent
                margin={{ top: 20, right: 20, bottom: 40, left: 50 }}
                animationDuration={400}
              >
                <Grid horizontal vertical={false} stroke="var(--chart-grid)" numTicksRows={6} />
                {drawPrev && (
                  <Area dataKey={prevKey} curve={curveLinear} fill={PREV_INK} fillOpacity={0} stroke={PREV_INK} strokeWidth={1.5} strokeDasharray="4 4" fadeStrokeEdges={false} breakAtMissing />
                )}
                <Area dataKey={metric} curve={curveLinear} fill="var(--chart-1)" fillOpacity={inverted ? 0 : 0.15} stroke="var(--chart-1)" strokeWidth={2} gradientToOpacity={0} fadeStrokeEdges={false} breakAtMissing={inverted} />
                <XAxis numTicks={Math.min(chartData.length, 10)} formatLabel={(d) => formatDateShortUTC(d)} />
                <YAxis numTicks={6} formatValue={(v) => fmt[metric](v)} />
                <ChartTooltip
                  showDatePill={false}
                  title={(point) => formatDateFullUTC(point.dateObj instanceof Date ? point.dateObj : new Date(point.dateObj as string))}
                  rows={(point) => {
                    const v = point[metric] as number | null
                    const current = { color: 'var(--chart-1)', label: LABEL[metric], value: fmt[metric](v) }
                    if (!drawPrev) return [current]
                    const pd = point.prevDateObj instanceof Date ? point.prevDateObj : null
                    const pv = (point[prevKey] as number | null | undefined) ?? null
                    return [current, { color: PREV_INK, label: pd ? formatDateFullUTC(pd) : 'Previous period', value: fmt[metric](pv) }]
                  }}
                />
              </AreaChart>
            )}
          </div>
        </div>
      </div>
    </Card>
  )
}
