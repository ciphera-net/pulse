// Changing a site's address until its first visit (pulse-backend `POST /api/v1/sites/:id/address/lookup` and
// `PUT /api/v1/sites/:id/address`; owner ruling R10: free to change while the site has no data, locked once visits
// are counted).
//
// The first route says what a change to a typed address would do and looks at the new address; it changes nothing.
// The second makes the change. One verdict serves both, so a look-up never promises what the change then refuses
// for another reason, except for what happened in between (a first visit, somebody taking the address), which the
// change answers as `locked` or `taken`.
//
// Answers are parsed, never cast. A shape this file does not know is an error the caller sees, not a screen drawn
// from fields that are not there.
import apiRequest, { ApiError } from './client'
import { parseLook, type SiteLookupLook } from './site-lookup'

/** What is connected to a site and was matched to its address. The person removes these before a change. */
export type SiteAddressAttachment = 'search_console' | 'bing' | 'cdn' | 'import'

/** Why a change would not be made. */
export type SiteAddressRefusal =
  | { change: 'same'; /** The address as Pulse registers it. */ host: string }
  | { change: 'invalid' }
  | { change: 'locked'; host: string }
  | { change: 'attached'; host: string; attached: SiteAddressAttachment[] }
  | { change: 'yours'; host: string; /** The team's other live site at that address. */ site_id: string }
  | { change: 'pending_deletion'; host: string }
  | { change: 'taken'; host: string }

/** The look-up's answer: the change would be made (with what Pulse found at the new address), or why not. */
export type SiteAddressLookup = { change: 'ok'; host: string; look: SiteLookupLook } | SiteAddressRefusal

/** The change's answer: made, refused with its reason, or past the site's ten changes a day. */
export type SiteAddressChange = { change: 'ok'; host: string } | SiteAddressRefusal | { change: 'limited' }

const ATTACHMENTS: readonly SiteAddressAttachment[] = ['search_console', 'bing', 'cdn', 'import']

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)

function unknownShape(what: string): never {
  throw new Error(`The site address answer came in a shape this app does not know (${what}).`)
}

/** Reads a verdict that is not `ok`, or returns null when `raw.change` is `ok`. Throws on any other shape. */
function parseRefusal(raw: Record<string, unknown>): SiteAddressRefusal | null {
  if (raw.change === 'invalid') return { change: 'invalid' }
  const host = text(raw.host)
  if (!host) return unknownShape('no host')
  switch (raw.change) {
    case 'ok':
      return null
    case 'same':
    case 'locked':
    case 'pending_deletion':
    case 'taken':
      return { change: raw.change, host }
    case 'attached': {
      const list = raw.attached
      if (!Array.isArray(list) || list.length === 0 || !list.every((a) => ATTACHMENTS.includes(a as SiteAddressAttachment))) {
        return unknownShape('attached without a known list')
      }
      return { change: 'attached', host, attached: list as SiteAddressAttachment[] }
    }
    case 'yours': {
      const siteId = text(raw.site_id)
      return siteId ? { change: 'yours', host, site_id: siteId } : unknownShape('a site of yours without its id')
    }
    default:
      return unknownShape('an unknown value of change')
  }
}

/** Reads the look-up's answer into the union above, or throws when it is not one of its shapes. */
export function parseSiteAddressLookup(raw: unknown): SiteAddressLookup {
  if (!isRecord(raw)) return unknownShape('not an object')
  const refusal = parseRefusal(raw)
  if (refusal) return refusal
  return { change: 'ok', host: raw.host as string, look: parseLook(raw.look) }
}

/**
 * Asks what changing the site's address to `site` (as the person typed or pasted it) would do, and what Pulse found
 * at the new address. It changes nothing. Rejects as every API call does, and when the answer is not one of the
 * shapes above.
 */
export async function lookupSiteAddress(siteId: string, site: string): Promise<SiteAddressLookup> {
  const raw = await apiRequest<unknown>(`/sites/${siteId}/address/lookup`, {
    method: 'POST',
    body: JSON.stringify({ site }),
  })
  return parseSiteAddressLookup(raw)
}

/**
 * Changes the site's address to `site`. A refusal is an answer here, never a thrown error: the server's 409 carries
 * the verdict, and its 429 says the site is past its ten changes a day. Everything else rejects as every API call
 * does (a network fault, another status as `ApiError`), and so does an answer in a shape this file does not know.
 */
export async function changeSiteAddress(siteId: string, site: string): Promise<SiteAddressChange> {
  let raw: unknown
  try {
    raw = await apiRequest<unknown>(`/sites/${siteId}/address`, {
      method: 'PUT',
      body: JSON.stringify({ site }),
    })
  } catch (e) {
    if (e instanceof ApiError && e.status === 429) return { change: 'limited' }
    if (e instanceof ApiError && e.status === 409 && isRecord(e.data)) {
      const refusal = parseRefusal(e.data)
      return refusal ?? unknownShape('a refusal that says ok')
    }
    throw e
  }
  if (!isRecord(raw)) return unknownShape('not an object')
  const refusal = parseRefusal(raw)
  if (refusal) return unknownShape('a refusal answered as a success')
  return { change: 'ok', host: raw.host as string }
}
