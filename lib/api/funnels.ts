import type { DimensionFilter } from '@/lib/filters'
import apiRequest, { type SendOptions } from './client'
import { sitePath, type SiteRef } from '@/lib/scope/site-ref'

/**
 * A server-resolved period (All time, PULSE-20) or the explicit dates — never both, so
 * there is no question which one the server answered for.
 */
function appendRange(params: URLSearchParams, startDate?: string, endDate?: string, period?: string) {
  if (period) {
    params.append('period', period)
    return
  }
  if (startDate) params.append('start_date', startDate)
  if (endDate) params.append('end_date', endDate)
}

export interface StepPropertyFilter {
  key: string
  operator: 'is' | 'is_not' | 'contains' | 'not_contains'
  value: string
}

export interface FunnelStep {
  order: number
  name: string
  value: string
  type: string // "exact", "contains", "regex"
  category?: 'page' | 'event'
  property_filters?: StepPropertyFilter[]
}

export interface Funnel {
  id: string
  site_id: string
  name: string
  description: string
  steps: FunnelStep[]
  /**
   * The conditions a visit must meet to count in this funnel, every one of them (the Funnels beta's Visits card): the
   * server applies them to every count of the funnel, on top of the page's filters. [] (or absent, from an older
   * server) counts every visit.
   */
  visits?: DimensionFilter[]
  created_at: string
  updated_at: string
}

export interface ExitPage {
  path: string
  visitors: number
}

export interface FunnelStepStats {
  step: FunnelStep
  visitors: number
  /** null when the previous step had no visitors — a rate over an empty population is undefined */
  dropoff: number | null
  /** null when nobody entered the funnel */
  conversion: number | null
  exit_pages: ExitPage[]
  median_step_seconds?: number | null
}

/**
 * How long one funnel's completions took (one funnel's stats only): every completion's seconds from its first step to
 * its last, in twelve bins evenly spaced on a log scale between the 2nd and the 98th percentile, the tails folded into
 * the end bins. `p50_seconds` equals `median_convert_seconds`. Absent under two completions.
 */
export interface ConvertTimes {
  count: number
  p50_seconds: number
  p90_seconds: number
  /** Thirteen ascending edges, in seconds. */
  edges_seconds: number[]
  /** Twelve counts; they sum to `count`. */
  counts: number[]
}

export interface FunnelStats {
  funnel_id: string
  steps: FunnelStepStats[]
  median_convert_seconds?: number | null
  convert_times?: ConvertTimes | null
}

export interface CreateFunnelRequest {
  name: string
  description: string
  steps: Omit<FunnelStep, 'order'>[]
  /** Absent on an edit keeps the funnel's own visits (today's popup never sends them); [] counts every visit. */
  visits?: DimensionFilter[]
}

export interface FunnelTrends {
  dates: string[]
  /** null per bucket when that bucket had zero entrants — an empty day is not a 0% day */
  overall: (number | null)[]
  /** per-bucket entrants: the denominator of each bucket's rate */
  entered: number[]
  /**
   * per-bucket entrants who reached the last step: the numerator of each bucket's rate. Absent from a server older than
   * the field, so a reader checks it (completedSeries) instead of rebuilding it from a rounded rate.
   */
  completed?: number[]
}

export interface FunnelBreakdownEntry {
  value: string
  /**
   * Sessions that reached the target step, chained through every prior step.
   * Always set on a returned row (since 26-08-2026); typed nullable only so the
   * wire shape stays stable and readers keep their null guards.
   */
  visitors: number | null
  /** sessions that entered the funnel under this dimension value — the denominator */
  entrants: number
  /** always set on a returned row; nullable for the same reason as `visitors` */
  conversion: number | null
}

export interface FunnelBreakdown {
  step: number
  dimension: string
  entries: FunnelBreakdownEntry[]
}

export async function listFunnels(site: SiteRef): Promise<Funnel[]> {
  const response = await apiRequest<{ funnels: Funnel[] }>(sitePath(site, '/funnels'))
  return response?.funnels || []
}

export async function getFunnel(site: SiteRef, funnelId: string): Promise<Funnel> {
  return apiRequest<Funnel>(sitePath(site, `/funnels/${funnelId}`))
}

/**
 * The steps as the server reads them: each one's `order` is its place in the list, 0, 1, 2, … The editors build steps
 * without it, and a save without it was refused 400 ("steps must have sequential order"), which the editor showed as
 * "Couldn't save the funnel. Try again." (16-12-2026). Every request that sends steps numbers them here, the preview
 * included, so a save and its preview can never disagree about the order again.
 */
export function numberedSteps(steps: Omit<FunnelStep, 'order'>[]): FunnelStep[] {
  return steps.map((s, i) => ({ ...s, order: i }))
}

export async function createFunnel(siteId: string, data: CreateFunnelRequest): Promise<Funnel> {
  return apiRequest<Funnel>(`/sites/${siteId}/funnels`, {
    method: 'POST',
    body: JSON.stringify({ ...data, steps: numberedSteps(data.steps) }),
  })
}

export async function updateFunnel(siteId: string, funnelId: string, data: CreateFunnelRequest): Promise<Funnel> {
  return apiRequest<Funnel>(`/sites/${siteId}/funnels/${funnelId}`, {
    method: 'PUT',
    body: JSON.stringify({ ...data, steps: numberedSteps(data.steps) }),
  })
}

export async function deleteFunnel(siteId: string, funnelId: string, send: SendOptions = {}): Promise<void> {
  await apiRequest(`/sites/${siteId}/funnels/${funnelId}`, {
    method: 'DELETE',
    keepalive: send.keepalive,
  })
}

/** Run the funnel engine over an UNSAVED definition — the modal's live preview. */
/** `signal` lets an editor drop a measurement it no longer needs: the server stops its day queries (F13). */
export async function previewFunnel(siteId: string, steps: Omit<FunnelStep, 'order'>[], startDate: string, endDate: string, period?: string, signal?: AbortSignal, visits?: DimensionFilter[]): Promise<FunnelStats> {
  const params = new URLSearchParams()
  appendRange(params, startDate, endDate, period)
  return apiRequest<FunnelStats>(`/sites/${siteId}/funnels/preview?${params.toString()}`, {
    method: 'POST',
    // `visits`: the unsaved funnel's, measured as they would count once saved.
    body: JSON.stringify({ steps: numberedSteps(steps), ...(visits?.length ? { visits } : {}) }),
    ...(signal ? { signal } : {}),
  })
}

/** Chained stats for EVERY funnel on the site in one request — the list surface. */
export async function getAllFunnelStats(site: SiteRef, startDate?: string, endDate?: string, filters?: string, period?: string): Promise<Record<string, FunnelStats>> {
  const params = new URLSearchParams()
  appendRange(params, startDate, endDate, period)
  if (filters) params.append('filters', filters)
  const queryString = params.toString() ? `?${params.toString()}` : ''
  const response = await apiRequest<{ stats: Record<string, FunnelStats> }>(sitePath(site, `/funnels/stats${queryString}`))
  return response?.stats ?? {}
}

export async function getFunnelStats(site: SiteRef, funnelId: string, startDate?: string, endDate?: string, filters?: string, period?: string): Promise<FunnelStats> {
  const params = new URLSearchParams()
  appendRange(params, startDate, endDate, period)
  if (filters) params.append('filters', filters)
  const queryString = params.toString() ? `?${params.toString()}` : ''
  return apiRequest<FunnelStats>(sitePath(site, `/funnels/${funnelId}/stats${queryString}`))
}

export async function getFunnelTrends(
  site: SiteRef, funnelId: string,
  startDate?: string, endDate?: string,
  interval: string = 'day', filters?: string, period?: string
): Promise<FunnelTrends> {
  const params = new URLSearchParams()
  appendRange(params, startDate, endDate, period)
  params.append('interval', interval)
  if (filters) params.append('filters', filters)
  const queryString = params.toString() ? `?${params.toString()}` : ''
  return apiRequest<FunnelTrends>(sitePath(site, `/funnels/${funnelId}/trends${queryString}`))
}

export async function getFunnelBreakdown(
  site: SiteRef, funnelId: string,
  step: number, dimension: string,
  startDate?: string, endDate?: string,
  filters?: string, period?: string
): Promise<FunnelBreakdown> {
  const params = new URLSearchParams()
  params.append('step', step.toString())
  params.append('dimension', dimension)
  appendRange(params, startDate, endDate, period)
  if (filters) params.append('filters', filters)
  const queryString = params.toString() ? `?${params.toString()}` : ''
  return apiRequest<FunnelBreakdown>(sitePath(site, `/funnels/${funnelId}/breakdown${queryString}`))
}
