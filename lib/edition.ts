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

/** Cloud has every feature. A Feature added above and not listed here fails the type-check. */
const PRESENT: Record<Feature, true> = {
  analyst: true,
  uptime: true,
  performance: true,
  cdn: true,
  reports: true,
  audit: true,
  billing: true,
  support: true,
  betas: true,
}

export function hasFeature(feature: Feature): boolean {
  return PRESENT[feature] === true
}
