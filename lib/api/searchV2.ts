// The rebuilt Search page's reads (beta new-search): pulse-backend's /sites/:id/gsc/v2/*. Every read takes the kind
// of result, the dates and the page's filters, and answers from the same rows, so under any filter the figures at the
// top are the sum of every list on the page. Each answer carries the range it read (its end on the last day Google
// has reported) and the period before, so the page draws days the server chose, never days of its own making.
import apiRequest from './client'
import { sitePath, type SiteRef } from '@/lib/scope/site-ref'
import { serializeFilters, type DimensionFilter } from '@/lib/filters'
import { alpha2ToAlpha3 } from '@/lib/utils/countryCodes'

/** Google's kinds of result, in the order of the page's switch. */
export const SEARCH_TYPES = ['web', 'image', 'video', 'news', 'discover'] as const
export type SearchType = (typeof SEARCH_TYPES)[number]

export interface SearchFigures {
  clicks: number
  impressions: number
  /** Clicks per time shown, 0 to 1. */
  ctr: number
  /** Weighted by the times shown; null where nothing was shown, and for Discover (no search, no position). */
  position: number | null
}

export interface SearchRange {
  start: string
  /** The last day read: the day Google has reported up to, when that falls inside the range asked for. */
  end: string
  before_start: string
  before_end: string
  /** The last day Google's data reaches for this kind (null: nothing yet). */
  through: string | null
  /** The oldest day from which the data is complete (null: the first fill has not finished). */
  filled_from: string | null
}

export interface SearchOverviewV2 { range: SearchRange; now: SearchFigures; before: SearchFigures }
export interface SearchDayV2 extends SearchFigures { date: string }
export interface SearchDailyV2 { range: SearchRange; days: SearchDayV2[]; before: SearchDayV2[] }

/** A list's row: a keyword (key, the page it brought the most clicks to, whether it holds the site's name), a page, a
 * country (Google's three letters) or a device. `before` is null when it had nothing in the period before. A Lost
 * keyword has nothing now: its figures are in `before`. */
export interface SearchRowV2 {
  key: string
  page?: string
  brand?: boolean
  now: SearchFigures
  before: SearchFigures | null
}
export interface SearchListV2 { range: SearchRange; rows: SearchRowV2[]; total: number }

export const KEYWORD_TABS = ['top', 'rising', 'falling', 'new', 'lost', 'name'] as const
export type KeywordTab = (typeof KEYWORD_TABS)[number]
export interface SearchKeywordsV2 extends SearchListV2 { tab: KeywordTab }

/** One keyword on one page: the clicks the page took from it and the times Google showed it there. */
export interface SearchPairV2 {
  path: string
  query: string
  clicks: number
  impressions: number
  position: number | null
  brand?: boolean
}
export interface SearchKeywordsByPageV2 {
  range: SearchRange
  pairs: SearchPairV2[]
  /** Every pair that brought a click, the ones past the limit included, and their clicks. */
  pairs_total: number
  clicks: number
  /** The different keywords and pages among every pair. */
  keywords: number
  pages: number
  /** The clicks of the keywords holding the site's name, counted whether or not they are drawn. */
  brand_clicks: number
  /** Keywords Google showed without a click. */
  unclicked: number
  /** Which pairs `pairs` holds: the ones that brought a click (clicks), or every pair Google showed (impressions). */
  measure: PairsMeasure
  /** The impressions of every pair Google showed, how many pairs that is, and the different keywords and pages among
   * them, the ones past the limit included. */
  shown: number
  shown_pairs: number
  shown_keywords: number
  shown_pages: number
}
/** The pairs of Keywords by page: those that brought a click, the most clicks first, or every pair Google showed,
 * the most impressions first. */
export type PairsMeasure = 'clicks' | 'impressions'

export type IndexState = 'indexed' | 'crawled' | 'discovered' | 'canonical' | 'noindex' | 'notfound' | 'unknown' | 'excluded' | 'error'
export interface SearchIndexDayV2 { day: string; state: IndexState }
export interface SearchIndexPageV2 {
  path: string
  /** Its place in the last check's list, the most visited first. */
  rank: number
  state: IndexState
  /** Google's own words for the state. */
  coverage: string
  last_crawl: string | null
  google_canonical?: string
  days: SearchIndexDayV2[]
}
export interface SearchIndexV2 { checked_on: string | null; pages: SearchIndexPageV2[] }

/** What every read of the page asks. */
export interface SearchQueryV2 {
  start: string
  end: string
  type: SearchType
  filters: DimensionFilter[]
}

/**
 * The page's filters as the Search reads take them. The page keeps the dashboard's own values, so a filter means the
 * same on every page and a saved set fits both: a country by its two letters ("NO"), a device in lowercase. The Search
 * reads take Google's: a country by its three letters ("nor"); a device in any case. A country the converter does not
 * know is sent as it is, and the server refuses it out loud rather than counting nothing.
 */
export function searchFiltersParam(filters: DimensionFilter[]): string {
  return serializeFilters(filters.map((f) => (f.dimension === 'country'
    ? { ...f, values: f.values.map((v) => (alpha2ToAlpha3(v) ?? v).toLowerCase()) }
    : f)))
}

function query(q: SearchQueryV2, extra: Record<string, string | number> = {}): string {
  const params = new URLSearchParams({ start_date: q.start, end_date: q.end, type: q.type })
  const filters = searchFiltersParam(q.filters)
  if (filters) params.set('filters', filters)
  for (const [k, v] of Object.entries(extra)) params.set(k, String(v))
  return params.toString()
}

export function getSearchOverviewV2(site: SiteRef, q: SearchQueryV2): Promise<SearchOverviewV2> {
  return apiRequest<SearchOverviewV2>(sitePath(site, `/gsc/v2/overview?${query(q)}`))
}

export function getSearchDailyV2(site: SiteRef, q: SearchQueryV2): Promise<SearchDailyV2> {
  return apiRequest<SearchDailyV2>(sitePath(site, `/gsc/v2/daily?${query(q)}`))
}

export function getSearchKeywordsV2(site: SiteRef, q: SearchQueryV2, tab: KeywordTab, limit: number): Promise<SearchKeywordsV2> {
  return apiRequest<SearchKeywordsV2>(sitePath(site, `/gsc/v2/keywords?${query(q, { tab, limit })}`))
}

export type SearchGroup = 'pages' | 'countries' | 'devices'
export function getSearchGroupV2(site: SiteRef, q: SearchQueryV2, group: SearchGroup, limit: number): Promise<SearchListV2> {
  return apiRequest<SearchListV2>(sitePath(site, `/gsc/v2/${group}?${query(q, { limit })}`))
}

export function getSearchKeywordsByPageV2(site: SiteRef, q: SearchQueryV2, brand: 'with' | 'without', limit: number, measure: PairsMeasure): Promise<SearchKeywordsByPageV2> {
  return apiRequest<SearchKeywordsByPageV2>(sitePath(site, `/gsc/v2/keywords-by-page?${query(q, { brand, limit, measure })}`))
}

export function getSearchIndexV2(site: SiteRef): Promise<SearchIndexV2> {
  return apiRequest<SearchIndexV2>(sitePath(site, '/gsc/v2/index'))
}

const DAY = 86_400_000

/**
 * Every day of [start, end] in order, the days the server answered and the rest at zero: no click, nothing shown, and
 * no position (a day nobody saw a result has none; the chart breaks there instead of drawing a 0, which on a position
 * axis would read as first place). Pure, UTC days, as Google reports them.
 */
export function fillDays(days: readonly SearchDayV2[], start: string, end: string): SearchDayV2[] {
  const byDate = new Map(days.map((d) => [d.date, d]))
  const out: SearchDayV2[] = []
  const last = Date.parse(`${end}T00:00:00Z`)
  for (let t = Date.parse(`${start}T00:00:00Z`); t <= last; t += DAY) {
    const date = new Date(t).toISOString().slice(0, 10)
    out.push(byDate.get(date) ?? { date, clicks: 0, impressions: 0, ctr: 0, position: null })
  }
  return out
}
