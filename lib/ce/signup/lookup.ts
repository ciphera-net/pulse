/**
 * The look-up of a typed address, for somebody who has no account yet.
 *
 * It asks Pulse (`POST /api/tools/site-lookup`), never this service: reading a stranger's address from a server is a
 * job with its own guards, and Pulse's backend already holds them (the address checked at the moment of connecting,
 * limits per visitor, a daily budget, a kill switch). The address goes in the request's body, so it is in no access
 * log, and the request carries no cookie.
 *
 * 🔴 THE PAGE NEVER WAITS ON IT AND IS NEVER BLOCKED BY IT (owner ruling R9: look and confirm, never block). There
 * are three answers and no error: a site that was found, an address the server calls no address, and everything
 * else. "Everything else" is a site that did not answer, a limit, a paused or busy service, a timeout and a network
 * fault alike: the person is shown "Pulse could not open …" with "Use this address", and goes on.
 *
 * One more answer is the server's, not the site's: on a server that still needs its first account, the look-up takes
 * the setup code (lib/ce/signup/setup-code.ts), and a page opened without it is refused (403, code `setup_code`). Then
 * the first run says so in the ruled sentence: there is no going on without the code.
 */
import { isSiteHost } from './site-host'
import { setupCodeHeaders } from './setup-code'

export const LOOKUP_URL = '/api/tools/site-lookup'

/**
 * The server gives one look 8 seconds in all, so its own answer ("that site did not answer") arrives inside this.
 * What ends here is a look-up whose answer got lost on the way.
 */
export const LOOKUP_TIMEOUT_MS = 10_000

const NAME_MAX = 80
const PLATFORM_MAX = 40
/** A picture ticket as the server makes it: 16 random bytes in unpadded base64url. Anything else is no ticket. */
const TICKET = /^[A-Za-z0-9_-]{22}$/

export type LookupAnswer =
  | {
      status: 'found'
      host: string
      name: string | null
      platform: string | null
      /**
       * A ticket to a picture of the site's first screen (owner rulings R55, R80), or null when none is coming. It
       * opens one picture for 30 minutes and is never kept in the tab's storage (picture.ts).
       */
      picture: string | null
    }
  | { status: 'unreachable'; host: string }
  | { status: 'invalid' }
  /** The server refused the page's setup code: the first account cannot be made from this page. */
  | { status: 'setup_code' }

export interface LookupDeps {
  fetch: typeof fetch
  timeoutMs?: number
  /** The setup code the page was opened with, sent in its header; none for a page without one. */
  setupCode?: string | null
}

/** A line of text from the server, as the page will draw it: a string with something in it, cut to a sane length. */
function line(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text ? text.slice(0, max) : null
}

export async function lookUpSite(host: string, deps: LookupDeps): Promise<LookupAnswer> {
  const unreachable: LookupAnswer = { status: 'unreachable', host }
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), deps.timeoutMs ?? LOOKUP_TIMEOUT_MS)
  try {
    const res = await deps.fetch(LOOKUP_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...setupCodeHeaders(deps.setupCode) },
      // The page shows the site's first screen once Pulse has drawn it (R55), so the look asks for one.
      body: JSON.stringify({ site: host, picture: true }),
      credentials: 'omit',
      signal: abort.signal,
    })
    // The one refusal the person can act on: the server does not take this for an address.
    if (res.status === 422) return { status: 'invalid' }
    if (res.status === 403) {
      const refused = (await res.json().catch(() => null)) as { code?: unknown } | null
      if (refused?.code === 'setup_code') return { status: 'setup_code' }
    }
    if (!res.ok) return unreachable
    const data = (await res.json()) as {
      status?: unknown
      host?: unknown
      name?: unknown
      platform?: { name?: unknown } | null
      picture?: unknown
    } | null
    if (!data || typeof data !== 'object') return unreachable
    // The server may hand back the address in its own tidy form. Only a site host is taken from it.
    const answered = isSiteHost(data.host) ? data.host : host
    if (data.status === 'found') {
      return {
        status: 'found',
        host: answered,
        name: line(data.name, NAME_MAX),
        platform: line(data.platform?.name, PLATFORM_MAX),
        picture: typeof data.picture === 'string' && TICKET.test(data.picture) ? data.picture : null,
      }
    }
    return { status: 'unreachable', host: answered }
  } catch {
    // A network fault, a timeout, an answer that is no JSON: none of them is the person's problem.
    return unreachable
  } finally {
    clearTimeout(timer)
  }
}
