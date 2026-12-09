// The public status page's read on the server (beta uptime-module, phase 6): the page, its feed and its badge each ask
// pulse-backend's GET /api/v1/status-pages/:name, which answers a published page and the same 404 for an unknown name,
// an unpublished page and a team without the beta. Next keeps each answer for STATUS_READ_SECONDS, so the page, its
// metadata, its feed and its badge share one request (the server keeps its own answer 30 seconds too).
import { env } from '@/lib/env'
import type { PublicStatusPage } from '@/lib/api/statusPage'

/** How long the app keeps a page's read before asking the server again. */
export const STATUS_READ_SECONDS = 30

/** A site's domain as the address names it: lower case, letters, digits, dots and hyphens, at most 253 characters. */
const NAME = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/

/** The page's name from the address's segment, or null when it cannot be a site's domain (answered as not found). */
export function statusNameOf(segment: string): string | null {
  let name: string
  try {
    name = decodeURIComponent(segment).trim().toLowerCase()
  } catch {
    return null
  }
  return NAME.test(name) ? name : null
}

/** The status page's read, or null when there is no such page. Any other answer throws, so the page shows its error. */
export async function readPublicStatusPage(name: string): Promise<PublicStatusPage | null> {
  const res = await fetch(`${env.NEXT_PUBLIC_API_URL}/api/v1/status-pages/${encodeURIComponent(name)}`, {
    headers: { Accept: 'application/json' },
    next: { revalidate: STATUS_READ_SECONDS },
  })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`The status page's read answered ${res.status}`)
  return (await res.json()) as PublicStatusPage
}
