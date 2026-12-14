// * The paid features' data hooks: uptime monitoring, page speed, CDN monitoring, and Search Console and Bing (Community
// * Edition plan, D12; Search Console and Bing since 10-12-2026). lib/swr/dashboard.ts re-exports them; the Community
// * Edition's build replaces this file with community/lib/swr/dashboard-paid.ts, which has none, so no paid read
// * reaches it.
import { useSiteSWR } from '@/lib/swr/site-read'
import { dashboardSWRConfig } from '@/lib/swr/config'
import type { SiteRef } from '@/lib/scope/site-ref'
import {
  getUptimeStatus,
  getUptimeIncidents,
  getUptimeResponseTimes,
  getMonitorChecks,
  type UptimeStatusResponse,
  type UptimeIncidentsResponse,
  type UptimeResponseTimesResponse,
  type UptimeCheck,
  type UptimePeriodToken,
} from '@/lib/api/uptime'
import { getPerformanceConfig, getPerformanceLatest, getPerformanceHistory, type PerformanceConfig, type PerformanceCheck, type PerformanceLatest } from '@/lib/api/performance'
import { getBunnyStatus, getBunnyOverview, getBunnyDailyStats, getBunnyRegions, getBunnyLive } from '@/lib/api/bunny'
import type { BunnyStatus, BunnyOverview, BunnyDailyRow, BunnyRegionsResponse, BunnyLiveResponse } from '@/lib/api/bunny'
import { getBingStatus, getBingOverview, getBingDailyTotals, type BingStatus, type BingOverview, type BingDailyRow, type BingDateBasis } from '@/lib/api/bing'
import { getGSCStatus, getGSCOverview, getGSCTopQueries, getGSCTopPages, getGSCDailyTotals, getGSCNewQueries, getGSCTopCountries, getGSCTopDevices, getGSCOpportunities, getGSCQueryPages, getGSCPageQueries, getGSCQueryTrend } from '@/lib/api/gsc'
import type { GSCStatus, GSCOverview, GSCQueryResponse, GSCPageResponse, GSCDailyTotal, GSCNewQueries, GSCCountryResponse, GSCDeviceResponse, GSCOpportunityResponse, GSCQueryTrendPoint } from '@/lib/api/gsc'

const fetchers = {
  uptimeStatus: (site: SiteRef, start?: string, end?: string, period?: UptimePeriodToken) => getUptimeStatus(site, start, end, period),
  uptimeIncidents: (site: SiteRef, start: string, end: string, period?: UptimePeriodToken) => getUptimeIncidents(site, start, end, 200, period),
  uptimeResponseTimes: (site: SiteRef, monitorId: string, start: string, end: string, period?: UptimePeriodToken) =>
    getUptimeResponseTimes(site, monitorId, start, end, period),
  uptimeChecks: (site: SiteRef, monitorId: string, limit: number) => getMonitorChecks(site, monitorId, limit),
  performanceConfig: (site: SiteRef) => getPerformanceConfig(site),
  performanceLatest: (site: SiteRef) => getPerformanceLatest(site),
  performanceHistory: (site: SiteRef, strategy: 'mobile' | 'desktop', days: number) => getPerformanceHistory(site, strategy, days),
  bunnyStatus: (site: SiteRef) => getBunnyStatus(site),
  bunnyOverview: (site: SiteRef, start: string, end: string, period?: string) => getBunnyOverview(site, start, end, period),
  bunnyDailyStats: (site: SiteRef, start: string, end: string, period?: string) => getBunnyDailyStats(site, start, end, period),
  bunnyRegions: (site: SiteRef, start: string, end: string, period?: string) => getBunnyRegions(site, start, end, period),
  bunnyLive: (site: SiteRef) => getBunnyLive(site),
  gscStatus: (site: SiteRef) => getGSCStatus(site),
  bingStatus: (site: SiteRef) => getBingStatus(site),
  gscOverview: (site: SiteRef, start: string, end: string) => getGSCOverview(site, start, end),
  gscTopQueries: (site: SiteRef, start: string, end: string, limit: number, offset: number) => getGSCTopQueries(site, start, end, limit, offset),
  gscTopPages: (site: SiteRef, start: string, end: string, limit: number, offset: number) => getGSCTopPages(site, start, end, limit, offset),
  gscDailyTotals: (site: SiteRef, start: string, end: string) => getGSCDailyTotals(site, start, end),
  gscNewQueries: (site: SiteRef, start: string, end: string) => getGSCNewQueries(site, start, end),
  gscTopCountries: (site: SiteRef, start: string, end: string, limit: number, offset: number) => getGSCTopCountries(site, start, end, limit, offset),
  gscTopDevices: (site: SiteRef, start: string, end: string) => getGSCTopDevices(site, start, end),
  gscOpportunities: (site: SiteRef, start: string, end: string, limit: number) => getGSCOpportunities(site, start, end, limit),
}

// * Hook for uptime status (refreshes every 30s to match original polling).
// * start/end are UTC calendar days; omitted = the API's 90-day default.
export function useUptimeStatus(siteId: string, start?: string, end?: string, period?: UptimePeriodToken) {
  return useSiteSWR<UptimeStatusResponse>(
    siteId, 'demo',
    // 🔴 Requires the dates. This keyed on siteId ALONE, so a page withholding
    // its range while the period resolved still fired — the one gate the other
    // hooks give for free by null-keying on an empty date.
    (siteKey) => siteId && start && end ? ['uptimeStatus', siteKey, period ?? '', start, end] : null,
    (ref) => fetchers.uptimeStatus(ref, start, end, period),
    {
      ...dashboardSWRConfig,
      refreshInterval: 30 * 1000,
      dedupingInterval: 10 * 1000,
    }
  )
}

// * Hook for uptime incident episodes overlapping the range
export function useUptimeIncidents(siteId: string, start: string, end: string, period?: UptimePeriodToken) {
  return useSiteSWR<UptimeIncidentsResponse>(
    siteId, 'demo',
    (siteKey) => siteId && start && end ? ['uptimeIncidents', siteKey, period ?? '', start, end] : null,
    (ref) => fetchers.uptimeIncidents(ref, start, end, period),
    {
      ...dashboardSWRConfig,
      refreshInterval: 60 * 1000,
      dedupingInterval: 10 * 1000,
    }
  )
}

// * Hook for the server-bucketed latency series (the server owns hour/day
// * granularity and echoes it — never re-bucket client-side)
export function useUptimeResponseTimes(siteId: string, monitorId: string | undefined, start: string, end: string, period?: UptimePeriodToken) {
  return useSiteSWR<UptimeResponseTimesResponse>(
    siteId, 'demo',
    (siteKey) => siteId && monitorId ? ['uptimeResponseTimes', siteKey, monitorId, period ?? '', start, end] : null,
    (ref) => fetchers.uptimeResponseTimes(ref, monitorId as string, start, end, period),
    {
      ...dashboardSWRConfig,
      refreshInterval: 60 * 1000,
      dedupingInterval: 10 * 1000,
    }
  )
}

// * Hook for a monitor's recent raw checks (replaces the page's imperative
// * useEffect fetch — same SWR error/retry semantics as everything else)
export function useUptimeChecks(siteId: string, monitorId: string | undefined, limit = 50) {
  return useSiteSWR<UptimeCheck[]>(
    siteId, 'demo',
    (siteKey) => siteId && monitorId ? ['uptimeChecks', siteKey, monitorId, limit] : null,
    (ref) => fetchers.uptimeChecks(ref, monitorId as string, limit),
    {
      ...dashboardSWRConfig,
      refreshInterval: 30 * 1000,
      dedupingInterval: 10 * 1000,
    }
  )
}

// * Hooks for the CDN page: route class `demo` throughout.
// * Hook for BunnyCDN connection status
export function useBunnyStatus(siteId: string) {
  return useSiteSWR<BunnyStatus>(
    siteId, 'demo',
    (siteKey) => siteId ? ['bunnyStatus', siteKey] : null,
    (ref) => fetchers.bunnyStatus(ref),
    { ...dashboardSWRConfig, refreshInterval: 60 * 1000, dedupingInterval: 30 * 1000 }
  )
}

// * Hook for BunnyCDN overview metrics (bandwidth, requests, cache hit rate)
export function useBunnyOverview(siteId: string, startDate: string, endDate: string, period?: string) {
  return useSiteSWR<BunnyOverview>(
    siteId, 'demo',
    (siteKey) => siteId && startDate && endDate ? ['bunnyOverview', siteKey, period ?? '', startDate, endDate] : null,
    (ref) => fetchers.bunnyOverview(ref, startDate, endDate, period),
    { ...dashboardSWRConfig }
  )
}

// * Hook for BunnyCDN daily stats (bandwidth & requests per day)
export function useBunnyDailyStats(siteId: string, startDate: string, endDate: string, period?: string) {
  return useSiteSWR<{ daily_stats: BunnyDailyRow[] }>(
    siteId, 'demo',
    (siteKey) => siteId && startDate && endDate ? ['bunnyDailyStats', siteKey, period ?? '', startDate, endDate] : null,
    (ref) => fetchers.bunnyDailyStats(ref, startDate, endDate, period),
    { ...dashboardSWRConfig }
  )
}

// * Hook for the live edge-region distribution. The backend proxies Bunny's
// * statistics API at request time (there is no stored geo table any more —
// * migration 137), so a slightly longer dedupe keeps a tab-refocus from
// * re-spending the customer's API budget inside the backend's own 2-min cache.
export function useBunnyRegions(siteId: string, startDate: string, endDate: string, period?: string) {
  return useSiteSWR<BunnyRegionsResponse>(
    siteId, 'demo',
    (siteKey) => siteId && startDate && endDate ? ['bunnyRegions', siteKey, period ?? '', startDate, endDate] : null,
    (ref) => fetchers.bunnyRegions(ref, startDate, endDate, period),
    { ...dashboardSWRConfig, dedupingInterval: 60 * 1000 }
  )
}

// * Live trailing-24h hourly stats. 60s refresh matches the backend's own
// * per-replica cache TTL — polling faster only re-reads the cache.
// *
// * A live surface must SELF-HEAL: SWR's poller refuses to revalidate while
// * an error sits in the cache, and the base config's onErrorRetry gives up
// * after three attempts — together they freeze the card for the whole page
// * session after one transient 502. So errors keep retrying on the same 60s
// * cadence indefinitely (auth failures excepted — retrying those makes it
// * worse), and returning to the tab revalidates, same as useRealtime.
export function useBunnyLive(siteId: string) {
  return useSiteSWR<BunnyLiveResponse>(
    siteId, 'demo',
    (siteKey) => siteId ? ['bunnyLive', siteKey] : null,
    (ref) => fetchers.bunnyLive(ref),
    {
      ...dashboardSWRConfig,
      dedupingInterval: 60 * 1000,
      refreshInterval: 60 * 1000,
      revalidateOnFocus: true,
      onErrorRetry: (error: any, _key, _config, revalidate, { retryCount }) => {
        if (error?.status === 401 || error?.status === 403) return
        setTimeout(() => void revalidate({ retryCount }), 60 * 1000)
      },
    }
  )
}

// * Hooks for the Performance page: route class `demo` throughout (a share link serves none of them).
// * Hook for Performance config. GET only: it is the page's read of whether checks are on, and the public
// * route answers it; the write that changes it is a member action the page does not draw publicly.
export function usePerformanceConfig(siteId: string) {
  return useSiteSWR<PerformanceConfig>(
    siteId, 'demo',
    (siteKey) => siteId ? ['performanceConfig', siteKey] : null,
    (ref) => fetchers.performanceConfig(ref),
    { ...dashboardSWRConfig, refreshInterval: 0, dedupingInterval: 10 * 1000 }
  )
}

// * Hook for the latest Performance checks. Returns BOTH the newest successful
// * check per strategy (`checks` — the numbers to render) and the newest attempt
// * per strategy whatever its outcome (`attempts` — what the status line
// * reports). They are not the same thing after a failed check, and treating
// * them as one is how a stale check used to be presented as current.
export function usePerformanceLatest(siteId: string) {
  return useSiteSWR<PerformanceLatest>(
    siteId, 'demo',
    (siteKey) => siteId ? ['performanceLatest', siteKey] : null,
    (ref) => fetchers.performanceLatest(ref),
    { ...dashboardSWRConfig, refreshInterval: 60 * 1000, dedupingInterval: 10 * 1000 }
  )
}

// * Hook for Performance score history (trend chart)
export function usePerformanceHistory(siteId: string, strategy: 'mobile' | 'desktop', days = 90) {
  return useSiteSWR<PerformanceCheck[]>(
    siteId, 'demo',
    (siteKey) => siteId ? ['performanceHistory', siteKey, strategy, days] : null,
    (ref) => fetchers.performanceHistory(ref, strategy, days),
    { ...dashboardSWRConfig, refreshInterval: 60 * 1000, dedupingInterval: 10 * 1000 }
  )
}

// * Hooks for Search Console: route class `demo` throughout (the status, the data and the drill-downs).
// * Hook for GSC connection status
export function useGSCStatus(siteId: string) {
  return useSiteSWR<GSCStatus>(
    siteId, 'demo',
    (siteKey) => siteId ? ['gscStatus', siteKey] : null,
    (ref) => fetchers.gscStatus(ref),
    {
      ...dashboardSWRConfig,
      refreshInterval: 60 * 1000,
      dedupingInterval: 30 * 1000,
    }
  )
}

// * Hook for GSC overview metrics (clicks, impressions, CTR, position)
export function useGSCOverview(siteId: string, start: string, end: string) {
  return useSiteSWR<GSCOverview>(
    siteId, 'demo',
    (siteKey) => siteId && start && end ? ['gscOverview', siteKey, start, end] : null,
    (ref) => fetchers.gscOverview(ref, start, end),
    { ...dashboardSWRConfig }
  )
}

// * Hook for GSC top queries
export function useGSCTopQueries(siteId: string, start: string, end: string, limit = 50, offset = 0) {
  return useSiteSWR<GSCQueryResponse>(
    siteId, 'demo',
    (siteKey) => siteId && start && end ? ['gscTopQueries', siteKey, start, end, limit, offset] : null,
    (ref) => fetchers.gscTopQueries(ref, start, end, limit, offset),
    { ...dashboardSWRConfig }
  )
}

// * Hook for GSC top pages
export function useGSCTopPages(siteId: string, start: string, end: string, limit = 50, offset = 0) {
  return useSiteSWR<GSCPageResponse>(
    siteId, 'demo',
    (siteKey) => siteId && start && end ? ['gscTopPages', siteKey, start, end, limit, offset] : null,
    (ref) => fetchers.gscTopPages(ref, start, end, limit, offset),
    { ...dashboardSWRConfig }
  )
}

// * Hook for GSC daily totals (clicks & impressions per day)
export function useGSCDailyTotals(siteId: string, start: string, end: string) {
  return useSiteSWR<{ daily_totals: GSCDailyTotal[] }>(
    siteId, 'demo',
    (siteKey) => siteId && start && end ? ['gscDailyTotals', siteKey, start, end] : null,
    (ref) => fetchers.gscDailyTotals(ref, start, end),
    { ...dashboardSWRConfig }
  )
}

// * Hook for GSC new queries (queries that appeared in the current period)
export function useGSCNewQueries(siteId: string, start: string, end: string) {
  return useSiteSWR<GSCNewQueries>(
    siteId, 'demo',
    (siteKey) => siteId && start && end ? ['gscNewQueries', siteKey, start, end] : null,
    (ref) => fetchers.gscNewQueries(ref, start, end),
    { ...dashboardSWRConfig }
  )
}

// * Hook for GSC top countries
export function useGSCTopCountries(siteId: string, start: string, end: string, limit = 50, offset = 0) {
  const { data: status } = useGSCStatus(siteId)
  return useSiteSWR<GSCCountryResponse>(
    siteId, 'demo',
    (siteKey) => status?.connected ? [`gsc-top-countries`, siteKey, start, end, limit, offset] : null,
    (ref) => getGSCTopCountries(ref, start, end, limit, offset),
    { ...dashboardSWRConfig }
  )
}

// * Hook for GSC top devices
export function useGSCTopDevices(siteId: string, start: string, end: string) {
  const { data: status } = useGSCStatus(siteId)
  return useSiteSWR<GSCDeviceResponse>(
    siteId, 'demo',
    (siteKey) => status?.connected ? [`gsc-top-devices`, siteKey, start, end] : null,
    (ref) => getGSCTopDevices(ref, start, end),
    { ...dashboardSWRConfig }
  )
}

// * Hook for GSC opportunities (striking-distance queries)
export function useGSCOpportunities(siteId: string, start: string, end: string, limit = 50, offset = 0) {
  const { data: status } = useGSCStatus(siteId)
  return useSiteSWR<GSCOpportunityResponse>(
    siteId, 'demo',
    (siteKey) => status?.connected ? [`gsc-opportunities`, siteKey, start, end, limit, offset] : null,
    (ref) => getGSCOpportunities(ref, start, end, limit, offset),
    { ...dashboardSWRConfig }
  )
}

// * Drill-down: the pages contributing to a query (queries-view expansion). The
// * key includes the query, so each expanded row owns its own cache entry — two
// * quick expands can't cross-render (the old shared-state race). Null key while
// * collapsed (query empty).
export function useGSCQueryPages(siteId: string, query: string, start: string, end: string) {
  return useSiteSWR<GSCPageResponse>(
    siteId, 'demo',
    (siteKey) => siteId && query && start && end ? ['gscQueryPages', siteKey, query, start, end] : null,
    (ref) => getGSCQueryPages(ref, query, start, end),
    { ...dashboardSWRConfig },
  )
}

// * Drill-down: the queries contributing to a page (pages-view expansion).
export function useGSCPageQueries(siteId: string, page: string, start: string, end: string) {
  return useSiteSWR<GSCQueryResponse>(
    siteId, 'demo',
    (siteKey) => siteId && page && start && end ? ['gscPageQueries', siteKey, page, start, end] : null,
    (ref) => getGSCPageQueries(ref, page, start, end),
    { ...dashboardSWRConfig },
  )
}

// * A single query's daily position/clicks trend (queries-view sparkline). Null
// * key until the row is expanded (query empty).
export function useGSCQueryTrend(siteId: string, query: string, start: string, end: string) {
  return useSiteSWR<GSCQueryTrendPoint[]>(
    siteId, 'demo',
    (siteKey) => siteId && query && start && end ? ['gscQueryTrend', siteKey, query, start, end] : null,
    (ref) => getGSCQueryTrend(ref, query, start, end),
    { ...dashboardSWRConfig },
  )
}

// ─── Bing Webmaster Tools ────────────────────────────────────────────────────
//
// * Daily totals only. Bing's per-query endpoint refreshes weekly and takes no date range, so it
// * cannot honour the Search tab's date picker — see pulse-backend migration 134.

// * Bing: route class `demo` throughout.
// * Hook for Bing connection status. Same cadence as GSC: a connect or a sync failure should
// * appear on the settings card without a manual refresh.
export function useBingStatus(siteId: string) {
  return useSiteSWR<BingStatus>(
    siteId, 'demo',
    (siteKey) => siteId ? ['bingStatus', siteKey] : null,
    (ref) => fetchers.bingStatus(ref),
    {
      ...dashboardSWRConfig,
      refreshInterval: 60 * 1000,
      dedupingInterval: 30 * 1000,
    }
  )
}

// * Hook for Bing period totals.
// *
// * 🔑 GATED ON status?.connected, matching every GSC data hook. Without the gate every site
// * without a Bing connection would issue two requests per date change forever, and the endpoint
// * would answer with empty rows that are indistinguishable from "connected, no traffic".
export function useBingOverview(siteId: string, start: string, end: string) {
  const { data: status } = useBingStatus(siteId)
  return useSiteSWR<{ overview: BingOverview; date_basis: BingDateBasis }>(
    siteId, 'demo',
    // The dates too, as every Google read waits for them (03-12-2026, S-F5): they are '' until the period resolves.
    (siteKey) => status?.connected && start && end ? ['bing-overview', siteKey, start, end] : null,
    (ref) => getBingOverview(ref, start, end),
    { ...dashboardSWRConfig }
  )
}

// * Hook for the Bing daily series that backs the chart.
export function useBingDailyTotals(siteId: string, start: string, end: string) {
  const { data: status } = useBingStatus(siteId)
  return useSiteSWR<{ daily_totals: BingDailyRow[]; date_basis: BingDateBasis }>(
    siteId, 'demo',
    (siteKey) => status?.connected && start && end ? ['bing-daily-totals', siteKey, start, end] : null,
    (ref) => getBingDailyTotals(ref, start, end),
    { ...dashboardSWRConfig }
  )
}
