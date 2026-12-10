'use client'
// The rebuilt Search page's reads, one hook a block. Demo reads (lib/swr/site-read.ts): the demo site is served them
// on the public share surface (pulse-backend internal/api/public_share_routes.go, gsc/v2), a customer's link is not.
import { useSiteSWR } from '@/lib/swr/site-read'
import { dashboardSWRConfig } from '@/lib/swr/dashboard'
import {
  getSearchDailyV2, getSearchGroupV2, getSearchIndexV2, getSearchKeywordsByPageV2, getSearchKeywordsV2, getSearchOverviewV2,
  searchFiltersParam, type KeywordTab, type PairsMeasure, type SearchDailyV2, type SearchGroup, type SearchIndexV2, type SearchKeywordsByPageV2,
  type SearchKeywordsV2, type SearchListV2, type SearchOverviewV2, type SearchQueryV2,
} from '@/lib/api/searchV2'

// No old answer stays on screen while a new one loads: a new range, filter or tab shows the blocks' loading shapes
// (08-12-2026; lib/swr/__tests__/no-old-answer.test.tsx).
const config = dashboardSWRConfig

/** The key's part every read shares: null while the page has no range to ask for, so nothing is fetched. */
const keyOf = (q: SearchQueryV2 | null) => (q && q.start && q.end ? [q.start, q.end, q.type, searchFiltersParam(q.filters)] : null)

export function useSearchOverviewV2(siteId: string, q: SearchQueryV2 | null) {
  return useSiteSWR<SearchOverviewV2>(siteId, 'demo', (siteKey) => { const k = keyOf(q); return k ? ['searchV2Overview', siteKey, ...k] : null }, (ref) => getSearchOverviewV2(ref, q!), config)
}

export function useSearchDailyV2(siteId: string, q: SearchQueryV2 | null) {
  return useSiteSWR<SearchDailyV2>(siteId, 'demo', (siteKey) => { const k = keyOf(q); return k ? ['searchV2Daily', siteKey, ...k] : null }, (ref) => getSearchDailyV2(ref, q!), config)
}

export function useSearchKeywordsV2(siteId: string, q: SearchQueryV2 | null, tab: KeywordTab, limit = 100) {
  return useSiteSWR<SearchKeywordsV2>(siteId, 'demo', (siteKey) => { const k = keyOf(q); return k ? ['searchV2Keywords', siteKey, ...k, tab, limit] : null }, (ref) => getSearchKeywordsV2(ref, q!, tab, limit), config)
}

export function useSearchGroupV2(siteId: string, q: SearchQueryV2 | null, group: SearchGroup, limit = 100) {
  return useSiteSWR<SearchListV2>(siteId, 'demo', (siteKey) => { const k = keyOf(q); return k ? ['searchV2Group', siteKey, ...k, group, limit] : null }, (ref) => getSearchGroupV2(ref, q!, group, limit), config)
}

export function useSearchKeywordsByPageV2(siteId: string, q: SearchQueryV2 | null, brand: 'with' | 'without', limit = 1000, measure: PairsMeasure = 'impressions') {
  return useSiteSWR<SearchKeywordsByPageV2>(siteId, 'demo', (siteKey) => { const k = keyOf(q); return k ? ['searchV2Pairs', siteKey, ...k, brand, limit, measure] : null }, (ref) => getSearchKeywordsByPageV2(ref, q!, brand, limit, measure), config)
}

export function useSearchIndexV2(siteId: string, enabled = true) {
  return useSiteSWR<SearchIndexV2>(siteId, 'demo', (siteKey) => (enabled ? ['searchV2Index', siteKey] : null), (ref) => getSearchIndexV2(ref), config)
}
