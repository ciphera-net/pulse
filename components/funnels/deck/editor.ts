// The beta Funnels page's editor (R154, R155: a card for each step), its pure half: a step as
// the editor edits it, how it goes to and from the API, what the editor refuses, and the ready-made funnels it offers
// when creating (R141 (6)). The dialog is ./FunnelEditor.tsx; plan Pulse/docs/plans/24-11-2026-funnels-overhaul-plan.md.

import type { FunnelStep, StepPropertyFilter } from '@/lib/api/funnels'
import type { JourneyFlow } from '@/lib/api/journeys'
import { eventName, isAutomatic } from '@/lib/dashboard/events'

export type Kind = 'page' | 'event' | 'outbound'
export type Match = 'exact' | 'contains' | 'regex'
/** One step card. `id` is the card's own and never moves with the step (F12: an error stays on its card). */
export interface Draft { id: number; kind: Kind; match: Match; value: string; name: string; filters: StepPropertyFilter[] }
export interface Suggestion { value: string; label?: string; count: number }
export interface ReadyMade { name: string; steps: Omit<FunnelStep, 'order'>[] }

export const MAX_STEPS = 8
export const MAX_FILTERS = 10
/** The tracker records a click on a link to another site as this event, with its address in `url` (R141 (5)). */
export const OUTBOUND_EVENT = 'outbound_link'

type StepIn = Omit<FunnelStep, 'order'> | FunnelStep

/** A link's host, as the Value field shows it: "https://www.strava.com/routes" → "strava.com". */
export function hostOf(url: string): string {
  return url.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^www\./i, '').split(/[/?#]/)[0]
}

/** A saved step as a card. An outbound-link step is the event outbound_link with exactly one "url contains" filter;
 *  any other outbound_link step stays an Event card with its filters, so nothing is lost on a save. */
export function draftOf(st: StepIn, id: number): Draft {
  const name = /^Step \d+$/.test(st.name.trim()) ? '' : st.name
  const filters = st.property_filters ?? []
  if (st.category === 'event' && st.value === OUTBOUND_EVENT && filters.length === 1 && filters[0].key === 'url' && filters[0].operator === 'contains') {
    return { id, kind: 'outbound', match: 'exact', value: filters[0].value, name, filters: [] }
  }
  if (st.category === 'event') return { id, kind: 'event', match: 'exact', value: st.value, name, filters }
  return { id, kind: 'page', match: st.type === 'contains' || st.type === 'regex' ? st.type : 'exact', value: st.value, name, filters: [] }
}

/** The name a card shows as its placeholder and saves when nobody named the step. */
export function defaultName(d: Pick<Draft, 'kind' | 'match' | 'value'>, events: Suggestion[]): string {
  const v = d.value.trim()
  if (!v) return ''
  // An event by the name the dashboard gives it: its own name, or the stored name in words ("Add to cart").
  if (d.kind === 'event') return events.find((e) => e.value === v)?.label || eventName({ event_name: v, display_name: null })
  if (d.kind === 'outbound') return `Went to ${hostOf(v)}`
  if (d.match === 'regex') return v
  if (v === '/') return 'Home'
  const word = v.split(/[/?#]/).filter(Boolean).pop()
  if (!word) return v
  return word.charAt(0).toUpperCase() + word.slice(1).replace(/[-_]+/g, ' ')
}

/** A card as the API stores it, trimmed (a pasted " /pricing" would never match). */
export function apiStepOf(d: Draft, events: Suggestion[]): Omit<FunnelStep, 'order'> {
  const name = d.name.trim() || defaultName(d, events) || 'A step'
  const value = d.value.trim()
  if (d.kind === 'outbound') return { name, category: 'event', type: 'exact', value: OUTBOUND_EVENT, property_filters: [{ key: 'url', operator: 'contains', value: hostOf(value) }] }
  if (d.kind === 'event') {
    const filters = d.filters.map((f) => ({ ...f, key: f.key.trim(), value: f.value.trim() }))
    return { name, category: 'event', type: 'exact', value, ...(filters.length ? { property_filters: filters } : {}) }
  }
  return { name, category: 'page', type: d.match, value }
}

/**
 * What a card says while it is typed into: a page address without its slash, and the patterns the server refuses.
 * The server matches with RE2 (ClickHouse `match`), which has no look-around and no back-reference (F10).
 */
export function problemOf(d: Pick<Draft, 'kind' | 'match' | 'value'>): string | null {
  const v = d.value.trim()
  if (!v || d.kind !== 'page') return null
  if (d.match === 'exact' && !v.startsWith('/')) return 'A page address starts with a slash, as in /pricing.'
  if (d.match !== 'regex') return null
  if (/\(\?<?[=!]/.test(v)) return 'Pulse cannot match this pattern: it looks ahead or behind, which the matcher does not support.'
  if (/\\[1-9]/.test(v)) return 'Pulse cannot match this pattern: it refers back to an earlier group, which the matcher does not support.'
  try { new RegExp(v) } catch { return 'This pattern is not complete. Check its brackets.' }
  return null
}

/** Everything that stops a save, keyed by field: `name`, or `step-<card id>` (F12: never by position). */
export function validate(name: string, drafts: Draft[]): Record<string, string> {
  const out: Record<string, string> = {}
  if (!name.trim()) out.name = 'Give the funnel a name.'
  if (drafts.length < 2 && drafts[0]) out[`step-${drafts[0].id}`] = 'A funnel needs at least two steps.'
  for (const d of drafts) {
    const key = `step-${d.id}`
    if (out[key]) continue
    if (!d.value.trim()) {
      out[key] = d.kind === 'event' ? 'Enter an event name.' : d.kind === 'outbound' ? 'Enter where the link goes, such as strava.com.' : 'Enter a page address, such as /pricing.'
      continue
    }
    const problem = problemOf(d)
    if (problem) { out[key] = problem; continue }
    if (d.kind === 'event' && d.filters.some((f) => !f.key.trim())) out[key] = 'Every filter needs a property.'
  }
  return out
}

const pageStep = (path: string, events: Suggestion[]): Omit<FunnelStep, 'order'> => ({ name: defaultName({ kind: 'page', match: 'exact', value: path }, events), category: 'page', type: 'exact', value: path })

/**
 * Up to three ready-made funnels from the site's own data (R141 (6)):
 *   - the most common path: from the busiest first page of a visit, the busiest next page at each step (Journeys'
 *     flow, two or three pages, none twice);
 *   - for each of the site's two busiest events of its own (never one Pulse writes by itself: an outbound click, a
 *     download, a page not found, the interactions script's clicks, copies and forms), the busiest first page of a
 *     visit, then that event;
 *   - with fewer than two events, the most common path from the second busiest first page too.
 * Named by their steps ("Home → Pricing → Signup"); identical step lists are offered once.
 */
export function readyMadeFunnels(flow: JourneyFlow | null, events: Suggestion[], pages: Suggestion[]): ReadyMade[] {
  const out: ReadyMade[] = []
  const add = (steps: Omit<FunnelStep, 'order'>[]) => {
    if (steps.length < 2 || out.length >= 3) return
    const key = steps.map((s) => `${s.category}:${s.value}`).join('|')
    if (out.some((r) => r.steps.map((s) => `${s.category}:${s.value}`).join('|') === key)) return
    out.push({ name: steps.map((s) => s.name).join(' → '), steps })
  }
  const firsts = flow?.columns[0]?.top ?? []
  const pathFrom = (start: number): string[] => {
    if (!flow || start < 0 || !firsts[start]) return []
    const path = [firsts[start][0]]
    let at = start
    for (let hop = 0; hop < Math.min(2, flow.depth - 1); hop++) {
      const next = flow.links
        .filter(([h, from, to]) => h === hop && from === at && to >= 0)
        .sort((a, b) => b[3] - a[3])
        .find(([, , to]) => !path.includes(flow.columns[hop + 1]?.top[to]?.[0] ?? ''))
      if (!next) break
      const page = flow.columns[hop + 1].top[next[2]][0]
      path.push(page)
      at = next[2]
    }
    return path
  }
  add(pathFrom(0).map((p) => pageStep(p, events)))
  const entry = firsts[0]?.[0] ?? pages[0]?.value ?? '/'
  const busiest = events.filter((e) => !isAutomatic(e.value)).slice().sort((a, b) => b.count - a.count).slice(0, 2)
  for (const e of busiest) add([pageStep(entry, events), { name: defaultName({ kind: 'event', match: 'exact', value: e.value }, events), category: 'event', type: 'exact', value: e.value }])
  if (busiest.length < 2) add(pathFrom(1).map((p) => pageStep(p, events)))
  return out
}

/** "3 Nov", or "3 Nov 2025" when the year is not the current one. */
function day(iso: string, now: Date): string {
  const d = new Date(`${iso}T12:00:00Z`)
  const sameYear = d.getUTCFullYear() === now.getUTCFullYear()
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }), timeZone: 'UTC' })
}

/** The dates the measurement covers, as the counts line opens: "From 3 Nov to 2 Dec", "On 2 Dec", "Over all time". */
export function periodWords(range: { start: string; end: string } | undefined, apiPeriod: string | undefined, now = new Date()): string | null {
  if (apiPeriod === 'all') return 'Over all time'
  if (!range?.start || !range.end) return null
  return range.start === range.end ? `On ${day(range.end, now)}` : `From ${day(range.start, now)} to ${day(range.end, now)}`
}
