'use client'

// Parts the new Funnels page shares with the dashboard (beta new-funnels). Ruling R152 (02-12-2026): the dashboard's
// Funnels block draws its funnel the way an opened funnel's Conversion view does, so both draw it with these, and
// the two cannot drift apart:
//   StepColumns  the Conversion view: one column a step, between two columns the drop and the median time
//   FigureCell   a figure as the page's strip draws it: its name, its change, its value, a line under it
//   railBefore   the line under a figure about the period before, in the Pages page's words

import type { ReactNode } from 'react'
import { RailDelta } from '@/components/funnels/FunnelRail'
import { formatFunnelPct } from '@/components/funnels/FunnelColumns'
import { beforeLine, NOT_MEASURED_BEFORE, type BeforeState } from '@/components/pages/list/before'
import { SkeletonLine } from '@/components/skeletons'
import type { FunnelStats, FunnelStep } from '@/lib/api/funnels'
import { formatCompactNumber, formatNumber } from '@/lib/utils/format'
import type { PctChangeResult } from '@/lib/utils/pctChange'
import { cn } from '@/lib/utils'
import { formatDuration, share, stepName, stepTarget } from './model'
import { Own } from '@/lib/own-words'

const DASH = '—'

/**
 * Conversion: one column a step, its share of those who entered; between two columns, the drop and the time.
 * With `onStep` each column is a button (an opened funnel's deck: a press breaks that step down, R141 (3)). Without
 * it the columns only draw, for a place where the whole drawing is one link (the dashboard's Funnels block).
 * Two narrower tiers, by the nearest container (the dashboard's block, 300 to 560 px wide): under 720 px a name wraps
 * onto a second line rather than being cut, the address under it gives way, and the space between two columns
 * narrows; under 480 px (a phone, or the block beside an open sidebar) a column keeps its count, its bar and its
 * name. The deck draws columns only from 960 px, so it never meets either tier.
 */
export function StepColumns({ stats, step = null, onStep, className }: {
  stats: FunnelStats
  /** The pressed step, when the columns are buttons. */
  step?: number | null
  onStep?: (i: number) => void
  /** The drawing's height rule; the deck's 300 px floor unless a place says otherwise. */
  className?: string
}) {
  const first = stats.steps[0]?.visitors ?? 0
  const n = stats.steps.length
  return (
    <div className={cn('flex min-h-[300px] flex-1 items-stretch', className)} data-funnel-columns="">
      {stats.steps.map((st, i) => {
        const h = share(st.visitors, first)
        const next = stats.steps[i + 1]
        const on = step === i
        const body = (
          <>
            <span className="flex min-w-0 items-baseline gap-1.5 pb-1.5">
              <span className="text-lg font-semibold tabular-nums text-white cqmax-[719.98px]:text-base cqmax-[479.98px]:text-sm">{formatCompactNumber(st.visitors)}</span>
              <span className="truncate text-xs tabular-nums text-neutral-500 cqmax-[479.98px]:hidden">{formatFunnelPct(h)}</span>
            </span>
            <span className={cn('relative flex-1 transition-colors duration-fast ease-apple', on ? 'bg-white/[0.08]' : 'bg-white/[0.04] group-hover:bg-white/[0.06]')} data-funnel-bar="">
              <span className={cn('absolute inset-x-0 bottom-0', on ? 'bg-brand-orange' : 'bg-brand-orange/75')} style={{ height: `${Math.max(0.8, h)}%` }} />
            </span>
            {/* Where a name may wrap, every column keeps room for two lines, so the bars stand on one baseline. */}
            <span className="flex min-w-0 items-center gap-1.5 pt-2 cqmax-[719.98px]:h-12 cqmax-[719.98px]:items-baseline">
              <span className={cn('text-xs tabular-nums', on ? 'text-brand-ink' : 'text-neutral-500')}>{i + 1}</span>
              <span className="truncate text-sm text-white cqmax-[719.98px]:line-clamp-2 cqmax-[719.98px]:whitespace-normal cqmax-[719.98px]:break-words cqmax-[479.98px]:text-xs" title={stepName(st.step)} translate="no">{stepName(st.step)}</span>
            </span>
            <span className="truncate pl-4 text-[11px] text-neutral-500 cqmax-[719.98px]:hidden" title={stepTarget(st.step)}><StepTarget step={st.step} /></span>
          </>
        )
        const column = 'group flex min-w-0 flex-1 flex-col rounded-none px-1 text-left'
        return (
          <div key={i} className="flex min-w-0 flex-1 items-stretch">
            {onStep ? (
              <button type="button" onClick={() => onStep(i)} aria-pressed={on} className={cn(column, 'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-orange')} data-funnel-column={i}>
                {body}
              </button>
            ) : (
              <div className={column} data-funnel-column={i}>{body}</div>
            )}
            {next && i < n - 1 && (
              <span className="flex w-14 shrink-0 flex-col items-center justify-center gap-0.5 text-center cqmax-[719.98px]:w-11 cqmax-[479.98px]:hidden">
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

export interface Figure {
  key: string
  icon: ReactNode
  label: string
  /** null draws a dash: nothing measured. */
  value: string | null
  /** The figure's read is on its way: the loading mark in the value's place, never the dash (08-12-2026). */
  loading?: boolean
  change: PctChangeResult
  invert?: boolean
  /** null while it loads: the loading mark is drawn in its place. */
  context: ReactNode
}

/** A step's target in words (stepTarget), the customer's address or event left as it is on a translated page. */
export function StepTarget({ step }: { step: FunnelStep }) {
  const said = stepTarget(step)
  const at = said.length - step.value.length
  return <>{said.slice(0, at)}<Own>{said.slice(at)}</Own></>
}

/**
 * A figure as the Funnels page's strip draws it.
 *   fit="strip"  (the page's strip) the container is the caller's (`[container-type:inline-size]`); under 480 px of it
 *                the change moves beside the value, so the name keeps its room.
 *   fit="cell"   (a row of narrow figures, the dashboard's block) the cell is its own container: the change sits beside
 *                the value and wraps under it when the two do not fit, and under 120 px the icon gives way to the name.
 */
export function FigureCell({ figure: f, className, fit = 'strip' }: { figure: Figure; className?: string; fit?: 'strip' | 'cell' }) {
  const cell = fit === 'cell'
  return (
    <div className={cn('min-w-0 border-white/[0.08] px-5 py-4', cell && '[container-type:inline-size]', className)} data-funnel-figure={f.key}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2 text-[13px] text-neutral-400">
          <span className={cell ? 'shrink-0 cqmax-[119.98px]:hidden [&>svg]:h-4 [&>svg]:w-4' : 'shrink-0 [&>svg]:h-4 [&>svg]:w-4'}>{f.icon}</span>
          <span className="truncate">{f.label}</span>
        </span>
        <span className={cell ? 'hidden' : 'shrink-0 cqmax-[479.98px]:hidden'}><RailDelta change={f.change} invert={f.invert} /></span>
      </div>
      <div className={cell ? 'mt-0.5 flex flex-wrap items-baseline gap-x-2' : 'mt-0.5 flex items-baseline gap-2'}>
        <span className="text-xl font-semibold tabular-nums text-white">
          {f.loading ? <SkeletonLine className="mt-1.5 h-4 w-16" /> : f.value ?? <span className="text-neutral-600">{DASH}</span>}
        </span>
        <span className={cell ? 'shrink-0' : 'hidden shrink-0 cqmax-[479.98px]:inline'}><RailDelta change={f.change} invert={f.invert} /></span>
      </div>
      <div className="mt-0.5 min-h-4 text-[11px] text-neutral-500">{f.context ?? <SkeletonLine className="mt-1 h-2.5 w-24 max-w-full" />}</div>
    </div>
  )
}

/**
 * The line under a figure about the period before, in the Pages page's words (components/pages/list/before.ts):
 * null while it loads, where the loading mark is drawn, and never a dash in a sentence.
 */
export function railBefore(state: BeforeState, v: number | undefined): string | null {
  return beforeLine(state, v == null ? null : formatNumber(v), 'no period before', NOT_MEASURED_BEFORE)
}
