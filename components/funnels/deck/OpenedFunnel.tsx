'use client'

// An opened funnel on the new Funnels page (beta new-funnels, 01-12-2026, rulings R140, R141, R144, R145): B, the
// deck. A rail of four figures switches the view beside it; two blocks under it break the funnel down. The funnel's
// actions sit once, in a line above the deck (X1, ruling R150). The Conversion view's columns are shared with the
// dashboard's Funnels block (DeckParts, R152).
//
// No Biggest drop here or in the strip (R147, 02-12-2026). Time to convert draws T1, "How long it took" (R156): the
// completions by how long they took, from the server's convert_times.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { curveLinear } from 'd3-shape'
import {
  ArrowDown, ArrowRight, FileText, Funnel as FunnelIcon, House, Lightning, Path, PencilSimple,
  SignIn, Target, Timer, Trash,
} from '@phosphor-icons/react'
import { buttonVariants } from '@ciphera-net/facet'
import { AreaChart, Area, Grid, XAxis, YAxis, ChartTooltip } from '@/components/ui/area-chart'
import { RailDelta } from '@/components/funnels/FunnelRail'
import { formatFunnelPct } from '@/components/funnels/FunnelColumns'
import DayBars from '@/components/pages/list/DayBars'
import { PREV_DASH, PREV_INK } from '@/components/pages/list/PageTrend'
import { SkeletonLine } from '@/components/skeletons'
import { beforeState } from '@/components/pages/list/before'
import { ErrorCard } from '@/components/ui/ErrorCard'
import type { DimensionFilter } from '@/lib/filters'
import type { Funnel, FunnelStats, FunnelStep } from '@/lib/api/funnels'
import { useFunnelStats, useFunnelTrends } from '@/lib/swr/dashboard'
import { formatCompactNumber, formatNumber } from '@/lib/utils/format'
import { formatDateFullUTC, formatDateShortUTC } from '@/lib/utils/formatDate'
import type { PctChangeResult } from '@/lib/utils/pctChange'
import { cn } from '@/lib/utils'
import { railBefore, StepColumns, StepTarget } from './DeckParts'
import { LeftBlock, WhoBlock, type BlockRange } from './FunnelBlocks'
import { completedSeries, figuresOf, formatDuration, share, stepName, stepTarget } from './model'
import { VisitsLine } from './visits'
import { Own } from '@/lib/own-words'

const DASH = '—'
const LINE = 'border-white/[0.08]'

export interface FunnelActions {
  onEdit?: () => void
  onDelete?: () => void
  journeysHref?: string | null
}

type Metric = 'conversion' | 'entered' | 'completed' | 'time'

export default function OpenedFunnel({ range, prev, funnel, actions, onFilter }: {
  range: BlockRange
  prev: { start: string; end: string } | null
  funnel: Funnel
  actions: FunnelActions
  onFilter?: (f: DimensionFilter) => void
}) {
  const now = useFunnelStats(range.siteId, funnel.id, range.start, range.end, range.filters, range.period)
  const before = useFunnelStats(prev ? range.siteId : '', funnel.id, prev?.start ?? '', prev?.end ?? '', range.filters)
  const trends = useFunnelTrends(range.siteId, funnel.id, range.start, range.end, range.filters, 0, range.period)
  const prevTrends = useFunnelTrends(prev ? range.siteId : '', funnel.id, prev?.start ?? '', prev?.end ?? '', range.filters, 0)
  const [metric, setMetric] = useState<Metric>('conversion')
  const [picked, setStep] = useState<number | null>(null)
  const st = now.data
  // A pressed step that no longer exists (the funnel was edited) counts as none, rather than pointing past the end.
  const step = picked != null && st && picked < st.steps.length ? picked : null
  // The period before, as the Pages page keeps it: loading draws the loading mark, a failed read says so.
  const beforeIs = beforeState(Boolean(prev), before.data, before.error)
  const beforeStats = beforeIs === 'ready' ? before.data : undefined
  const f = figuresOf(st, beforeStats)
  const pick = (m: Metric) => setMetric(m)
  const leftAt = step != null && st && step > 0 ? step - 1 : f.drop?.at ?? 0
  const rail: { key: Metric; icon: ReactNode; name: string; value: string; change?: PctChangeResult; invert?: boolean; context: string | null }[] = [
    { key: 'conversion', icon: <FunnelIcon aria-hidden="true" />, name: 'Conversion', value: f.conversion == null ? DASH : formatFunnelPct(f.conversion), change: f.conversionChange, context: f.entered != null && f.completed != null ? `${formatNumber(f.completed)} of ${formatNumber(f.entered)} completed` : DASH },
    { key: 'entered', icon: <SignIn aria-hidden="true" />, name: 'Entered', value: f.entered == null ? DASH : formatNumber(f.entered), change: f.enteredChange, context: railBefore(beforeIs, beforeStats?.steps[0]?.visitors) },
    { key: 'completed', icon: <Target aria-hidden="true" />, name: 'Completed', value: f.completed == null ? DASH : formatNumber(f.completed), change: f.completedChange, context: railBefore(beforeIs, beforeStats ? beforeStats.steps[beforeStats.steps.length - 1]?.visitors : undefined) },
    { key: 'time', icon: <Timer aria-hidden="true" />, name: 'Time to convert', value: formatDuration(st?.median_convert_seconds), context: 'median, first step to last' },
  ]
  const heading = metric === 'conversion' ? 'The steps' : metric === 'entered' ? 'Entered a day' : metric === 'completed' ? 'Completed a day' : 'How long completing took'

  if (now.error && !st) {
    // F5: the error card only with nothing to show.
    return <div className="p-6"><ErrorCard title="Couldn't load this funnel" description="The rest of the page is unaffected." onRetry={() => { void now.mutate() }} /></div>
  }
  return (
    <div data-funnel-open={funnel.id}>
      <ActionsLine funnel={funnel} actions={actions} />
      <div className="grid cq-[800px]:grid-cols-[236px_minmax(0,1fr)]">
        <div className={`grid grid-cols-2 border-b ${LINE} cq-[800px]:grid-cols-1 cq-[800px]:border-b-0 cq-[800px]:border-r`} data-funnel-rail="">
          {rail.map((r, i) => {
            const on = metric === r.key
            return (
              <button key={r.key} type="button" onClick={() => pick(r.key)} aria-pressed={on} className={cn('relative min-w-0 border-white/[0.08] px-4 py-3 text-left transition-colors duration-fast ease-apple hover:bg-white/[0.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-orange', i < rail.length - 2 && 'border-b', i === rail.length - 2 && 'cq-[800px]:border-b', on && 'bg-white/[0.04]')} data-funnel-rail-cell={r.key}>
                {on && <span className="absolute inset-y-0 left-0 w-0.5 bg-brand-orange" aria-hidden="true" />}
                <span className="flex items-center justify-between gap-2">
                  <span className={cn('flex min-w-0 items-center gap-2 text-[13px] [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0', on ? 'text-white' : 'text-neutral-400')}>{r.icon}<span className="truncate">{r.name}</span></span>
                  {r.change !== undefined && <span className="hidden shrink-0 cq-[550px]:inline-flex"><RailDelta change={r.change ?? null} invert={r.invert} /></span>}
                </span>
                <span className="mt-0.5 flex items-baseline justify-between gap-2">
                  <span className="text-xl font-semibold tabular-nums text-white">{st ? r.value : <SkeletonLine className="h-6 w-16" />}</span>
                  {r.change !== undefined && <span className="shrink-0 cq-[550px]:hidden"><RailDelta change={r.change ?? null} invert={r.invert} /></span>}
                </span>
                <span className="mt-0.5 block text-[11px] text-neutral-500">{st ? r.context ?? <SkeletonLine className="mt-1 h-2.5 w-24 max-w-full" /> : ''}</span>
              </button>
            )
          })}
        </div>
        <div className="flex min-w-0 flex-col">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 pt-3">
            <span className="text-xs font-medium text-neutral-400">{heading}</span>
            {(metric === 'entered' || metric === 'completed') && prev && <Legend />}
          </div>
          {/* Every view fills the deck's height, never less than 300 px (R145). */}
          <div className="flex min-h-[300px] flex-1 flex-col px-4 pb-4 pt-2">
            {!st ? <SkeletonLine className="h-full min-h-[280px] w-full" />
              : metric === 'entered' || metric === 'completed' ? (
                <div className="flex min-h-[300px] flex-1 flex-col">
                  <Trend metric={metric} trends={trends.data} prevTrends={prev ? prevTrends.data : undefined} />
                </div>
              )
                : metric === 'time' ? <TimeHistogram stats={st} />
                    : (
                      <>
                        <div className="hidden flex-1 flex-col cq-[960px]:flex"><StepColumns stats={st} step={step} onStep={(i) => setStep(step === i ? null : i)} /></div>
                        <div className="cq-[960px]:hidden"><StepRows stats={st} step={step} onStep={(i) => setStep(step === i ? null : i)} onLeft={(i) => setStep(i + 1)} /></div>
                      </>
                    )}
            {now.error && st && <p className="pt-2 text-[11px] text-neutral-500">{"Couldn't refresh. These are the last numbers loaded."}</p>}
          </div>
        </div>
      </div>
      {st && (
        <div className={`grid border-t ${LINE} cq-[800px]:grid-cols-2`}>
          <div className={`border-b ${LINE} cq-[800px]:border-b-0 cq-[800px]:border-r`}><WhoBlock range={range} funnelId={funnel.id} stats={st} step={step} onFilter={onFilter} /></div>
          <LeftBlock stats={st} step={leftAt} />
        </div>
      )}
    </div>
  )
}

// ── The actions: once per funnel, above the deck (round 4's X1) ─────────────────────────────────────────────────

const glyphOf = (step: FunnelStep) => (step.category === 'event' ? <Lightning aria-hidden="true" /> : step.value === '/' ? <House aria-hidden="true" /> : <FileText aria-hidden="true" />)

function ActionsLine({ funnel, actions }: { funnel: Funnel; actions: FunnelActions }) {
  const items: { key: string; icon: ReactNode; label: string; hint: string; run?: () => void; href?: string; danger?: boolean }[] = [
    ...(actions.onEdit ? [{ key: 'edit', icon: <PencilSimple aria-hidden="true" />, label: 'Edit funnel', hint: 'Change its name and its steps', run: actions.onEdit }] : []),
    ...(actions.journeysHref ? [{ key: 'journeys', icon: <Path aria-hidden="true" />, label: 'Journeys from here', hint: 'Where visitors go from the first step, on the Journeys page', href: actions.journeysHref }] : []),
    ...(actions.onDelete ? [{ key: 'delete', icon: <Trash aria-hidden="true" />, label: 'Delete', hint: 'Delete this funnel', run: actions.onDelete, danger: true }] : []),
  ]
  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 border-b px-4 py-2 ${LINE}`} data-funnel-actions="">
      {/* The steps never cut: a long funnel takes a second line. */}
      <span className="flex min-w-0 flex-1 basis-[240px] flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] text-neutral-400">
        {/* R177: which visits the funnel counts, at the head of its steps. */}
        <VisitsLine funnel={funnel} />
        {funnel.steps.map((st, i) => (
          <span key={i} className="inline-flex items-center gap-1.5 whitespace-nowrap">
            {i > 0 && <ArrowRight className="h-3 w-3 shrink-0 text-neutral-600" aria-hidden="true" />}
            <Own>{stepName(st)}</Own>
          </span>
        ))}
      </span>
      {items.length > 0 && (
        <span className="flex min-w-0 flex-wrap items-center gap-0.5">
          {items.map((a) => {
            const cls = cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'h-8 gap-1.5 px-2 text-[13px] font-normal [&_svg]:size-3.5', a.danger ? 'text-red-400 hover:text-red-300 [&_svg]:text-red-400' : 'text-neutral-300 [&_svg]:text-muted-foreground')
            return a.href
              ? <a key={a.key} href={a.href} title={a.hint} className={cls} data-funnel-action={a.key}>{a.icon}<span className="whitespace-nowrap">{a.label}</span></a>
              : <button key={a.key} type="button" title={a.hint} onClick={a.run} className={cls} data-funnel-action={a.key}>{a.icon}<span className="whitespace-nowrap">{a.label}</span></button>
          })}
        </span>
      )}
    </div>
  )
}

// ── The views ─────────────────────────────────────────────────────────────────────────────────────────────────────

function Legend() {
  return (
    <span className="flex items-center gap-4 text-xs font-medium text-neutral-400">
      <span className="flex items-center gap-1.5"><svg width="16" height="2" aria-hidden="true"><line x1="0" y1="1" x2="16" y2="1" stroke="var(--chart-1)" strokeWidth="2" /></svg>This period</span>
      <span className="flex items-center gap-1.5"><svg width="16" height="2" aria-hidden="true"><line x1="0" y1="1" x2="16" y2="1" stroke={PREV_INK} strokeWidth="1.5" strokeDasharray={PREV_DASH} /></svg>Previous period</span>
    </span>
  )
}

type Trends = { dates: string[]; entered: number[]; completed?: (number | null)[] }
/** Entered or Completed a day on the app's chart (zero-based, R145), this period and the one before dashed. */
function Trend({ metric, trends, prevTrends }: { metric: 'entered' | 'completed'; trends?: Trends; prevTrends?: Trends }) {
  const series = (t?: Trends) => (!t ? null : metric === 'entered' ? t.entered : completedSeries(t))
  const cur = series(trends), before = series(prevTrends)
  const points = useMemo(() => (!trends || !cur ? [] : trends.dates.map((d, i) => ({
    dateObj: new Date(`${d.slice(0, 10)}T00:00:00Z`),
    value: cur[i] ?? null,
    prev: before?.[i] ?? null,
    prevDateObj: prevTrends && i < prevTrends.dates.length ? new Date(`${prevTrends.dates[i].slice(0, 10)}T00:00:00Z`) : null,
  }))), [trends, prevTrends, cur, before])
  if (!trends) return <SkeletonLine className="h-full min-h-[280px] w-full" />
  // F11: Completed a day is the server's own count; an answer without it says so rather than rebuild it from a rate.
  if (!cur) return <div className="flex flex-1 items-center justify-center text-xs text-neutral-500">Completed a day is not available for this range yet.</div>
  const n = points.length
  if (n < 2) return <div className="flex flex-1 items-center justify-center text-xs text-neutral-500">Not enough days in this range</div>
  const label = metric === 'entered' ? 'Entered' : 'Completed'
  const fmt = (v: number | null) => (v == null ? DASH : formatNumber(v))
  return (
    <AreaChart data={points as unknown as Record<string, unknown>[]} xDataKey="dateObj" fillParent margin={{ top: 16, right: 16, bottom: 36, left: 46 }} animationDuration={400}>
      <Grid horizontal vertical={false} stroke="var(--chart-grid)" numTicksRows={4} />
      {before && <Area dataKey="prev" curve={curveLinear} fill={PREV_INK} fillOpacity={0} stroke={PREV_INK} strokeWidth={1.5} strokeDasharray={PREV_DASH} fadeStrokeEdges={false} breakAtMissing />}
      <Area dataKey="value" curve={curveLinear} fill="var(--chart-1)" fillOpacity={0.15} stroke="var(--chart-1)" strokeWidth={2} gradientToOpacity={0} fadeStrokeEdges={false} breakAtMissing />
      <XAxis numTicks={Math.min(n, 8)} formatLabel={(d) => formatDateShortUTC(d)} />
      <YAxis numTicks={4} formatValue={(v) => formatCompactNumber(v)} />
      <ChartTooltip
        showDatePill={false}
        title={(p) => formatDateFullUTC(p.dateObj instanceof Date ? p.dateObj : new Date(String(p.dateObj)))}
        rows={(p) => {
          const pd = p.prevDateObj instanceof Date ? p.prevDateObj : null
          return [
            { color: 'var(--chart-1)', label, value: fmt(p.value as number | null) },
            ...(before ? [{ color: PREV_INK, label: pd ? formatDateFullUTC(pd) : 'Previous period', value: fmt(p.prev as number | null) }] : []),
          ]
        }}
      />
    </AreaChart>
  )
}

/** Conversion on a narrower list: each step a track of its share of those who entered, what happened between two. */
function StepRows({ stats, step, onStep, onLeft }: { stats: FunnelStats; step: number | null; onStep: (i: number) => void; onLeft: (i: number) => void }) {
  const first = stats.steps[0]?.visitors ?? 0
  return (
    <div data-funnel-steps="">
      {stats.steps.map((st, i) => {
        const next = stats.steps[i + 1]
        const went = next && st.visitors > 0 ? share(next.visitors, st.visitors) : null
        const on = step === i
        return (
          <div key={i}>
            <button type="button" onClick={() => onStep(i)} aria-pressed={on} className={cn('interactive-row relative -mx-2 flex h-11 w-[calc(100%+1rem)] items-center gap-2 rounded-none px-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-orange cq-[480px]:gap-3', on && 'bg-white/[0.04]')} data-funnel-step={i}>
              <span className={cn('w-4 shrink-0 text-right text-xs tabular-nums', on ? 'text-brand-ink' : 'text-neutral-500')}>{i + 1}</span>
              <span className="shrink-0 text-neutral-500 [&>svg]:h-4 [&>svg]:w-4">{glyphOf(st.step)}</span>
              <span className="flex w-[34%] min-w-0 shrink-0 flex-col cqmax-[479.98px]:w-[42%]">
                <span className="truncate text-sm text-white" title={stepName(st.step)} translate="no">{stepName(st.step)}</span>
                <span className="truncate text-[11px] text-neutral-500" title={stepTarget(st.step)}><StepTarget step={st.step} /></span>
              </span>
              <span className="relative h-2.5 min-w-0 flex-1 bg-white/[0.05]" data-funnel-bar="">
                <span className="absolute inset-y-0 left-0 bg-brand-orange/80" style={{ width: `${Math.max(0.6, share(st.visitors, first))}%` }} />
              </span>
              <span className="w-[72px] shrink-0 text-right text-sm font-semibold tabular-nums text-white cqmax-[479.98px]:w-[60px]">{formatNumber(st.visitors)}</span>
              {/* Not on a phone-narrow list, where it overran the panel; the share reads in the line under the step. */}
              <span className="w-12 shrink-0 text-right text-xs tabular-nums text-neutral-400 cqmax-[479.98px]:hidden">{formatFunnelPct(share(st.visitors, first))}</span>
            </button>
            {next && (
              <div className="flex h-7 items-center gap-2 pl-[34px] text-[11px] text-neutral-500">
                <ArrowDown className="h-3 w-3 shrink-0 text-neutral-600" aria-hidden="true" />
                <span><span className="tabular-nums text-neutral-300">{went == null ? DASH : formatFunnelPct(went)}</span> went on</span>
                <span className="text-neutral-700">·</span>
                <button type="button" onClick={() => onLeft(i)} className="tabular-nums transition-colors duration-fast ease-apple hover:text-white">{formatCompactNumber(st.visitors - next.visitors)} left</button>
                <span className="text-neutral-700">·</span>
                <span className="tabular-nums">{formatDuration(next.median_step_seconds)} between</span>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

// Round durations the axis may name, from ten seconds to two days.
const NICE = [10, 20, 30, 60, 120, 180, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800]

/** The element's height, kept as it resizes: the bars fill the deck's height (R145). */
function useHeight<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [h, setH] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const fit = () => setH(el.clientHeight)
    fit()
    const watch = new ResizeObserver(fit)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  return [ref, h] as const
}

/**
 * Time to convert, T1 "How long it took" (R156): the completions by how long they took, in the twelve bins the server
 * sends (evenly spaced on a log scale between the 2nd and the 98th percentile, the tails in the end bins). Drawn by the
 * Pages rows' own DayBars, taller, so a bar answers a hover with its range and its visitors; the median is marked.
 */
export function TimeHistogram({ stats }: { stats: FunnelStats }) {
  const t = stats.convert_times
  const [box, h] = useHeight<HTMLDivElement>()
  if (!t || t.counts.length < 2 || t.edges_seconds.length !== t.counts.length + 1) {
    return <div className="flex min-h-[300px] flex-1 items-center justify-center text-xs text-neutral-500" data-funnel-view="time">Not enough completions in this period to show how long they took.</div>
  }
  const edges = t.edges_seconds
  const n = t.counts.length
  const labels = t.counts.map((_, i) => (i === 0 ? `Under ${formatDuration(edges[1])}` : i === n - 1 ? `${formatDuration(edges[n - 1])} or longer` : `${formatDuration(edges[i])} to ${formatDuration(edges[i + 1])}`))
  const lo = Math.log(edges[0]), hi = Math.log(edges[n])
  const at = (s: number) => Math.min(1, Math.max(0, (Math.log(Math.max(s, edges[0])) - lo) / (hi - lo)))
  const ticks = NICE.filter((x) => x > edges[1] && x < edges[n - 1])
  const med = at(t.p50_seconds)
  return (
    <div className="flex min-h-[300px] flex-1 flex-col" data-funnel-view="time">
      <div className="relative h-6 shrink-0">
        <span className={cn('absolute top-0 whitespace-nowrap text-xs font-medium text-white', med > 0.8 ? '-translate-x-full' : med > 0.2 ? '-translate-x-1/2' : '')} style={{ left: `${med * 100}%` }} data-time-median="">
          Half within {formatDuration(t.p50_seconds)}
        </span>
      </div>
      <div ref={box} className="relative min-h-[200px] flex-1">
        {h > 0 && <DayBars values={t.counts} hours={labels} kind="day" buckets={[]} live={false} height={h} unit={{ one: 'visitor', many: 'visitors' }} className="w-full" />}
        <span className="pointer-events-none absolute inset-y-0 w-px bg-white/70" style={{ left: `${med * 100}%` }} aria-hidden="true" />
      </div>
      <div className="relative mt-1.5 h-4 shrink-0 text-[11px] tabular-nums text-neutral-500" aria-hidden="true">
        {ticks.map((x) => <span key={x} className="absolute -translate-x-1/2" style={{ left: `${at(x) * 100}%` }}>{formatDuration(x)}</span>)}
      </div>
      <p className="mt-3 text-[11px] text-neutral-500">
        Half of the {formatNumber(t.count)} who completed took less than {formatDuration(t.p50_seconds)}, and nine in ten less than {formatDuration(t.p90_seconds)}.
      </p>
    </div>
  )
}
