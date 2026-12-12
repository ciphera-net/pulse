// The look at an address before a site is added (pulse-backend `POST /api/v1/sites/lookup`; owner ruling R9: look
// and confirm, never block). One answer for a typed address: what adding it would do for this team (`add`) and,
// when it can be added, what Pulse found there (`look`).
//
// Never block is in the answer's shape: every way the look can fail to happen is `look.status: 'unchecked'`, which a
// screen goes on from. Only `add` says no, and it says only what creating the site would itself refuse. Creating
// the site stays the judge: an answer can be minutes old.
//
// The answer is parsed, never cast. A shape this file does not know is an error the caller sees, not a screen
// drawn from fields that are not there.
import apiRequest, { ApiError, apiRequestBlob } from './client'

export interface SiteLookupPlatform {
  /** An id of the integrations registry (`wordpress`, `nextjs`, ...). */
  id: string
  name: string
}

/** What Pulse found at an address that can be added. */
export type SiteLookupLook =
  | {
      status: 'found'
      /** What the site calls itself. A stranger's text: draw it as text. */
      name: string | null
      platform: SiteLookupPlatform | null
      /** Where the visit ended, when that is another address. */
      final_host: string | null
      /**
       * A ticket to a picture of the site's first screen, only when the look asked for one (`lookupSite`'s `picture`)
       * and one is being drawn or exists. `fetchSitePicture` reads it.
       */
      picture?: string
    }
  | { status: 'unreachable' }
  | {
      /** Pulse did not look. Never a reason to stop the person: the address can still be added. */
      status: 'unchecked'
      reason: 'paused' | 'limited' | 'busy'
    }

export type SiteLookup =
  | { add: 'ok'; /** The address as Pulse will register it. */ host: string; look: SiteLookupLook }
  | { add: 'invalid' }
  | { add: 'yours'; host: string; /** The team's own live site at that address. */ site_id: string }
  | {
      add: 'pending_deletion'
      host: string
      /**
       * The team's own site in the bin, so the screen can offer to restore it (R262). Absent when the asker's role is
       * limited to other sites (the server's rule for "yours").
       */
      site_id?: string
    }
  | { add: 'taken'; host: string }
  | { add: 'limit'; host: string; limit: { sites: number; /** The limit is an agreed offer's own. */ agreed: boolean } }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)

function unknownShape(what: string): never {
  throw new Error(`The site look-up answered in a shape this app does not know (${what}).`)
}

/** Reads the look's half of an answer. Shared with the look-up for a change of address (site-address.ts). */
export function parseLook(raw: unknown): SiteLookupLook {
  if (!isRecord(raw)) return unknownShape('no look for an address that can be added')
  switch (raw.status) {
    case 'found': {
      const p = raw.platform
      const platform = isRecord(p) && text(p.id) && text(p.name) ? { id: p.id as string, name: p.name as string } : null
      const picture = text(raw.picture)
      return { status: 'found', name: text(raw.name), platform, final_host: text(raw.final_host), ...(picture ? { picture } : {}) }
    }
    case 'unreachable':
      return { status: 'unreachable' }
    case 'unchecked':
      if (raw.reason === 'paused' || raw.reason === 'limited' || raw.reason === 'busy') {
        return { status: 'unchecked', reason: raw.reason }
      }
      return unknownShape('an unchecked look without a known reason')
    default:
      return unknownShape('an unknown look status')
  }
}

/** Reads the server's answer into the union above, or throws when it is not one of its shapes. */
export function parseSiteLookup(raw: unknown): SiteLookup {
  if (!isRecord(raw)) return unknownShape('not an object')
  if (raw.add === 'invalid') return { add: 'invalid' }
  const host = text(raw.host)
  if (!host) return unknownShape('no host')
  switch (raw.add) {
    case 'ok':
      return { add: 'ok', host, look: parseLook(raw.look) }
    case 'yours': {
      const siteId = text(raw.site_id)
      return siteId ? { add: 'yours', host, site_id: siteId } : unknownShape('a site of yours without its id')
    }
    case 'pending_deletion': {
      const siteId = text(raw.site_id)
      return siteId ? { add: 'pending_deletion', host, site_id: siteId } : { add: 'pending_deletion', host }
    }
    case 'taken':
      return { add: 'taken', host }
    case 'limit': {
      const l = raw.limit
      if (!isRecord(l) || typeof l.sites !== 'number' || !Number.isInteger(l.sites) || l.sites < 0 || typeof l.agreed !== 'boolean') {
        return unknownShape('a limit without its number')
      }
      return { add: 'limit', host, limit: { sites: l.sites, agreed: l.agreed } }
    }
    default:
      return unknownShape('an unknown value of add')
  }
}

/**
 * Asks what adding `site` (as the person typed or pasted it) would do for the signed-in team, and what Pulse found
 * there. With `picture`, a found site's answer also carries a ticket to a picture of its first screen: a screen asks
 * only when it shows the picture, so nothing is drawn for nobody. Rejects as every API call does (a network fault, a
 * 4xx or 5xx as `ApiError`), and when the answer is not one of the shapes above.
 */
export async function lookupSite(site: string, { picture = false }: { picture?: boolean } = {}): Promise<SiteLookup> {
  const raw = await apiRequest<unknown>('/sites/lookup', {
    method: 'POST',
    body: JSON.stringify(picture ? { site, picture: true } : { site }),
  })
  return parseSiteLookup(raw)
}

/** What a picture's ticket answers: the picture, "being drawn, ask again", or "none will come". */
export type SitePicture = { state: 'ready'; blob: Blob } | { state: 'drawing' } | { state: 'none' }

/**
 * Asks for the picture a look's ticket names (pulse-backend `POST /api/v1/sites/lookup/picture`, the ticket in the body
 * so it is in no log): 200 is the WebP, 202 means it is being drawn, 404 means none will come. A ticket lives 30
 * minutes and opens only for the person whose look made it. Rejects on a network fault or another error, which a
 * screen treats as "none".
 */
export async function fetchSitePicture(ticket: string): Promise<SitePicture> {
  try {
    const { blob } = await apiRequestBlob('/sites/lookup/picture', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket }),
    })
    // 200 answers the image and 202 a small JSON body: the type tells them apart.
    if (blob.type.startsWith('image/webp')) return { state: 'ready', blob }
    return { state: 'drawing' }
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return { state: 'none' }
    throw err
  }
}
