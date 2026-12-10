// Adding a site (part 5 of the setup flow; owner rulings R9 "look at the address and confirm, never block", R56, R61,
// R65, R78): the rules the page (components/setup-flow/AddSite.tsx) draws by, kept apart so they are read without a
// server. What the look-up says comes from the server (lib/api/site-lookup.ts); creating the site stays the judge.
import type { SiteLookup } from '@/lib/api/site-lookup'

/** The longest name a site may have (the add-site form's own limit). */
export const SITE_NAME_MAX = 100

/** Business's site count: named when a team at a smaller plan's limit is told what covers more. */
export const BUSINESS_SITES = 25

/** The address as creation is asked for it when no look-up answered for it: the typed text, trimmed, in lower case. */
export function typedHost(typed: string): string {
  return typed.trim().toLowerCase()
}

/**
 * The name a new site gets: what the site calls itself when Pulse found one, else its address. A stranger's text, so
 * its white space is tidied and it is cut to the form's limit; it is drawn as text and changed later in Settings.
 */
export function siteNameFor(host: string, found: string | null): string {
  const name = (found ?? '').replace(/\s+/g, ' ').trim()
  return (name || host).slice(0, SITE_NAME_MAX)
}

/** Where the look at the typed address stands. */
export type Look =
  | { kind: 'idle' }
  | { kind: 'looking'; typed: string }
  | { kind: 'answer'; typed: string; answer: SiteLookup }
  /** The look-up call itself failed (the network, a 5xx). Never a reason to stop: creation judges the address. */
  | { kind: 'failed'; typed: string }

/**
 * What "Add site" would create from where the look stands, or null when it may not be pressed yet. `kept` is the
 * person's "Use this address" after an address Pulse could not open, or after a look-up that did not answer.
 */
export function addable(look: Look, kept: boolean): { host: string; name: string } | null {
  if (look.kind === 'failed') return kept ? { host: typedHost(look.typed), name: typedHost(look.typed) } : null
  if (look.kind !== 'answer' || look.answer.add !== 'ok') return null
  const { host, look: seen } = look.answer
  if (seen.status === 'found') return { host, name: siteNameFor(host, seen.name) }
  if (seen.status === 'unchecked') return { host, name: host }
  return kept ? { host, name: host } : null
}

/** The plan-limit answer's words, from the server's numbers: never a plan the team is already on. */
export function limitLines(limit: { sites: number; agreed: boolean }, agreedNotice: string): { lead: string; more: string | null } {
  if (limit.agreed) return { lead: agreedNotice, more: null }
  return {
    lead: limit.sites === 1 ? 'Your plan covers 1 site, and it is in use.' : `Your plan covers ${limit.sites} sites, and they are all in use.`,
    more: limit.sites < BUSINESS_SITES ? `Business covers ${BUSINESS_SITES} sites.` : null,
  }
}
