'use client'

import { Tooltip } from '@ciphera-net/facet'
import { cn } from '@/lib/utils'
import type { PctChangeResult } from '@/lib/utils/pctChange'
import { TermInfoTip } from '@/components/dashboard/MetricInfoTip'
import { TOOLTIP_PANEL_CLASS } from '@/lib/ui/popupSurface'

// ---------------------------------------------------------------------------
// The funnels rail — one metric cell in the estate's instrument grammar
// (CDN/Search): orange left edge, label with the delta beside it, big tabular
// value, one quiet context line. Used by the KPI plate and the Daily
// instrument so the two devices cannot drift apart.
//
// A rail showing an em dash has NO measurement — a delta or context line
// beside it would grade something that does not exist.
// ---------------------------------------------------------------------------

export function RailDelta({
  change,
  invert = false,
  zeroTone = 'text-neutral-500',
}: {
  change: PctChangeResult
  invert?: boolean
  /**
   * The grey of a change that rounds to 0: the surface's quiet tone. The page's is neutral-500 (the rails' context
   * line, Search's and the CDN's grey 0%); a figure drawn on a scrim passes its own (Your Sites' band: neutral-400).
   */
  zeroTone?: string
}) {
  if (!change || change.type === 'new') return null
  const unit = change.type === 'pp' ? 'pp' : '%'
  // A change that rounds to nothing has no direction: a grey 0 with no arrow (29-11-2026). With an arrow, a steady
  // figure read as a fall.
  if (change.value === 0) {
    return <span className={`shrink-0 text-[11px] tabular-nums ${zeroTone}`} data-change-zero="">0{unit}</span>
  }
  const positive = change.value > 0
  // The arrow always encodes the NUMBER's direction; `invert` flips only the
  // COLOR, for metrics where up is bad (bounce rate: ↑2pp renders red).
  const good = invert ? !positive : positive
  return (
    <span className={cn('shrink-0 text-[11px] font-medium tabular-nums', good ? 'text-green-400' : 'text-red-400')}>
      {positive ? '↑' : '↓'} {Math.abs(change.value)}
      {unit}
    </span>
  )
}

export function FunnelRail({
  label,
  value,
  exactValue,
  delta,
  context,
  labelTerm,
  className,
}: {
  label: string
  value: string
  /**
   * The exact value, when `value` is a compact rendering of a count
   * (PULSE-190) — reachable on hover/focus via Facet's `Tooltip` and carried
   * as the value span's accessible name. Omit when `value` is already exact
   * (a rate, a duration, or a count under the 10,000 threshold).
   */
  exactValue?: string
  delta?: PctChangeResult
  context?: string
  /** Registry key for this rail's own InfoTip — omit for a rail with no term
   * of its own, or whose term already sits elsewhere on the page (the Daily
   * instrument reuses these same labels and carries none, so the sentence
   * opens from exactly one place). */
  labelTerm?: string
  className?: string
}) {
  const isDash = value === '—'
  const valueClassName = cn('mt-0.5 text-xl font-semibold tabular-nums', isDash ? 'text-neutral-600' : 'text-white')
  return (
    <div className={cn('relative flex min-w-0 flex-col justify-center px-4 py-3', className)}>
      <span aria-hidden="true" className="absolute bottom-0 left-0 top-0 w-[2px] bg-brand-orange" />
      <div className="flex items-baseline justify-between gap-2">
        {/* h-5 = the un-glyphed line height. Three of the plate's five rails
            carry a term and two do not; without a pinned height the glyphed
            three grow 4px and their values fall off the grid row. */}
        <span className="flex h-5 min-w-0 items-center gap-1 text-[13px] text-neutral-400">
          <span className="truncate">{label}</span>
          {labelTerm && <TermInfoTip term={labelTerm} />}
        </span>
        {!isDash && <RailDelta change={delta ?? null} />}
      </div>
      {!isDash && exactValue && exactValue !== value ? (
        <Tooltip content={exactValue} className={TOOLTIP_PANEL_CLASS}>
          <span tabIndex={0} aria-label={exactValue} className={cn(valueClassName, 'cursor-help')}>
            {value}
          </span>
        </Tooltip>
      ) : (
        <span className={valueClassName}>{value}</span>
      )}
      {!isDash && context && (
        <span className="mt-0.5 truncate text-[11px] text-neutral-500" title={context}>
          {context}
        </span>
      )}
    </div>
  )
}
