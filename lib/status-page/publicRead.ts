// The public status page's read on the server (beta uptime-module, phase 6): the page, its feed and its badge each ask
// pulse-backend's GET /api/v1/status-pages/:name, which answers a published page and the same 404 for an unknown name,
// an unpublished page and a team without the beta. Every request asks the server (which keeps its own answer 30
// seconds): Next's data cache must not hold this read. It keeps a stale answer while it asks again and stores only a
// successful one, so once a page was unpublished its 404 was never stored and the last published copy stayed on show
// (measured on production 09-12-2026: still 200 minutes after the server answered 404). Within one render, the page and
// its metadata share one request (Next dedupes the same GET).
import { env } from '@/lib/env'
import type { PublicStatusPage } from '@/lib/api/statusPage'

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
    cache: 'no-store',
  })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`The status page's read answered ${res.status}`)
  return (await res.json()) as PublicStatusPage
}
