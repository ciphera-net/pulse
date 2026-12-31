'use client'
// The Uptime module's reads of ONE check (beta uptime-module): its range by the hour, its newest checks and the checks
// inside an incident. The site-wide reads (status, incidents) are the app's own hooks (lib/swr/dashboard.ts), shared
// with today's page.
//
// 🔴 None of these keeps the previous answer while a new key loads. The app's uptime hooks do (keepPreviousData), which
// is right for a change of dates on one monitor; here the key also changes with the PICKED CHECK, and holding the last
// answer would draw one check's hours and checks under another's name until the new read lands.
import { dashboardSWRConfig } from '@/lib/swr/dashboard'
import { useSiteSWR } from '@/lib/swr/site-read'
import { getMonitorChecks, getMonitorChecksBetween, getUptimeCheckSeen, getUptimeDomain, getUptimeMaintenance, getUptimeResponseTimes, type UptimeCheck, type UptimeCheckSeen, type UptimeDomainFacts, type UptimeMaintenanceList, type UptimePeriodToken, type UptimeResponseTimesResponse } from '@/lib/api/uptime'
import { getUptimeStatusPage, type UptimeStatusPageView } from '@/lib/api/statusPage'

/** The range by the hour (where the server keeps raw checks), with its exact summary: the heat map and Slowest 5%. */
export function useCheckHours(siteId: string, monitorId: string | undefined, start: string, end: string, period?: UptimePeriodToken) {
  return useSiteSWR<UptimeResponseTimesResponse>(
    siteId, 'demo',
    (siteKey) => (siteId && monitorId && start && end ? ['uptimeCheckHours', siteKey, monitorId, period ?? '', start, end] : null),
    (ref) => getUptimeResponseTimes(ref, monitorId as string, start, end, period, true),
    { ...dashboardSWRConfig, refreshInterval: 60_000, dedupingInterval: 10_000, keepPreviousData: false },
  )
}

/** A check's newest checks, newest first: the Checks tab. */
export function useCheckChecks(siteId: string, monitorId: string | undefined, limit = 200) {
  return useSiteSWR<UptimeCheck[]>(
    siteId, 'demo',
    (siteKey) => (siteId && monitorId ? ['uptimeCheckChecks', siteKey, monitorId, limit] : null),
    (ref) => getMonitorChecks(ref, monitorId as string, limit),
    { ...dashboardSWRConfig, refreshInterval: 30_000, dedupingInterval: 10_000, keepPreviousData: false },
  )
}

/** The checks made between two instants, oldest first: an incident's "Checks during it". */
export function useChecksBetween(siteId: string, monitorId: string | undefined, from: string | null, to: string | null) {
  return useSiteSWR<{ checks: UptimeCheck[]; more: boolean }>(
    siteId, 'demo',
    (siteKey) => (siteId && monitorId && from && to ? ['uptimeChecksBetween', siteKey, monitorId, from, to] : null),
    (ref) => getMonitorChecksBetween(ref, monitorId as string, from as string, to as string),
    { ...dashboardSWRConfig, dedupingInterval: 30_000, keepPreviousData: false },
  )
}

/**
 * What the checker saw on the check that opened an incident (phase 2), null when nothing was kept for it. A demo-class
 * read (the demo has its public route since the release); what was kept never changes, so it is read once.
 */
export function useCheckSeen(siteId: string, monitorId: string | undefined, checkId: string | null) {
  return useSiteSWR<UptimeCheckSeen | null>(
    siteId, 'demo',
    (siteKey) => (siteId && monitorId && checkId ? ['uptimeCheckSeen', siteKey, monitorId, checkId] : null),
    (ref) => getUptimeCheckSeen(ref, monitorId as string, checkId as string),
    { ...dashboardSWRConfig, refreshInterval: 0, revalidateOnFocus: false, dedupingInterval: 300_000, keepPreviousData: false },
    { once: true },
  )
}

/**
 * A domain expiry check's registration (phase 3): null until the first read (within a minute of the check's creation),
 * so it is read each minute until it has an answer, then each hour (the registry is read once a day).
 */
export function useCheckDomain(siteId: string, monitorId: string | undefined) {
  return useSiteSWR<UptimeDomainFacts | null>(
    siteId, 'demo',
    (siteKey) => (siteId && monitorId ? ['uptimeCheckDomain', siteKey, monitorId] : null),
    (ref) => getUptimeDomain(ref, monitorId as string),
    { ...dashboardSWRConfig, refreshInterval: (data) => (data ? 3_600_000 : 60_000), revalidateOnFocus: false, dedupingInterval: 30_000, keepPreviousData: false },
  )
}

/**
 * The site's planned work (phase 5): every window with its occurrences, worked out by the server in the site's time
 * zone. A demo-class read (the demo has its public route since the release; a share link has none, and the page then
 * offers no Maintenance tab), read again each minute so a window that starts or ends shows without a reload.
 */
export function useUptimeMaintenance(siteId: string, enabled = true) {
  return useSiteSWR<UptimeMaintenanceList>(
    siteId, 'demo',
    (siteKey) => (siteId && enabled ? ['uptimeMaintenance', siteKey] : null),
    (ref) => getUptimeMaintenance(ref),
    { ...dashboardSWRConfig, refreshInterval: 60_000, dedupingInterval: 10_000, keepPreviousData: false },
  )
}

/**
 * The site's status page settings (phase 6): a member read ('member': never made under a public scope, where it has no
 * route), asked when the popup opens and not again while it stays open, so the popup's form is never reset under the
 * person typing in it.
 */
export function useUptimeStatusPage(siteId: string, enabled: boolean) {
  return useSiteSWR<UptimeStatusPageView>(
    siteId, 'member',
    (siteKey) => (siteId && enabled ? ['uptimeStatusPage', siteKey] : null),
    () => getUptimeStatusPage(siteId),
    { ...dashboardSWRConfig, refreshInterval: 0, revalidateOnFocus: false, dedupingInterval: 5_000, keepPreviousData: false },
    { once: true },
  )
}
