'use client'

import Link from 'next/link'
import { CaretRight, FileText, House, Lightning, PencilSimple, Trash } from '@phosphor-icons/react'
import type { Funnel, FunnelStats, FunnelStep } from '@/lib/api/funnels'
import { AnimatedNumber } from '@/components/ui/animated-number'
import { FunnelColumns, formatFunnelPct } from '@/components/funnels/FunnelColumns'
import { guardedPointChange, type PctChangeResult } from '@/lib/utils/pctChange'
import { dimensionValueName } from '@/lib/dimensions/valueName'

// ---------------------------------------------------------------------------
// Funnels list row — the whole card is a link to the funnel detail route;
// edit/delete are hover/focus-revealed SIBLINGS (absolutely positioned), never
// nested inside the link. Step chips show the real targets (custom names keep
// the value in title), the conversion % is plain white with a tiny-base-
// guarded delta, and the row carries the funnel's own mini chart.
//
// Stats arrive as PROPS from the page's single batched request — the card
// used to fetch its own current + previous stats, which multiplied every
// 60s poll by the number of funnels on the site.
// ---------------------------------------------------------------------------

interface FunnelSummaryCardProps {
  funnel: Funnel
  /**
   * The funnel's detail page, in the scope the list is drawn in (`/sites/<id>/funnels/<funnel>`,
   * `/demo/funnels/<funnel>`, …) with the current range query carried on. The list builds it with
   * scopeHref, so this card knows no route.
   */
  href: string
  /** This funnel's stats from the page-level batched fetch (undefined while loading). */
  stats?: FunnelStats
  /** Previous-range stats for the delta badge. */
  prevStats?: FunnelStats
  /** True when the batched stats request failed. */
  statsError?: boolean
  /** Edit and delete exist only when true: the list passes false for any scope that cannot write. */
  canManage: boolean
  onEdit: (funnel: Funnel) => void
  onDelete: (funnel: { id: string; name: string }) => void
}

function stepGlyph(step: FunnelStep) {
  const cls = 'h-3.5 w-3.5 shrink-0 text-neutral-500'
  if (step.category === 'event') return <Lightning className={cls} />
  if (step.value === '/') return <House className={cls} />
  return <FileText className={cls} />
}

function stepLabel(step: FunnelStep): string {
  // * Default names are "Step N", so the real target is shown instead: a page by its path, an event by the name the
  // * Events block gives it ("Add to cart").
  if (!/^Step \d+$/.test(step.name)) return step.name
  return step.category === 'event' ? dimensionValueName('event_name', step.value) : step.value
}

function DeltaBadge({ change }: { change: PctChangeResult }) {
  if (!change || change.type === 'new') return null
  const unit = change.type === 'pp' ? 'pp' : '%'
  // A change that rounds to nothing has no direction: a grey 0, as RailDelta draws it.
  if (change.value === 0) return <span className="text-xs tabular-nums text-neutral-500" data-change-zero="">0{unit} vs prev</span>
  const positive = change.value > 0
  return (
    <span className={`text-xs font-medium tabular-nums ${positive ? 'text-green-400' : 'text-red-400'}`}>
      {positive ? '+' : ''}{change.value}{unit} vs prev
    </span>
  )
}

// * The 96×28 trend sparkline is gone on purpose: its most dramatic points were
// * 1–2 visitor artifacts (audit F-sparkline), and the row now carries the
// * funnel's own shape instead — the same FunnelChart the detail page draws,
// * miniaturised. One visual grammar at every scale.

export function FunnelSummaryCard({
  funnel,
  href,
  stats,
  prevStats,
  statsError,
  canManage,
  onEdit,
  onDelete,
}: FunnelSummaryCardProps) {
  const conversion = stats?.steps.length ? stats.steps[stats.steps.length - 1].conversion : null
  const entered = stats?.steps[0]?.visitors ?? 0
  const converted = stats?.steps.length ? stats.steps[stats.steps.length - 1].visitors : 0
  const prevConversion = prevStats?.steps.length
    ? prevStats.steps[prevStats.steps.length - 1].conversion
    : null
  const prevVisitors = prevStats?.steps[0]?.visitors ?? 0
  // Percentage POINTS, not a relative % of a % — "conversion up 344%" reads
  // like traffic growth and is almost always misread.
  const delta =
    conversion != null && prevConversion != null && prevStats
      ? guardedPointChange(conversion, prevConversion, prevVisitors)
      : null


  return (
    <div className="group relative">
      <Link
        href={href}
        className="block rounded-none border border-border bg-card p-5 transition-colors duration-fast ease-apple hover:border-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <div className="min-w-0 flex-1">
            {/* Row 1: name + meta chips (actions overlay reserves the right edge) */}
            <div className="flex items-center gap-3 pr-20">
              <h3 className="truncate text-base font-semibold text-white" translate="no">{funnel.name}</h3>
              <span className="shrink-0 text-xs text-neutral-500">
                {funnel.steps.length} {funnel.steps.length === 1 ? 'step' : 'steps'}
              </span>
            </div>

            {/* Row 2: real step targets */}
            <div className="mt-2.5 flex flex-wrap items-center gap-y-1.5">
              {funnel.steps.map((step, i) => (
                <span key={`${step.value}-${i}`} className="flex items-center">
                  <span
                    title={step.value}
                    className="inline-flex max-w-56 items-center gap-1.5 rounded-none border border-neutral-800 px-2 py-0.5"
                  >
                    {stepGlyph(step)}
                    <span className="truncate text-xs text-neutral-300" translate="no">{stepLabel(step)}</span>
                  </span>
                  {i < funnel.steps.length - 1 && (
                    <CaretRight className="mx-1 h-3 w-3 shrink-0 text-neutral-600" />
                  )}
                </span>
              ))}
            </div>

            {/* Row 3: description */}
            {funnel.description && (
              <p className="mt-2 truncate text-sm text-neutral-400">{funnel.description}</p>
            )}
          </div>

          {/* Right rail: conversion + guarded delta */}
          <div className="flex shrink-0 items-center gap-5 sm:pr-2 sm:pt-1">
            <div className="flex flex-col items-start gap-0.5 sm:items-end">
              {conversion !== null ? (
                <AnimatedNumber
                  value={conversion}
                  format={(v) => formatFunnelPct(v)}
                  className="text-xl font-semibold tabular-nums text-white"
                />
              ) : (
                <span
                  className="text-xl font-semibold text-neutral-600"
                  title={statsError ? 'Couldn’t load stats' : 'Loading…'}
                >
                  —
                </span>
              )}
              {/* The denominator IS the honesty: 14% of 5,000 and 14% of 7
                  are different facts. Zero entrants says so in words. */}
              {stats && (
                <span className="text-xs tabular-nums text-neutral-500">
                  {entered > 0 ? `${converted} of ${entered} entered` : 'no visitors entered'}
                </span>
              )}
              <DeltaBadge change={delta} />
            </div>
          </div>
        </div>

        {/* Row 4: the funnel itself — the detail page's columns, miniaturised.
            Renders only with data (the component's own zero-entrant guard also
            applies), so an empty funnel adds no dead band to the card. */}
        {stats && stats.steps.length > 0 && stats.steps[0].visitors > 0 && (
          <div className="mt-4 border-t border-border pt-3">
            <FunnelColumns steps={stats.steps} compact />
          </div>
        )}
      </Link>

      {/* Hover/focus actions — siblings of the link, never nested interactive */}
      {canManage && (
        <div className="absolute right-4 top-4 flex items-center gap-1 opacity-0 transition-opacity duration-fast ease-apple focus-within:opacity-100 group-hover:opacity-100">
          <button
            type="button"
            aria-label={`Edit ${funnel.name}`}
            onClick={() => onEdit(funnel)}
            className="rounded-none border border-neutral-800 bg-card p-2 text-neutral-400 transition-colors duration-fast ease-apple hover:border-neutral-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
          >
            <PencilSimple className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label={`Delete ${funnel.name}`}
            aria-haspopup="dialog"
            onClick={() => onDelete({ id: funnel.id, name: funnel.name })}
            className="rounded-none border border-neutral-800 bg-card p-2 text-neutral-400 transition-colors duration-fast ease-apple hover:border-red-500/50 hover:text-red-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
          >
            <Trash className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  )
}
