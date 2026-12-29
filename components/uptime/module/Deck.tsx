'use client'
// The Uptime module's deck (beta uptime-module): the dashboard's command deck as the Search page draws it
// (components/search/v2/SearchDeck.tsx: its markup, classes and chart, unchanged), fed by what a block gives it: a rail of
// figures, each with its change or context and its trace, beside ONE chart in the brand's ink and, where there is one, a
// quiet dashed line to compare with. A press on a figure draws it. From the lab's round 4
// (Pulse/docs/data/23-11-2026-uptime-page/lab/round/v4/Deck.tsx). On a phone, a lone last figure spans both columns.
import { useState, type CSSProperties, type ReactNode } from 'react'
import { curveLinear } from 'd3-shape'
import { motion } from 'framer-motion'
import { Card } from '@ciphera-net/facet'
import { AreaChart, Area, Grid, XAxis, YAxis, ChartTooltip } from '@/components/ui/area-chart'
import { Sparkline } from '@/components/ui/sparkline'
import { SPRING } from '@/lib/motion'
import { formatDateFullUTC, formatDateShortUTC } from '@/lib/utils/formatDate'
import { cn } from '@/lib/utils'
import { Message } from './ListCard'

const GHOST_INK = 'var(--chart-line-secondary)'
const DASH = '—'

export interface DeckItem {
  key: string
  label: string
  value: string | null
  /** The change against the period before, or nothing. */
  change?: ReactNode
  context: string
  spark: (number | null)[]
}

export interface DeckChart {
  /** The chart's name, over it on the left. */
  name: ReactNode
  points: { dateObj: Date; main: number | null; ghost?: number | null }[]
  mainLabel: string
  /** The quiet line's name, when there is one ("Previous period", "Whole answer"). */
  ghostLabel?: string
  format: (v: number | null) => string
  tip?: (v: number | null) => string
  integer?: boolean
  /** A point's label on the axis and its tooltip's title; a day's date when absent (an hour's chart names its hours). */
  axisLabel?: (d: Date) => string
  tipTitle?: (d: Date) => string
  /** Said in the plot when it has fewer than two points to draw (a chart needs two). */
  empty?: string
}

function LegendLine({ color, dash }: { color: string; dash?: string }) {
  return (
    <svg aria-hidden="true" width="16" height="8" viewBox="0 0 16 8" className="shrink-0">
      <line x1="1" y1="4" x2="15" y2="4" stroke={color} strokeWidth={dash ? 1.5 : 2} strokeDasharray={dash} strokeLinecap={dash ? undefined : 'round'} />
    </svg>
  )
}

export function Deck({ id, items, chartFor, height = 420 }: { id: string; items: DeckItem[]; chartFor: (key: string) => DeckChart; height?: number }) {
  const [metric, setMetric] = useState(items[0]?.key ?? '')
  const [showGhost, setShowGhost] = useState(true)
  const chart = chartFor(metric)
  const hasGhost = !!chart.ghostLabel && chart.points.some((p) => p.ghost != null)
  const drawGhost = hasGhost && showGhost
  const tip = chart.tip ?? chart.format
  return (
    <Card className="glass-block w-full overflow-hidden rounded-none border-white/[0.08] bg-transparent" data-uptime-block="deck" data-uptime-deck={id}>
      <div className="grid md:grid-cols-[236px_1fr] md:grid-rows-[var(--deck-h)]" style={{ '--deck-h': `${height}px` } as CSSProperties}>
        <div className="grid grid-cols-2 border-b border-neutral-800 md:flex md:flex-col md:border-b-0 md:border-r">
          {items.map((m, i) => {
            const selected = metric === m.key
            return (
              <button
                key={m.key}
                type="button"
                onClick={() => setMetric(m.key)}
                aria-pressed={selected}
                data-uptime-deck-row={m.key}
                className={cn(
                  'group relative flex-1 cursor-pointer overflow-hidden border-neutral-800 px-4 py-3 text-start transition-colors ease-apple max-md:odd:border-r max-md:[&:nth-child(-n+2)]:border-b max-md:last:odd:col-span-2 max-md:last:odd:border-r-0',
                  i > 0 && 'md:border-t',
                  selected && 'bg-neutral-800/40',
                )}
              >
                {m.spark.some((v) => v != null && v > 0) && m.spark.length >= 2 && (
                  <Sparkline
                    active={selected}
                    className="absolute bottom-0 left-0 right-0 z-0 w-full opacity-30 transition-opacity duration-base ease-apple group-hover:opacity-60"
                    height={44}
                    padBottom={2}
                    padTop={4}
                    style={{ height: 44 }}
                    values={m.spark}
                  />
                )}
                {selected && <motion.span layoutId={`uptimeDeck-${id}`} className="absolute bottom-0 left-0 top-0 z-10 w-[2px] bg-brand-orange" transition={SPRING} />}
                <div className="relative z-10">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className={cn('truncate text-[13px]', selected ? 'text-brand-ink' : 'text-neutral-400')}>{m.label}</span>
                    {m.change}
                  </div>
                  <span className={cn('mt-0.5 block text-xl font-semibold tabular-nums', m.value == null ? 'text-neutral-600' : 'text-white')}>{m.value ?? DASH}</span>
                  <span className="mt-0.5 block truncate text-[11px] text-neutral-500">{m.context}</span>
                </div>
              </button>
            )
          })}
        </div>

        <div className="flex min-w-0 flex-col">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 pt-3">
            <span className="flex items-center gap-1 text-xs font-medium text-neutral-400">{chart.name}</span>
            {hasGhost && (
              <div className="order-last flex w-full items-center gap-4 md:order-none md:ml-auto md:mr-4 md:w-auto">
                <span className="flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-neutral-400">
                  <LegendLine color="var(--chart-1)" />
                  {chart.mainLabel}
                </span>
                <button
                  type="button"
                  aria-pressed={showGhost}
                  data-legend-switch=""
                  onClick={() => setShowGhost((v) => !v)}
                  className={cn('flex items-center gap-1.5 whitespace-nowrap text-xs font-medium transition-colors ease-apple', showGhost ? 'text-neutral-400 hover:text-neutral-200' : 'text-neutral-600 hover:text-neutral-400')}
                >
                  <span className={cn('flex items-center', !showGhost && 'opacity-40')}><LegendLine color={GHOST_INK} dash="3 3" /></span>
                  {chart.ghostLabel}
                </button>
              </div>
            )}
          </div>
          <div className="min-h-[288px] flex-1 px-2.5 pb-2 pt-1" data-uptime-deck-plot="">
            {chart.points.length < 2 && chart.empty && <Message>{chart.empty}</Message>}
            {chart.points.length >= 2 && (
              <AreaChart
                data={chart.points as unknown as Record<string, unknown>[]}
                xDataKey="dateObj"
                integerYTicks={chart.integer}
                fillParent
                margin={{ top: 20, right: 20, bottom: 40, left: 56 }}
                animationDuration={400}
              >
                <Grid horizontal vertical={false} stroke="var(--chart-grid)" numTicksRows={6} />
                {drawGhost && (
                  <Area dataKey="ghost" curve={curveLinear} fill={GHOST_INK} fillOpacity={0} stroke={GHOST_INK} strokeWidth={1.5} strokeDasharray="4 4" fadeStrokeEdges={false} breakAtMissing />
                )}
                <Area dataKey="main" curve={curveLinear} fill="var(--chart-1)" fillOpacity={0.15} stroke="var(--chart-1)" strokeWidth={2} gradientToOpacity={0} fadeStrokeEdges={false} breakAtMissing />
                <XAxis numTicks={Math.min(chart.points.length, 10)} formatLabel={(d) => (chart.axisLabel ?? formatDateShortUTC)(d)} />
                <YAxis numTicks={6} formatValue={(v) => chart.format(v)} />
                <ChartTooltip
                  showDatePill={false}
                  title={(point) => (chart.tipTitle ?? formatDateFullUTC)(point.dateObj instanceof Date ? point.dateObj : new Date(point.dateObj as string))}
                  rows={(point) => {
                    const current = { color: 'var(--chart-1)', label: chart.mainLabel, value: tip(point.main as number | null) }
                    if (!drawGhost) return [current]
                    return [current, { color: GHOST_INK, label: chart.ghostLabel as string, value: tip((point.ghost as number | null | undefined) ?? null) }]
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
