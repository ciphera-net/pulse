'use client'

import useSWR from 'swr'
import { useFeature } from '@/lib/features'
import { getMonitoringDefault, NEITHER_STARTS, type MonitoringDefault } from '@/lib/api/monitoring-default'
import type { Site } from '@/lib/api/sites'

/** The beta's Unleash flag (pulse-backend internal/features). */
export const MONITORING_DEFAULT_FLAG = 'monitoring-on-by-default'

/**
 * Whether this site's uptime monitoring and performance checks start by themselves at its first event, for the
 * Uptime and Performance pages' off states. `null` while that is not known yet: the page holds its skeleton, so it
 * never shows "is off" and then swaps it for "turns on by itself".
 *
 * It is asked only where the answer can be yes: the active team has the beta and the site has sent no event
 * (`first_event_at` is null; the member record always carries the field). Anywhere else the answer is known without
 * a request: neither. A failed read claims nothing either, and the page shows its "is off" state, which is still true:
 * the feature is off, and its button still turns it on.
 */
export function useStartsAtFirstEvent(site: Site | undefined): MonitoringDefault | null {
  const beta = useFeature(MONITORING_DEFAULT_FLAG)
  const noEventYet = site?.first_event_at === null
  const { data, error } = useSWR<MonitoringDefault>(
    site && noEventYet && beta === true ? ['monitoring-default', site.id] : null,
    () => getMonitoringDefault(site!.id),
    { revalidateOnFocus: false },
  )
  if (!site) return null
  if (!noEventYet || beta === false) return NEITHER_STARTS
  if (beta === null) return null
  if (error) return NEITHER_STARTS
  return data ?? null
}
