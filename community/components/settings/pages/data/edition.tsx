// * The Data page's parts that only some editions have, in the Community Edition (replaces components/settings/pages/
// * data/edition.tsx): none. Search Console, Bing and Bunny CDN are paid (plan D12; Search Console and Bing since
// * 10-12-2026), so the page has no Connected services section and no line about them.
import type { ComponentType } from 'react'

/** Never made here: there is no service to read. Declared so the Data page builds against this file. */
export interface ServiceReads {
  isLoading: boolean
}

/** There is no service to read. */
export const useServiceReads: (siteId: string) => ServiceReads | null = () => null

export const ServicesSection: ComponentType<{ siteId: string; reads: ServiceReads }> | null = null
