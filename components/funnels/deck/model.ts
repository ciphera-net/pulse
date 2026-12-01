// The new Funnels page's arithmetic (beta new-funnels, 01-12-2026): pure, so every figure the page draws is tested
// apart from the page. A funnel's numbers come from the server as each step's visitors; everything here derives from
// them and never rounds a rate back into a count.

import type { CreateFunnelRequest, Funnel, FunnelBreakdownEntry, FunnelStats, FunnelStep, FunnelStepStats } from '@/lib/api/funnels'
import { groupSameRows } from '@/lib/dashboard/sameRows'
import { guardedPctChange, guardedPointChange, type PctChangeResult } from '@/lib/utils/pctChange'

/** The step's own name, or its target while the name is still the default "Step N". */
export function stepName(step: Pick<FunnelStep, 'name' | 'value'>): string {
  return /^Step \d+$/.test(step.name) ? step.value : step.name
}

/** The step's target in words: "event signup", "contains /blog/", "matches ^/docs/", or the page itself. */
export function stepTarget(step: Pick<FunnelStep, 'category' | 'type' | 'value'>): string {
  if (step.category === 'event') return `event ${step.value}`
  if (step.type === 'contains') return `contains ${step.value}`
  if (step.type === 'regex') return `matches ${step.value}`
  return step.value
}

/** A part's share of a whole, in percent; 0 when there is no whole. */
export function share(part: number, whole: number): number {
  return whole > 0 ? (part / whole) * 100 : 0
}

export interface Drop {
  /** The step the visitors left after. */
  at: number
  lost: number
  /** The share of that step's visitors who did not reach the next, rounded. */
  pct: number
}

/** The move between two steps that lost the most visitors (the first on a tie), or null when nobody left. */
export function biggestDrop(steps: FunnelStepStats[]): Drop | null {
  let best: Drop | null = null
  for (let i = 0; i + 1 < steps.length; i++) {
    const lost = steps[i].visitors - steps[i + 1].visitors
    if (steps[i].visitors > 0 && lost > 0 && (!best || lost > best.lost)) best = { at: i, lost, pct: Math.round(share(lost, steps[i].visitors)) }
  }
  return best
}

export const entered = (s?: FunnelStats | null): number | null => s?.steps[0]?.visitors ?? null
export const completed = (s?: FunnelStats | null): number | null => (s && s.steps.length ? s.steps[s.steps.length - 1].visitors : null)
/** The share of those who entered who completed, as the server states it. */
export const conversion = (s?: FunnelStats | null): number | null => (s && s.steps.length ? s.steps[s.steps.length - 1].conversion ?? null : null)

/**
 * A funnel's change in conversion on the period before, in points, weighed by the period before's entrants; null with
 * nothing to compare. A change that rounds to zero stays a change (R136: a grey 0pp, never no mark).
 */
export function conversionChange(now?: FunnelStats | null, before?: FunnelStats | null): PctChangeResult {
  const c = conversion(now), pc = conversion(before)
  if (c == null || pc == null) return null
  return guardedPointChange(c, pc, entered(before) ?? 0)
}

export interface FunnelFigures {
  entered: number | null
  completed: number | null
  conversion: number | null
  enteredChange: PctChangeResult
  completedChange: PctChangeResult
  conversionChange: PctChangeResult
  drop: Drop | null
}

/** One funnel's figures for its deck, against the period before when there is one. */
export function figuresOf(now?: FunnelStats | null, before?: FunnelStats | null): FunnelFigures {
  const a = entered(now), b = completed(now)
  const pa = entered(before), pb = completed(before)
  return {
    entered: a,
    completed: b,
    conversion: conversion(now),
    enteredChange: a != null && pa != null ? guardedPctChange(a, pa, pa) : null,
    completedChange: b != null && pb != null ? guardedPctChange(b, pb, pb) : null,
    conversionChange: conversionChange(now, before),
    drop: now ? biggestDrop(now.steps) : null,
  }
}

export interface SiteFigures {
  entered: number
  completed: number
  /** Every funnel's completions over every funnel's entrants; null while nobody entered a funnel. */
  conversion: number | null
  enteredChange: PctChangeResult
  completedChange: PctChangeResult
  conversionChange: PctChangeResult
  /** The funnel with the highest conversion among those somebody entered. */
  best: { id: string; conversion: number } | null
  /** The funnel whose biggest drop lost the most visitors. */
  worst: { id: string; drop: Drop } | null
}

/** The strip's five figures over every funnel of the site. */
export function siteFiguresOf(list: Record<string, FunnelStats> | undefined, before: Record<string, FunnelStats> | undefined): SiteFigures | null {
  if (!list) return null
  const all = Object.entries(list)
  const sum = (xs: FunnelStats[], f: (s: FunnelStats) => number | null) => xs.reduce((n, x) => n + (f(x) ?? 0), 0)
  const now = all.map(([, s]) => s)
  const then = before ? Object.values(before) : []
  const inN = sum(now, entered), outN = sum(now, completed)
  const pIn = sum(then, entered), pOut = sum(then, completed)
  const rate = inN > 0 ? share(outN, inN) : null
  const pRate = pIn > 0 ? share(pOut, pIn) : null
  let best: SiteFigures['best'] = null
  let worst: SiteFigures['worst'] = null
  for (const [id, s] of all) {
    const c = conversion(s)
    if ((entered(s) ?? 0) > 0 && c != null && (!best || c > best.conversion)) best = { id, conversion: c }
    const d = biggestDrop(s.steps)
    if (d && (!worst || d.lost > worst.drop.lost)) worst = { id, drop: d }
  }
  return {
    entered: inN,
    completed: outN,
    conversion: rate,
    enteredChange: before ? guardedPctChange(inN, pIn, pIn) : null,
    completedChange: before ? guardedPctChange(outN, pOut, pOut) : null,
    conversionChange: before && rate != null && pRate != null ? guardedPointChange(rate, pRate, pIn) : null,
    best,
    worst,
  }
}

/**
 * Completed a day, as the server counts it (F11): the trends answer's own `completed`, never a count rebuilt from a
 * rounded rate. Null where the answer carries none (a backend older than the field): the chart then says so.
 */
export function completedSeries(trends: { dates: string[]; completed?: (number | null)[] } | undefined): (number | null)[] | null {
  if (!trends || !Array.isArray(trends.completed) || trends.completed.length !== trends.dates.length) return null
  return trends.completed
}

/**
 * A duration as the deck says it: to the second under ten minutes ("3m 52s", where steps a few seconds apart are
 * compared), to the minute under an hour ("23m"), then hours and minutes ("1h 5m"). An unmeasured time is a dash.
 */
export function formatDuration(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s)) return '—'
  if (s < 60) return `${Math.round(s)}s`
  if (s < 600) {
    let m = Math.floor(s / 60)
    let r = Math.round(s - m * 60)
    if (r === 60) { m += 1; r = 0 }
    return r ? `${m}m ${r}s` : `${m}m`
  }
  if (s < 3600) return `${Math.round(s / 60)}m`
  const h = Math.floor(s / 3600)
  const m = Math.round((s % 3600) / 60)
  return m === 60 ? `${h + 1}h` : m ? `${h}h ${m}m` : `${h}h`
}

/** A funnel's steps as a create request takes them (Make a copy, Copy to another site): each kept, its order dropped. */
export function copyableSteps(funnel: Pick<Funnel, 'steps'>): CreateFunnelRequest['steps'] {
  return funnel.steps.map((s) => ({
    name: s.name,
    value: s.value,
    type: s.type,
    ...(s.category ? { category: s.category } : {}),
    ...(s.property_filters ? { property_filters: s.property_filters } : {}),
  }))
}

/** One row of the Who block: every stored value that reads as `name`, with their counts added up. */
export interface WhoRow {
  /** What the row reads, and its key: no two rows read the same. */
  name: string
  /** Every stored value the row stands for, the leading one first: a press filters by all of them. */
  values: string[]
  entrants: number
  visitors: number
  /** Visitors of entrants, in percent: the server's own rate for a row of one value, worked out the same way for more. */
  conversion: number | null
}

/**
 * A breakdown's entries with every set that reads the same made one row (lib/dashboard/sameRows.ts): device `mobile`
 * beside `Mobile`, country `BE` beside `BEL`. Their counts are added and the rate is worked out from the sums, as the
 * server works out each entry's (visitors over entrants), never as a mean of rates. A row of one value keeps the
 * server's numbers as they came. The order is the server's: by visitors, then entrants.
 */
export function whoRows(entries: readonly FunnelBreakdownEntry[], readsAs: (value: string) => string): WhoRow[] {
  return groupSameRows(entries, (e) => readsAs(e.value))
    .map((parts) => {
      const lead = parts.reduce((a, b) => ((b.visitors ?? 0) - (a.visitors ?? 0) || b.entrants - a.entrants) > 0 ? b : a)
      const entrants = parts.reduce((n, p) => n + (p.entrants ?? 0), 0)
      const visitors = parts.reduce((n, p) => n + (p.visitors ?? 0), 0)
      return {
        name: readsAs(lead.value),
        values: [lead.value, ...parts.filter((p) => p !== lead).map((p) => p.value)],
        entrants,
        visitors,
        conversion: parts.length === 1 ? lead.conversion : entrants > 0 ? (visitors / entrants) * 100 : null,
      }
    })
    .sort((a, b) => b.visitors - a.visitors || b.entrants - a.entrants)
}

/**
 * The moves (step i to step i + 1, by i) that read the same as another move of the funnel. A funnel may repeat a step
 * (`/a`, `/b`, `/a`, `/b`), and its first and last moves both read "/a to /b": each such move is drawn with its steps'
 * numbers, as the deck's columns number every step, so two moves never read alike. Every other move reads as before.
 */
export function repeatedMoves(steps: readonly Pick<FunnelStep, 'name' | 'value'>[]): Set<number> {
  const reading = steps.slice(0, -1).map((st, i) => `${stepName(st)}\u0000${stepName(steps[i + 1])}`)
  return new Set(reading.flatMap((r, i) => (reading.indexOf(r) !== reading.lastIndexOf(r) ? [i] : [])))
}
