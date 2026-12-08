/**
 * What the Community Edition's dashboard has: this file replaces lib/edition.ts in its build. The paid features (plan
 * D12) and Cloud's own parts (plan §9) are absent; their code is left out of the build (scripts/community-edition.mjs,
 * LEFT_OUT), and the lists that link to them ask here first.
 */
export type Feature = 'analyst' | 'uptime' | 'performance' | 'cdn' | 'reports' | 'audit' | 'billing' | 'support' | 'betas'

const ABSENT: ReadonlySet<Feature> = new Set<Feature>([
  'analyst',
  'uptime',
  'performance',
  'cdn',
  'reports',
  'audit',
  'billing',
  'support',
  'betas',
])

export function hasFeature(feature: Feature): boolean {
  return !ABSENT.has(feature)
}
