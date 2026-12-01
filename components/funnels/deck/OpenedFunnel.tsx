'use client'

// An opened funnel on the new Funnels page (beta new-funnels, 01-12-2026, rulings R140, R141, R144, R145): B, the
// deck. A rail of five figures switches the view beside it; two blocks under it break the funnel down. The funnel's
// actions sit once, in a line above the deck (round 4's X1, the recommended answer, until round 4 is decided).
//
// Time to convert and Biggest drop draw round 4's answers that need no new read (T2 Step by step, D2 Every drop,
// ranked) until rounds 4 and 5 are decided: each is one component, swapped when the choice is made.

import { useMemo, useState, type ReactNode } from 'react'
import { curveLinear } from 'd3-shape'
import {
  ArrowDown, ArrowRight, Copy, CopySimple, FileText, Funnel as FunnelIcon, House, Lightning, Path, PencilSimple,
  SignIn, Target, Timer, Trash, TrendDown,
} from '@phosphor-icons/react'
import { buttonVariants } from '@ciphera-net/facet'
import { AreaChart, Area, Grid, XAxis, YAxis, ChartTooltip } from '@/components/ui/area-chart'
import { CascadeGroup, CascadeRow, RowBar } from '@/components/dashboard/Cascade'
import { DIMENSION_ROW, ROW_NUMBER } from '@/components/dashboard/MetricRowStat'
import { RailDelta } from '@/components/funnels/FunnelRail'
import { formatFunnelPct } from '@/components/funnels/FunnelColumns'
import { PREV_DASH, PREV_INK } from '@/components/pages/list/PageTrend'
import { SkeletonLine } from '@/components/skeletons'
import { beforeLine, beforeState, NOT_MEASURED_BEFORE, type BeforeState } from '@/components/pages/list/before'
import { ErrorCard } from '@/components/ui/ErrorCard'
import type { DimensionFilter } from '@/lib/filters'
import type { Funnel, FunnelStats, FunnelStep } from '@/lib/api/funnels'
import { useFunnelStats, useFunnelTrends } from '@/lib/swr/dashboard'
import { formatCompactNumber, formatNumber } from '@/lib/utils/format'
import { formatDateFullUTC, formatDateShortUTC } from '@/lib/utils/formatDate'
import { guardedPointChange, type PctChangeResult } from '@/lib/utils/pctChange'
import { cn } from '@/lib/utils'
import { LeftBlock, WhoBlock, type BlockRange } from './FunnelBlocks'
import { completedSeries, figuresOf, formatDuration, repeatedMoves, share, stepName, stepTarget } from './model'

const DASH = '—'
const LINE = 'border-white/[0.08]'

export interface FunnelActions {
  onEdit?: () => void
  onDuplicate?: () => void
  onCopy?: () => void
  onDelete?: () => void
  journeysHref?: string | null
}

type Metric = 'conversion' | 'entered' | 'completed' | 'time' | 'drop'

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
  const pick = (m: Metric) => { setMetric(m); if (m === 'drop' && f.drop) setStep(f.drop.at + 1) }
  const leftAt = step != null && st && step > 0 ? step - 1 : f.drop?.at ?? 0
  const rail: { key: Metric; icon: ReactNode; name: string; value: string; change?: PctChangeResult; invert?: boolean; context: string | null }[] = [
    { key: 'conversion', icon: <FunnelIcon aria-hidden="true" />, name: 'Conversion', value: f.conversion == null ? DASH : formatFunnelPct(f.conversion), change: f.conversionChange, context: f.entered != null && f.completed != null ? `${formatNumber(f.completed)} of ${formatNumber(f.entered)} completed` : DASH },
    { key: 'entered', icon: <SignIn aria-hidden="true" />, name: 'Entered', value: f.entered == null ? DASH : formatNumber(f.entered), change: f.enteredChange, context: railBefore(beforeIs, beforeStats?.steps[0]?.visitors) },
    { key: 'completed', icon: <Target aria-hidden="true" />, name: 'Completed', value: f.completed == null ? DASH : formatNumber(f.completed), change: f.completedChange, context: railBefore(beforeIs, beforeStats ? beforeStats.steps[beforeStats.steps.length - 1]?.visitors : undefined) },
    { key: 'time', icon: <Timer aria-hidden="true" />, name: 'Time to convert', value: formatDuration(st?.median_convert_seconds), context: 'median, first step to last' },
    { key: 'drop', icon: <TrendDown aria-hidden="true" />, name: 'Biggest drop', value: f.drop ? `${f.drop.pct}%` : DASH, invert: true, context: f.drop && st ? `${formatNumber(f.drop.lost)} left after ${stepName(st.steps[f.drop.at].step)}` : 'nobody left between steps' },
  ]
  const heading = metric === 'conversion' ? 'The steps' : metric === 'entered' ? 'Entered a day' : metric === 'completed' ? 'Completed a day' : metric === 'time' ? 'Each move between steps' : 'Every drop, the biggest first'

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
              <button key={r.key} type="button" onClick={() => pick(r.key)} aria-pressed={on} className={cn('relative min-w-0 border-white/[0.08] px-4 py-3 text-left transition-colors duration-fast ease-apple hover:bg-white/[0.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-orange', i < rail.length - 1 && 'border-b', on && 'bg-white/[0.04]')} data-funnel-rail-cell={r.key}>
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
                : metric === 'time' ? <StepWaits stats={st} />
                  : metric === 'drop' ? <RankedDrops stats={st} before={beforeStats} step={step} onStep={setStep} />
                    : (
                      <>
                        <div className="hidden flex-1 flex-col cq-[960px]:flex"><Columns stats={st} step={step} onStep={(i) => setStep(step === i ? null : i)} /></div>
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

/**
 * The line under a rail figure about the period before, in the Pages page's words (components/pages/list/before.ts):
 * null while it loads, where the loading mark is drawn, and never a dash in a sentence.
 */
function railBefore(state: BeforeState, v: number | undefined): string | null {
  return beforeLine(state, v == null ? null : formatNumber(v), 'no period before', NOT_MEASURED_BEFORE)
}

// ── The actions: once per funnel, above the deck (round 4's X1) ─────────────────────────────────────────────────

const glyphOf = (step: FunnelStep) => (step.category === 'event' ? <Lightning aria-hidden="true" /> : step.value === '/' ? <House aria-hidden="true" /> : <FileText aria-hidden="true" />)

function ActionsLine({ funnel, actions }: { funnel: Funnel; actions: FunnelActions }) {
  const items: { key: string; icon: ReactNode; label: string; hint: string; run?: () => void; href?: string; danger?: boolean }[] = [
    ...(actions.onEdit ? [{ key: 'edit', icon: <PencilSimple aria-hidden="true" />, label: 'Edit funnel', hint: 'Change its name and its steps', run: actions.onEdit }] : []),
    ...(actions.onDuplicate ? [{ key: 'copy', icon: <Copy aria-hidden="true" />, label: 'Make a copy', hint: 'A copy on this site, to try a change and keep this one as it is', run: actions.onDuplicate }] : []),
    ...(actions.onCopy ? [{ key: 'site', icon: <CopySimple aria-hidden="true" />, label: 'Copy to another site', hint: 'The same steps on another site of your team', run: actions.onCopy }] : []),
    ...(actions.journeysHref ? [{ key: 'journeys', icon: <Path aria-hidden="true" />, label: 'Journeys from here', hint: 'Where visitors go from the first step, on the Journeys page', href: actions.journeysHref }] : []),
    ...(actions.onDelete ? [{ key: 'delete', icon: <Trash aria-hidden="true" />, label: 'Delete', hint: 'Delete this funnel', run: actions.onDelete, danger: true }] : []),
  ]
  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 border-b px-4 py-2 ${LINE}`} data-funnel-actions="">
      {/* The steps never cut: a long funnel takes a second line. */}
      <span className="flex min-w-0 flex-1 basis-[240px] flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] text-neutral-400">
        {funnel.steps.map((st, i) => (
          <span key={i} className="inline-flex items-center gap-1.5 whitespace-nowrap">
            {i > 0 && <ArrowRight className="h-3 w-3 shrink-0 text-neutral-600" aria-hidden="true" />}
            {stepName(st)}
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

/** Conversion: one column a step, its share of those who entered; between two columns, the drop and the time. */
function Columns({ stats, step, onStep }: { stats: FunnelStats; step: number | null; onStep: (i: number) => void }) {
  const first = stats.steps[0]?.visitors ?? 0
  const n = stats.steps.length
  return (
    <div className="flex min-h-[300px] flex-1 items-stretch" data-funnel-columns="">
      {stats.steps.map((st, i) => {
        const h = share(st.visitors, first)
        const next = stats.steps[i + 1]
        const on = step === i
        return (
          <div key={i} className="flex min-w-0 flex-1 items-stretch">
            <button type="button" onClick={() => onStep(i)} aria-pressed={on} className="group flex min-w-0 flex-1 flex-col rounded-none px-1 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-orange" data-funnel-column={i}>
              <span className="flex items-baseline gap-1.5 pb-1.5">
                <span className="text-lg font-semibold tabular-nums text-white">{formatCompactNumber(st.visitors)}</span>
                <span className="text-xs tabular-nums text-neutral-500">{formatFunnelPct(h)}</span>
              </span>
              <span className={cn('relative flex-1 transition-colors duration-fast ease-apple', on ? 'bg-white/[0.08]' : 'bg-white/[0.04] group-hover:bg-white/[0.06]')}>
                <span className={cn('absolute inset-x-0 bottom-0', on ? 'bg-brand-orange' : 'bg-brand-orange/75')} style={{ height: `${Math.max(0.8, h)}%` }} />
              </span>
              <span className="flex min-w-0 items-center gap-1.5 pt-2">
                <span className={cn('text-xs tabular-nums', on ? 'text-brand-ink' : 'text-neutral-500')}>{i + 1}</span>
                <span className="truncate text-sm text-white" title={stepName(st.step)}>{stepName(st.step)}</span>
              </span>
              <span className="truncate pl-4 text-[11px] text-neutral-500" title={stepTarget(st.step)}>{stepTarget(st.step)}</span>
            </button>
            {next && i < n - 1 && (
              <span className="flex w-14 shrink-0 flex-col items-center justify-center gap-0.5 text-center">
                <span className="text-xs font-medium tabular-nums text-red-400">−{formatFunnelPct(share(st.visitors - next.visitors, st.visitors))}</span>
                <span className="text-[10px] tabular-nums text-neutral-500">{formatDuration(next.median_step_seconds)}</span>
              </span>
            )}
          </div>
        )
      })}
    </div>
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
                <span className="truncate text-sm text-white" title={stepName(st.step)}>{stepName(st.step)}</span>
                <span className="truncate text-[11px] text-neutral-500" title={stepTarget(st.step)}>{stepTarget(st.step)}</span>
              </span>
              <span className="relative h-2.5 min-w-0 flex-1 bg-white/[0.05]">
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

/**
 * A step's name in a move's row. Where two moves of the funnel would read alike (a repeated step: repeatedMoves), each
 * of their names carries its step's number before it, as the deck's columns draw it, so no two rows read the same.
 */
function MoveStep({ step, n, numbered }: { step: FunnelStep; n: number; numbered: boolean }) {
  const name = <span className="truncate" title={stepName(step)}>{stepName(step)}</span>
  if (!numbered) return name
  return (
    <span className="flex min-w-0 items-center gap-1.5" data-move-step={n}>
      <span className="text-xs tabular-nums text-neutral-500">{n}</span>
      {name}
    </span>
  )
}

/** Time to convert, until round 4 is decided: each move's median wait on one scale, the slowest named. */
export function StepWaits({ stats }: { stats: FunnelStats }) {
  const numbered = repeatedMoves(stats.steps.map((st) => st.step))
  const gaps = stats.steps.slice(1).map((st, i) => ({ from: stats.steps[i], to: st, secs: st.median_step_seconds ?? null }))
  const max = Math.max(1, ...gaps.map((g) => g.secs ?? 0))
  const slow = gaps.reduce((b, g, i) => (g.secs != null && (b < 0 || g.secs > (gaps[b].secs ?? 0)) ? i : b), -1)
  return (
    <div className="flex min-h-[300px] flex-1 flex-col" data-funnel-view="time">
      <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-neutral-500">
        <span>From one step to the next</span>
        <span className="w-[84px] text-right">Median wait</span>
      </div>
      <CascadeGroup flipKey={stats.funnel_id} className="space-y-2">
        {gaps.map((g, i) => (
          <CascadeRow key={i} index={i}>
            <div className={cn('interactive-row', DIMENSION_ROW, 'h-12')}>
              <RowBar width={g.secs != null ? (g.secs / max) * 70 : 0} index={i} />
              <span className="relative flex min-w-0 flex-1 flex-col text-sm text-white cq-[550px]:flex-row cq-[550px]:items-center cq-[550px]:gap-2">
                <MoveStep step={g.from.step} n={i + 1} numbered={numbered.has(i)} />
                <span className="flex min-w-0 items-center gap-2">
                  <ArrowRight className="h-3 w-3 shrink-0 text-neutral-500" aria-hidden="true" />
                  <MoveStep step={g.to.step} n={i + 2} numbered={numbered.has(i)} />
                  {i === slow && gaps.length > 1 && <span className="ml-1 shrink-0 text-[11px] font-medium text-brand-ink">slowest</span>}
                </span>
              </span>
              <span className="relative ml-4 w-[84px] text-right text-sm font-semibold tabular-nums text-white">{formatDuration(g.secs)}</span>
            </div>
          </CascadeRow>
        ))}
      </CascadeGroup>
      <div className={`mt-auto flex items-baseline justify-between gap-4 border-t pt-3 ${LINE}`}>
        <span className="text-sm text-neutral-400">From the first step to the last</span>
        <span className="text-xl font-semibold tabular-nums text-white">{formatDuration(stats.median_convert_seconds)}</span>
      </div>
      <p className="mt-1 text-[11px] text-neutral-500">Each time is the median of the visitors who made that move. Medians do not add up, so the moves need not sum to the whole.</p>
    </div>
  )
}

/** Biggest drop, until round 4 is decided: each move's leavers, the biggest first, with the change. */
export function RankedDrops({ stats, before, step, onStep }: { stats: FunnelStats; before?: FunnelStats; step: number | null; onStep: (i: number) => void }) {
  const numbered = repeatedMoves(stats.steps.map((st) => st.step))
  const rows = stats.steps.slice(0, -1).map((st, i) => {
    const next = stats.steps[i + 1]
    const lost = Math.max(0, st.visitors - next.visitors)
    const rate = share(lost, st.visitors)
    const p = before?.steps[i], pn = before?.steps[i + 1]
    const prate = p && pn && p.visitors > 0 ? share(p.visitors - pn.visitors, p.visitors) : null
    return { at: i, from: st, to: next, lost, rate, change: st.visitors > 0 && prate != null && p ? guardedPointChange(rate, prate, p.visitors) : null }
  }).sort((a, b) => b.lost - a.lost)
  const max = Math.max(1, ...rows.map((r) => r.lost))
  return (
    <div className="flex min-h-[300px] flex-1 flex-col" data-funnel-view="drop">
      <div className="mb-1 flex items-center justify-between gap-2 text-[11px] font-medium text-neutral-500">
        <span>Left between</span>
        <span className="flex items-center gap-2">
          <span className="hidden w-[84px] text-right cq-[550px]:inline">Left</span>
          <span className="w-12 text-right cq-[550px]:w-[84px]"><span className="cq-[550px]:hidden">Share</span><span className="hidden cq-[550px]:inline">Of those there</span></span>
          <span className="w-14 text-right">Change</span>
        </span>
      </div>
      <CascadeGroup flipKey={stats.funnel_id} className="space-y-2">
        {rows.map((r, i) => (
          <CascadeRow key={r.at} index={i}>
            <button type="button" onClick={() => onStep(r.at + 1)} aria-pressed={step === r.at + 1} className={cn('interactive-row', DIMENSION_ROW, 'h-auto w-[calc(100%+1rem)] cursor-pointer py-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-orange cq-[550px]:h-12 cq-[550px]:py-0', step === r.at + 1 && 'bg-white/[0.04]')}>
              <RowBar width={(r.lost / max) * 55} index={i} />
              <span className="relative flex min-w-0 flex-1 flex-col text-sm text-white cq-[550px]:flex-row cq-[550px]:items-center cq-[550px]:gap-2">
                <span className="flex min-w-0 flex-col cq-[550px]:flex-row cq-[550px]:items-center cq-[550px]:gap-2">
                  <MoveStep step={r.from.step} n={r.at + 1} numbered={numbered.has(r.at)} />
                  <span className="flex min-w-0 items-center gap-2"><ArrowRight className="h-3 w-3 shrink-0 text-neutral-500" aria-hidden="true" /><MoveStep step={r.to.step} n={r.at + 2} numbered={numbered.has(r.at)} /></span>
                </span>
                <span className="text-[11px] tabular-nums text-neutral-500 cq-[550px]:hidden">{formatNumber(r.lost)} left</span>
                {i === 0 && rows.length > 1 && <span className="ml-1 hidden shrink-0 text-[11px] font-medium text-brand-ink cq-[550px]:inline">biggest</span>}
              </span>
              <span className="relative ml-3 flex items-center gap-2">
                <span className={cn('hidden w-[84px] text-right tabular-nums cq-[550px]:inline', ROW_NUMBER)}>{formatNumber(r.lost)}</span>
                <span className="w-12 text-right text-sm font-semibold tabular-nums text-white cq-[550px]:w-[84px]">{formatFunnelPct(r.rate)}</span>
                <span className="flex w-14 justify-end">{r.change == null ? <span className="text-sm text-neutral-600">{DASH}</span> : <RailDelta change={r.change} invert />}</span>
              </span>
            </button>
          </CascadeRow>
        ))}
      </CascadeGroup>
      <p className="mt-auto pt-3 text-[11px] text-neutral-500">Press a row to see who left there and where they went, in the blocks below.</p>
    </div>
  )
}
