// * The paid features' data hooks: uptime monitoring, page speed and CDN monitoring (Community Edition plan, D12).
// * lib/swr/dashboard.ts re-exports them; the Community Edition's build replaces this file with
// * community/lib/swr/dashboard-paid.ts, which has none, so no paid read reaches it.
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
      keepPreviousData: true,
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
      keepPreviousData: true,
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
      keepPreviousData: true,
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
      keepPreviousData: true,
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
    { ...dashboardSWRConfig, keepPreviousData: true }
  )
}

// * Hook for BunnyCDN daily stats (bandwidth & requests per day)
export function useBunnyDailyStats(siteId: string, startDate: string, endDate: string, period?: string) {
  return useSiteSWR<{ daily_stats: BunnyDailyRow[] }>(
    siteId, 'demo',
    (siteKey) => siteId && startDate && endDate ? ['bunnyDailyStats', siteKey, period ?? '', startDate, endDate] : null,
    (ref) => fetchers.bunnyDailyStats(ref, startDate, endDate, period),
    { ...dashboardSWRConfig, keepPreviousData: true }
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
    { ...dashboardSWRConfig, keepPreviousData: true, dedupingInterval: 60 * 1000 }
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
      keepPreviousData: true,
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
    { ...dashboardSWRConfig, refreshInterval: 60 * 1000, dedupingInterval: 10 * 1000, keepPreviousData: true }
  )
}

// * Hook for Performance score history (trend chart)
export function usePerformanceHistory(siteId: string, strategy: 'mobile' | 'desktop', days = 90) {
  return useSiteSWR<PerformanceCheck[]>(
    siteId, 'demo',
    (siteKey) => siteId ? ['performanceHistory', siteKey, strategy, days] : null,
    (ref) => fetchers.performanceHistory(ref, strategy, days),
    { ...dashboardSWRConfig, refreshInterval: 60 * 1000, dedupingInterval: 10 * 1000, keepPreviousData: true }
  )
}
