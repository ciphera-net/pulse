import { renderSnippet, type Integration } from '@/lib/integrations'
import { EVENTS_ORIGIN, PLATFORM_SNIPPETS, SCRIPT_ORIGIN, TAG_NAMES_EVENTS_ORIGIN } from '@/lib/tracker-hosts'

/**
 * The tracking script a site pastes: ONE builder for every surface that shows it (onboarding's install panel and the
 * General settings page), so the two can never print different tags for the same site.
 *
 * 🔑 Since 14-11-2026 (tracker v1.9.0) the tag is the SAME for every site whatever its choices: the script takes its
 * options from the site's saved settings, which the server sends, and the server enforces them. Until then each
 * choice was a data-* flag written into the tag here (data-no-scroll, data-ignore-dnt, …) plus a second tag for
 * interactions, so a saved choice did nothing until the owner pasted the tag again; on 14-11-2026 five of the seven
 * live tags that could be read disagreed with their settings. The choices below are still the site's settings, saved
 * through featuresPayload; they just no longer change the text.
 * Design: Pulse/docs/plans/14-11-2026-one-tag-settings-from-server-design.md
 *
 * 🔑 Since tracker v1.12.0 the tag also carries the site's own key, `data-site-key`: the one part of the text that
 * differs from site to site besides the address. The script sends it with every event, and the server asks it only
 * when the address alone would refuse the visit (a site added as www.example.com whose page is on example.com, a
 * tag placed without an address). A tag without the key works as it always did, for good.
 * Design: Pulse/docs/plans/03-12-2026-site-key-design.md
 */

// * Every copied script names the rolling files, so a site gets each new version without replacing its tag. The option
// * to lock a site to one version (Subresource Integrity) was removed on 07-11-2026; tags pasted with it keep loading
// * the js.ciphera.net/v<version>/ copies, which stay on the CDN. The hosts are the edition's (lib/tracker-hosts.ts):
// * Cloud's CDN and API, or a self-hosted server's own origin.

/** The core script's three features, each a switch in the site's settings. */
export const FEATURE_KEYS = ['scroll', 'outbound', 'downloads'] as const
export type FeatureKey = (typeof FEATURE_KEYS)[number]

/** The interactions companion's three kinds, each a switch in the site's settings. */
export const INTERACTION_KEYS = ['clicks', 'copy', 'forms'] as const
export type InteractionKey = (typeof INTERACTION_KEYS)[number]

/** The site's tracking settings as the settings pages edit them. */
export interface ScriptChoices {
  features: Record<FeatureKey, boolean>
  /** Interactions capture (clicks, copies and forms): off unless a site opted in. */
  interactions: boolean
  kinds: Record<InteractionKey, boolean>
}

/**
 * A site's stored choices, with today's defaults for anything unset: the three features and the three kinds on, the
 * companion off. Keys this builder does not know (`sri`, `storage`, `ttl`) are ignored. The two privacy-signal switches
 * (Do Not Track, Global Privacy Control) were removed on 05-12-2026: every site leaves out browsers that send Do Not
 * Track and counts those that send Global Privacy Control, and no setting changes that.
 */
export function choicesFrom(sf: Record<string, unknown> | null | undefined): ScriptChoices {
  const s = sf ?? {}
  const on = (k: string, d: boolean) => (s[k] != null ? Boolean(s[k]) : d)
  return {
    features: { scroll: on('scroll', true), outbound: on('outbound', true), downloads: on('downloads', true) },
    interactions: on('interactions', false),
    kinds: { clicks: on('clicks', true), copy: on('copy', true), forms: on('forms', true) },
  }
}

/**
 * The keys of `script_features` these choices own. A caller MERGES them over the site's stored object, never replaces
 * it: legacy keys (storage, ttl, sri) must survive a save, the stored-but-unread contract of the visitor-recognition
 * and version-lock removals.
 */
export function featuresPayload(c: ScriptChoices): Record<string, unknown> {
  return { ...c.features, interactions: c.interactions, ...c.kinds }
}

/** A site's key exactly as the server writes it. Anything else is no key, and is never written into a tag. */
const SITE_KEY = /^[0-9a-f]{16}$/

/**
 * The two cuts the tag goes through: the domain keeps the hostname characters only, and the key is kept only when it
 * IS a key. See trackingScript for why. The file of lib/install-patch.ts cuts nothing: it refuses a domain or a key it
 * cannot take as it stands (isInstallDomain, isInstallKey), as pulse-backend's twin of it does.
 */
export const tagDomain = (domain: string): string => domain.replace(/[^a-zA-Z0-9.-]/g, '')
export const tagKey = (siteKey: string | null | undefined): string | null => (siteKey && SITE_KEY.test(siteKey) ? siteKey : null)

/**
 * The script text: a platform's own wiring (next/script and the like) when the platform has one, otherwise the
 * universal tag. The same for every site on the same platform, whatever its settings (see the header), but for the
 * site's own address and key.
 *
 * 🔴 The domain is cut to the hostname character set before it is written: the text is pasted into the site's
 * <head>, so a double quote in it could break out of `data-domain` and add an attacker's `src` to the site's page.
 *
 * 🔴 The key is written only when it IS a key (16 characters of 0-9a-f), for the same reason and for one more: a
 * site whose key this page has not loaded gets the tag without one, never an empty or a made-up one. A tag with no
 * key works; a tag with a wrong one would send it with every visit.
 */
export function trackingScript(domain: string, platform: Integration | undefined, siteKey?: string | null): string {
  const safeDomain = tagDomain(domain)
  const key = tagKey(siteKey)
  if (PLATFORM_SNIPPETS && platform?.snippet?.code) {
    // * No flags and no companion line: the registry's snippets still accept both for older callers. The registry
    // * writes the key in the snippet's own syntax (an attribute, or an object's entry), straight after the domain.
    return renderSnippet(platform.snippet, safeDomain, [], null, key)
  }
  const keyAttr = key ? ` data-site-key="${key}"` : ''
  const apiAttr = TAG_NAMES_EVENTS_ORIGIN ? ` data-api="${EVENTS_ORIGIN}"` : ''
  return `<script defer data-domain="${safeDomain}"${keyAttr}${apiAttr} src="${SCRIPT_ORIGIN}/script.js"></script>`
}

/** The two directives a site with a Content Security Policy adds. */
export const CSP_DIRECTIVES = `script-src ${SCRIPT_ORIGIN}; connect-src ${EVENTS_ORIGIN}`
