// * The Data page's parts that only some editions have, in the Community Edition (replaces components/settings/pages/
// * data/edition.tsx): no Bunny CDN. CDN monitoring is paid (plan D12); Search Console and Bing stay.
import type { EditionService, StatusRead } from '@/components/settings/pages/data/ConnectedServices'

export type EditionServiceStatus = never

/** The section's line: the services it brings numbers from. */
export const SERVICES_LINE = 'Bring numbers from Google and Bing into your dashboard.'

export const useBunnyRead: (siteId: string) => StatusRead<never> | null = () => null

export const BUNNY: EditionService<never, never> | null = null
