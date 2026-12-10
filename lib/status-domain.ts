// A site's status page on the site's own domain (the Uptime module's phase 6, release step 3; owner rulings R25 and
// R41): the site owner points a subdomain at domains.pulse.ciphera.net, the status pull zone in front of this app.
// That zone (and nothing else) sets STATUS_HOST_HEADER to the hostname the visitor asked for, overwriting any value
// the visitor sent. pulse.ciphera.net's own zone never sets it, so a request that carries it is either a visit to a
// site's own domain or one somebody forged for themselves, which can only ever see a public status page (the
// middleware answers 404 for everything else, and pulse.ciphera.net's zone sends `/`, `/feed.xml` and `/badge.svg` to
// the marketing app, never here).
//
// Plan: Pulse/docs/plans/07-12-2026-uptime-module-build-plan.md, "Phase 6's design", bullet "The site's own domain".
//
// A neutral module, outside lib/status-page/ (which the Community Edition leaves out, scripts/community-edition.mjs):
// the middleware and the app-wide parts (the layout, the interaction script, the own tracker, the service worker) are
// free code and read it.

/** The header the status pull zone's edge rule sets: `X-Pulse-Status-Host: {{hostname}}`. */
export const STATUS_HOST_HEADER = 'x-pulse-status-host'

const HOSTNAME = /^(?=.{4,253}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/

/** The site's own domain a request was made on, or null for a request to Pulse itself. */
export function statusHostOf(headers: { get(name: string): string | null }): string | null {
  const raw = headers.get(STATUS_HOST_HEADER)
  if (!raw) return null
  const host = raw.trim().toLowerCase().replace(/\.$/, '')
  return HOSTNAME.test(host) ? host : null
}

/**
 * The addresses a site's own domain answers, each with the status route's path it is served from: the page, its feed
 * and its badge. Every other address on that domain answers 404 (the page's favicon comes from /api/favicon, which the
 * middleware never sees).
 */
export const STATUS_DOMAIN_PATHS: Readonly<Record<string, string>> = Object.freeze({ '/': '', '/feed.xml': '/feed.xml', '/badge.svg': '/badge.svg' })

/**
 * Whether a route is a status page served on the site's own domain: the middleware's rewrite keeps the visitor's own
 * address (`/`) while the route that answers is /status/<host>, so the matched route says "status" and the path does
 * not start with /status/. Never true on Pulse's own host, where a status page's path always does.
 */
export function isStatusDomainRoute(pathname: string | null | undefined, segments: readonly string[] | null | undefined): boolean {
  return segments?.[0] === 'status' && !(pathname ?? '').startsWith('/status/')
}

/** Whether a route is a status page at all: on Pulse's host by its path, on a site's own domain by its matched route. */
export function isAnyStatusRoute(pathname: string | null | undefined, segments: readonly string[] | null | undefined): boolean {
  return (!!pathname && pathname.startsWith('/status/')) || segments?.[0] === 'status'
}
