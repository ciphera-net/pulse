/**
 * What the Community Edition's dashboard has: this file replaces lib/edition.ts in its build. The paid features (plan
 * D12) and Cloud's own parts (plan §9) are absent; their code is left out of the build (scripts/community-edition.mjs,
 * LEFT_OUT), and the lists that link to them ask here first.
 */
export type Feature =
  | 'analyst'
  | 'uptime'
  | 'performance'
  | 'cdn'
  | 'search'
  | 'reports'
  | 'audit'
  | 'billing'
  | 'support'
  | 'betas'
  | 'guides'
  | 'email'

const ABSENT: ReadonlySet<Feature> = new Set<Feature>([
  'analyst',
  'uptime',
  'performance',
  'cdn',
  // Search Console and Bing are paid like CDN monitoring (since 10-12-2026).
  'search',
  'reports',
  'audit',
  'billing',
  'support',
  'betas',
  // Pulse's integration guides and FAQ live on pulse.ciphera.net: this server has no such pages, and the guides show
  // Cloud's tag (lib/setup/integrations-guide.ts has no guide here for the same reason).
  'guides',
  // A Community Edition server sends no email (since 10-12-2026): no Notifications page, no reset or
  // confirmation links.
  'email',
])

export function hasFeature(feature: Feature): boolean {
  return !ABSENT.has(feature)
}

/**
 * The credit the dashboard owes the source of the places it shows (components/dashboard/GeoCredit.tsx). The Community
 * Edition's image carries DB-IP's IP to City Lite database (deploy/Dockerfile, CC BY 4.0), and DB-IP's terms ask a web
 * application for a link back to DB-IP.com on pages that display or use its results, in the words of its own snippet.
 * An install that points GEOIP_DB_PATH at another database owes that database's credit instead.
 */
export type GeoCredit = { label: string; href: string }
export const GEO_CREDIT: GeoCredit | null = { label: 'IP Geolocation by DB-IP', href: 'https://db-ip.com' }

/** The edition's name in the dashboard's logo, under "Pulse" (components/PulseWordmark.tsx). */
export const EDITION_CAPTION: string | null = 'Community Edition'

/**
 * One try of two minutes for a READ (lib/api/client.ts). A Community Edition server has no edge that could hold a
 * request on its way, and on a small one a long range's first read takes about half a minute (measured 11-12-2026 on
 * 2 CPUs, a year of 10,000 pageviews a day: 25 to 34 s). Cloud's 10 s retry threw that work away and its 30 s cut the
 * second try. The server waits as long.
 */
export const READ_TRIES_MS: readonly number[] | null = [120_000]
