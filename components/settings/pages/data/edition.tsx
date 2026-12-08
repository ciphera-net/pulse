// * The Data page's parts that only some editions have: Bunny CDN among the connected services (CDN monitoring is paid
// * in the self-hosted editions, Community Edition plan D12). The Community Edition's build replaces this file with
// * community/components/settings/pages/data/edition.tsx, which has no Bunny.
import { connectBunny, disconnectBunny, getBunnyPullZones, type BunnyPullZone, type BunnyStatus } from '@/lib/api/bunny'
import { useBunnyStatus } from '@/lib/swr/dashboard'
import type { EditionService, SetupConfig, StatusRead } from './ConnectedServices'

export type EditionServiceStatus = BunnyStatus

/** The section's line: the services it brings numbers from. */
export const SERVICES_LINE = 'Bring numbers from Google, Bing and Bunny into your dashboard.'

/** Bunny CDN's status, read only for someone who manages the integrations (an empty site id reads nothing). */
export function useBunnyRead(siteId: string): StatusRead<BunnyStatus> | null {
  return useBunnyStatus(siteId)
}

const BUNNY_SETUP: SetupConfig<BunnyPullZone> = {
  service: 'bunny',
  note: 'Your API key is stored encrypted, and Pulse uses it only to read CDN numbers.',
  placeholder: 'Paste your Bunny API key',
  loadLabel: 'Load pull zones',
  loadFailed: "Couldn't load your Bunny CDN pull zones. Try again.",
  load: async (siteId, apiKey) => (await getBunnyPullZones(siteId, apiKey)).pull_zones || [],
  selectable: (zones) => zones,
  empty: (all) => (all.length === 0 ? 'This API key has no pull zones.' : null),
  itemLabel: 'Pull zone',
  itemPlaceholder: 'Pick a pull zone',
  itemAriaLabel: 'Pull zone',
  value: (z) => String(z.id),
  label: (z) => z.name,
  connectLabel: 'Connect Bunny CDN',
  connectFailed: "Couldn't connect Bunny CDN. Try again.",
  connected: 'Bunny CDN connected',
  connect: (siteId, apiKey, z) => connectBunny(siteId, apiKey, z.id, z.name),
}

export const BUNNY: EditionService<BunnyStatus, BunnyPullZone> | null = {
  disconnect: disconnectBunny,
  where: (status) => status.pull_zone_name,
  setup: BUNNY_SETUP,
}
