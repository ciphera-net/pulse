// * The Data page's parts that only some editions have: its Connected services section (Search Console, Bing and Bunny
// * CDN, all paid in the self-hosted editions: Community Edition plan, D12; Search Console and Bing since 10-12-2026).
// * The Community Edition's build replaces this file with community/components/settings/pages/data/edition.tsx, which
// * has none, so its Data page has neither the section nor its line.
import type { ComponentType } from 'react'
import { useBingStatus, useBunnyStatus, useGSCStatus } from '@/lib/swr/dashboard'
import { ConnectedServices, type ServiceReads } from './ConnectedServices'

export type { ServiceReads }

/** The services' statuses, read only for someone who manages the integrations (an empty site id reads nothing). */
export function useServiceReads(siteId: string): ServiceReads | null {
  const gsc = useGSCStatus(siteId)
  const bing = useBingStatus(siteId)
  const bunny = useBunnyStatus(siteId)
  return { gsc, bing, bunny, isLoading: Boolean(gsc.isLoading || bing.isLoading || bunny.isLoading) }
}

/** The Connected services section, drawn from those statuses. */
export const ServicesSection: ComponentType<{ siteId: string; reads: ServiceReads }> | null = ConnectedServices
