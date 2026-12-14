/**
 * What this build of the dashboard has (Community Edition plan §19, D12). Cloud has everything. The Community Edition's
 * build replaces this file with community/lib/edition.ts, where the paid features and Cloud's own parts are absent.
 *
 * The lists that only LINK to a feature (the site menu, settings, the command palette, the shortcuts, the dashboard's
 * default tiles) ask hasFeature() before they show it. The feature's code itself never reaches the community build at
 * all: scripts/community-edition.mjs leaves it out (LEFT_OUT), so a free file cannot import it.
 */
export type Feature =
  /** The AI analyst. */
  | 'analyst'
  /** Uptime monitoring. */
  | 'uptime'
  /** Page speed checks. */
  | 'performance'
  /** CDN monitoring (Bunny). */
  | 'cdn'
  /** Search Console and Bing, and every number from them: paid in the self-hosted editions since 10-12-2026. */
  | 'search'
  /** Growth reports and scheduled email reports. */
  | 'reports'
  /** The team's audit log. */
  | 'audit'
  /** Plans, billing and the events meter: Cloud only. */
  | 'billing'
  /** Help and support from Ciphera: Cloud only. */
  | 'support'
  /** A team's switch for beta features: Cloud only (the Community Edition's betas are fixed by each release). */
  | 'betas'
  /**
   * Pulse's guides and answers on its public site (the integration guides at /integrations, the FAQ at /faq): Cloud
   * only. A Community Edition server does not serve those pages, and the guides show Cloud's tag.
   */
  | 'guides'
  /**
   * Email to the people of a team: the Notifications page and every email it switches (paid in the self-hosted
   * editions; the Community Edition sends none since 10-12-2026).
   */
  | 'email'

/** Cloud has every feature. A Feature added above and not listed here fails the type-check. */
const PRESENT: Record<Feature, true> = {
  analyst: true,
  uptime: true,
  performance: true,
  cdn: true,
  search: true,
  reports: true,
  audit: true,
  billing: true,
  support: true,
  betas: true,
  guides: true,
  email: true,
}

export function hasFeature(feature: Feature): boolean {
  return PRESENT[feature] === true
}

/**
 * The credit the dashboard owes the source of the places it shows (countries, regions, cities), shown beside them by
 * components/dashboard/GeoCredit.tsx; null when it owes none. Cloud shows none: the credit is the Community
 * Edition's, whose image carries DB-IP's database (community/lib/edition.ts).
 */
export type GeoCredit = { label: string; href: string }
export const GEO_CREDIT: GeoCredit | null = null

/**
 * The edition's name in the dashboard's logo, under "Pulse" (picked on 10-12-2026: stacked, in the app's grey); null
 * in Cloud, whose logo says "Pulse" alone. components/PulseWordmark.tsx draws it.
 */
export const EDITION_CAPTION: string | null = null

/**
 * How long the dashboard's API client waits for a READ, one number per try (lib/api/client.ts): a read with no answer
 * when a try runs out is cancelled and sent again with the next. Null keeps the client's own rule, ruling R68's 10 s
 * then 30 s, which Cloud uses because a read can be held on its way through the edge.
 */
export const READ_TRIES_MS: readonly number[] | null = null
