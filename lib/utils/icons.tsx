import { EVENT_KIND, OUTBOUND_KIND, eventPropertyOf } from '@/lib/filters'
import { type ReactNode } from 'react'
import { cdnUrl } from '@/lib/cdn'
import {
  Globe,
  Question,
  DeviceMobile,
  DeviceTablet,
  Desktop,
  Link,
  CursorClick,
  MapPin,
  Buildings,
  FileText,
  MagnifyingGlass,
  Tag,
  FrameCorners,
} from '@phosphor-icons/react'
import { CountryFlag } from '@/components/ui/CountryFlag'
import { FaviconOr } from '@/components/ui/FaviconOr'
import { getChannelIcon } from '@/components/dashboard/channelIcon'
import { hasFlag } from '@/lib/flags'
import { getTimezoneCountry, languageFlagCode } from '@/lib/dashboard/placeFlags'
const ICON_SIZE = 20

/**
 * A brand's mark as the Referrers block draws it: the CDN's file, 20 px, in its own colours. The setup's question "How
 * did you hear about Pulse?" draws Google's, X's and LinkedIn's from here too, with an empty `alt` (its answers' words
 * name them).
 */
export function brandIcon(slug: string, alt: string) {
  return <img src={cdnUrl(`/icons/brands/${slug}.svg`)} alt={alt} width={ICON_SIZE} height={ICON_SIZE} className="inline-block" />
}

import { FAVICON_SERVICE_URL } from './favicon'
export { FAVICON_SERVICE_URL }

// ─── Browser, OS, Device icons (unchanged) ───────────────────────────────────

const BROWSER_ICON_MAP: Record<string, { file: string; ext: 'svg' | 'png' }> = {
  'chrome':           { file: 'chrome',           ext: 'svg' },
  'firefox':          { file: 'firefox',          ext: 'svg' },
  'safari':           { file: 'safari',           ext: 'svg' },
  'edge':             { file: 'edge',             ext: 'svg' },
  'opera':            { file: 'opera',            ext: 'svg' },
  'brave':            { file: 'brave',            ext: 'svg' },
  'vivaldi':          { file: 'vivaldi',          ext: 'svg' },
  'samsung internet': { file: 'samsung-internet', ext: 'svg' },
  'uc browser':       { file: 'uc-browser',       ext: 'svg' },
  'yandex browser':   { file: 'yandex',           ext: 'png' },
  'waterfox':         { file: 'waterfox',         ext: 'png' },
  'pale moon':        { file: 'pale-moon',        ext: 'png' },
  'duckduckgo':       { file: 'duckduckgo',       ext: 'png' },
  'maxthon':          { file: 'maxthon',          ext: 'png' },
  'silk':             { file: 'silk',             ext: 'png' },
  'puffin':           { file: 'puffin',           ext: 'png' },
  'arc':              { file: 'arc',              ext: 'png' },
  'tor':              { file: 'tor',              ext: 'png' },
  'opera mini':       { file: 'opera-mini',       ext: 'png' },
}

const BROWSER_COMPONENT_MAP: Record<string, () => ReactNode> = {
  'facebook browser':  () => brandIcon('facebook', 'Facebook'),
  'instagram browser': () => brandIcon('instagram', 'Instagram'),
  'threads browser':   () => brandIcon('threads', 'Threads'),
  'tiktok browser':    () => brandIcon('tiktok', 'TikTok'),
  'snapchat browser':  () => brandIcon('snapchat', 'Snapchat'),
  'twitter browser':   () => brandIcon('x', 'X'),
  'linkedin browser':  () => brandIcon('linkedin', 'LinkedIn'),
  'pinterest browser': () => brandIcon('pinterest', 'Pinterest'),
  'wechat browser':    () => brandIcon('wechat', 'WeChat'),
  'line browser':      () => brandIcon('line', 'LINE'),
}

export function getBrowserIcon(browserName: string) {
  if (!browserName) return <Globe className="text-neutral-400" />
  const lower = browserName.toLowerCase()
  const component = BROWSER_COMPONENT_MAP[lower]
  if (component) return component()
  const entry = BROWSER_ICON_MAP[lower]
  if (!entry) return <Globe className="text-neutral-500" />
  const src = cdnUrl(`/icons/browsers/${entry.file}.${entry.ext}`)
  return <img src={src} alt={browserName} width={ICON_SIZE} height={ICON_SIZE} className="inline-block" style={{ verticalAlign: '-0.125em' }} />
}

const OS_DARK_INVERT = new Set(['macos', 'playstation'])

const OS_ICON_MAP: Record<string, string> = {
  'windows':     'windows',
  'macos':       'macos',
  'linux':       'linux',
  'android':     'android',
  'ios':         'ios',
  'chromeos':    'chromeos',
  'harmonyos':   'harmonyos',
  'kaios':       'kaios',
  'tizen':       'tizen',
  'webos':       'webos',
  'freebsd':     'freebsd',
  'openbsd':     'openbsd',
  'netbsd':      'netbsd',
  'playstation': 'playstation',
  'xbox':        'xbox',
  'nintendo':    'nintendo',
}

export function getOSIcon(osName: string) {
  if (!osName) return <Question className="text-neutral-400" />
  const file = OS_ICON_MAP[osName.toLowerCase()]
  if (!file) return <Question className="text-neutral-400" />
  const cls = OS_DARK_INVERT.has(file) ? 'inline-block invert' : 'inline-block'
  return <img src={cdnUrl(`/icons/os/${file}.png`)} alt={osName} width={ICON_SIZE} height={ICON_SIZE} className={cls} style={{ verticalAlign: '-0.125em' }} />
}

export function getDeviceIcon(deviceName: string) {
  if (!deviceName) return <Question className="text-neutral-400" />
  const lower = deviceName.toLowerCase()
  if (lower.includes('mobile') || lower.includes('phone')) return <DeviceMobile className="text-neutral-500" />
  if (lower.includes('tablet') || lower.includes('ipad')) return <DeviceTablet className="text-neutral-500" />
  if (lower.includes('desktop') || lower.includes('laptop')) return <Desktop className="text-neutral-500" />

  return <Question className="text-neutral-400" />
}

// ─── Referrer Registry ───────────────────────────────────────────────────────

interface ReferrerEntry {
  display: string
  icon: () => ReactNode
  hostnames?: string[]
  aliases?: string[]
  /**
   * The platform's own address, for referrer-domain mode (PULSE-171). Ingest
   * stores a platform under two spellings: the lowercase host when the browser
   * sent a referrer (reddit.com), and the brand name when it fell back to
   * utm_source or the in-app user agent (Reddit). Domain mode groups and labels
   * a brand-only value of a known platform under this address, so the platform
   * is one row, as it is in name mode. It mirrors pulse-backend's
   * knownReferrerDomains. Absent for rows that have no address of their own
   * (Direct, Shared Link) and for brands that are not a referring site.
   */
  domain?: string
  /**
   * PUL-23: true when the registry has NO curated artwork for this brand. Its
   * mark is then its `domain`'s favicon from the same-origin proxy, like any
   * uncurated referrer, and `icon` (the house globe) is only the fallback when
   * that fetch misses. Without it a known-but-uncurated brand drew a globe
   * forever, because a registry hit skips the favicon path.
   */
  favicon?: true
}

/**
 * Single source of truth for all known referrer brands.
 * Key = canonical label (what getReferrerLabel extracts from hostnames).
 * Adding a new brand = adding one entry here. Nothing else.
 */
const REFERRER_REGISTRY: Record<string, ReferrerEntry> = {
  // ── Special ──
  direct:      { display: 'Direct',      icon: () => <CursorClick className="w-5 h-5 text-neutral-500" /> },
  'shared link': { display: 'Shared Link', icon: () => <Link className="w-5 h-5 text-neutral-500" /> },

  // ── Social / platforms ──
  google:      { display: 'Google',      icon: () => brandIcon('google', 'Google'), domain: 'google.com' },
  facebook:    { display: 'Facebook',    icon: () => brandIcon('facebook', 'Facebook'),    aliases: ['fb'], domain: 'facebook.com' },
  // `twitter`: the backend's label for this platform ("Twitter", from
  // utm_source or the in-app user agent) joins the X row (PUL-23).
  x:           { display: 'X',           icon: () => brandIcon('x', 'X'),                  aliases: ['twitter'], hostnames: ['t.co', 'x.com', 'twitter.com'], domain: 'x.com' },
  linkedin:    { display: 'LinkedIn',    icon: () => brandIcon('linkedin', 'LinkedIn'), domain: 'linkedin.com' },
  instagram:   { display: 'Instagram',   icon: () => brandIcon('instagram', 'Instagram'),  aliases: ['ig'], domain: 'instagram.com' },
  github:      { display: 'GitHub',      icon: () => brandIcon('github', 'GitHub'), domain: 'github.com' },
  youtube:     { display: 'YouTube',     icon: () => brandIcon('youtube', 'YouTube'),      aliases: ['yt'], domain: 'youtube.com' },
  reddit:      { display: 'Reddit',      icon: () => brandIcon('reddit', 'Reddit'), domain: 'reddit.com' },
  whatsapp:    { display: 'WhatsApp',    icon: () => brandIcon('whatsapp', 'WhatsApp'),    hostnames: ['l.wl.co', 'wa.me'], domain: 'whatsapp.com' },
  telegram:    { display: 'Telegram',    icon: () => brandIcon('telegram', 'Telegram'),    hostnames: ['t.me'], domain: 'telegram.org' },
  snapchat:    { display: 'Snapchat',    icon: () => brandIcon('snapchat', 'Snapchat'), domain: 'snapchat.com' },
  pinterest:   { display: 'Pinterest',   icon: () => brandIcon('pinterest', 'Pinterest'), domain: 'pinterest.com' },
  threads:     { display: 'Threads',     icon: () => brandIcon('threads', 'Threads'), domain: 'threads.net' },
  discord:     { display: 'Discord',     icon: () => brandIcon('discord', 'Discord'), domain: 'discord.com' },
  tumblr:      { display: 'Tumblr',      icon: () => <Globe className="w-5 h-5 text-neutral-400" />, favicon: true, domain: 'tumblr.com' },
  quora:       { display: 'Quora',       icon: () => <Globe className="w-5 h-5 text-neutral-400" />, favicon: true, domain: 'quora.com' },
  medium:      { display: 'Medium',      icon: () => <Globe className="w-5 h-5 text-neutral-400" />, favicon: true, domain: 'medium.com' },
  tiktok:      { display: 'TikTok',      icon: () => <Globe className="w-5 h-5 text-neutral-400" />, favicon: true, domain: 'tiktok.com' },
  // PUL-23: the backend stores these as two-word labels ("Product Hunt",
  // "Hacker News", "Stack Overflow") when it falls back to utm_source, hence
  // the spaced aliases. Without an entry the label was URL-parsed as a host.
  producthunt: { display: 'Product Hunt', icon: () => brandIcon('producthunt', 'Product Hunt'), aliases: ['product hunt'], domain: 'producthunt.com' },
  hackernews:  { display: 'Hacker News', icon: () => brandIcon('ycombinator', 'Hacker News'), aliases: ['hacker news'], hostnames: ['news.ycombinator.com'], domain: 'news.ycombinator.com' },
  // PUL-24: utm_source values measured on production. Judge.me's own icon is behind a bot wall
  // (the favicon proxy misses it), so its row shows the globe until a mark is supplied. Shopify
  // Email is an email campaign, not a site anyone came from: no domain, so domain mode keeps its
  // name and it has no open link.
  judgeme:     { display: 'Judge.me',    icon: () => <Globe className="w-5 h-5 text-neutral-400" />, favicon: true, hostnames: ['judge.me'], domain: 'judge.me' },
  zalo:        { display: 'Zalo',        icon: () => brandIcon('zalo', 'Zalo'), hostnames: ['zalo.me'], domain: 'zalo.me' },
  shopifyemail: { display: 'Shopify Email', icon: () => brandIcon('shopify', 'Shopify Email'), aliases: ['shopify email', 'shopify_email'] },
  stackoverflow: { display: 'Stack Overflow', icon: () => brandIcon('stackoverflow', 'Stack Overflow'), aliases: ['stack overflow'], domain: 'stackoverflow.com' },

  // ── Search engines ──
  bing:        { display: 'Bing',        icon: () => brandIcon('bing', 'Bing'), domain: 'bing.com' },
  duckduckgo:  { display: 'DuckDuckGo',  icon: () => brandIcon('duckduckgo', 'DuckDuckGo'), domain: 'duckduckgo.com' },
  brave:       { display: 'Brave',       icon: () => brandIcon('brave', 'Brave'), domain: 'search.brave.com' },
  yahoo:       { display: 'Yahoo',       icon: () => <Globe className="w-5 h-5 text-neutral-400" />, favicon: true, domain: 'yahoo.com' },

  // ── AI assistants ──
  chatgpt:     { display: 'ChatGPT',     icon: () => brandIcon('openai', 'ChatGPT'),                  hostnames: ['chat.openai.com', 'openai.com'], domain: 'chatgpt.com' },
  perplexity:  { display: 'Perplexity',  icon: () => brandIcon('perplexity', 'Perplexity'), domain: 'perplexity.ai' },
  claude:      { display: 'Claude',      icon: () => brandIcon('anthropic', 'Claude'),                 hostnames: ['anthropic.com'], domain: 'claude.ai' },
  gemini:      { display: 'Gemini',      icon: () => brandIcon('googlegemini', 'Gemini'),              hostnames: ['gemini.google.com'], domain: 'gemini.google.com' },
  copilot:     { display: 'Copilot',     icon: () => brandIcon('githubcopilot', 'Copilot'),            hostnames: ['copilot.microsoft.com'], domain: 'copilot.microsoft.com' },
  deepseek:    { display: 'DeepSeek',    icon: () => brandIcon('deepseek', 'DeepSeek'),                hostnames: ['chat.deepseek.com'], domain: 'deepseek.com' },
  grok:        { display: 'Grok',        icon: () => brandIcon('x', 'Grok'),                           hostnames: ['grok.x.ai', 'x.ai'], domain: 'grok.com' },
  you:         { display: 'You.com',     icon: () => <Globe className="w-5 h-5 text-neutral-400" />, favicon: true, domain: 'you.com' },
  phind:       { display: 'Phind',       icon: () => <Globe className="w-5 h-5 text-neutral-400" />, favicon: true, domain: 'phind.com' },
  metaai:      { display: 'Meta AI',     icon: () => brandIcon('meta', 'Meta AI'), aliases: ['meta ai'], hostnames: ['meta.ai'], domain: 'meta.ai' },

  // ── Browsers as referrers ──
  googlechrome: { display: 'Google Chrome', icon: () => <img src={cdnUrl('/icons/browsers/chrome.svg')} alt="Chrome" width={ICON_SIZE} height={ICON_SIZE} className="inline-block" />, hostnames: ['googlechrome.github.io'] },

  // ── Ciphera products ──
  pulse:       { display: 'Pulse',        icon: () => <img src={cdnUrl('/pulse_icon_no_margins.png')} alt="Pulse" width={ICON_SIZE} height={ICON_SIZE} className="inline-block" />, hostnames: ['pulse.ciphera.net', 'pulse-staging.ciphera.net'] },
}

// ── Derived lookup maps (built once at module load) ──

/** alias → registry key (e.g. "ig" → "instagram", "fb" → "facebook") */
const ALIAS_TO_KEY: Record<string, string> = {}

/** exact hostname → registry key (e.g. "t.co" → "x", "t.me" → "telegram") */
const HOSTNAME_TO_KEY: Record<string, string> = {}

/** All known hostnames — union of auto-derived (key + ".com") and explicit hostnames */
const ALL_KNOWN_HOSTNAMES = new Set<string>()

for (const [key, entry] of Object.entries(REFERRER_REGISTRY)) {
  if (entry.aliases) {
    for (const alias of entry.aliases) {
      ALIAS_TO_KEY[alias] = key
    }
  }
  if (entry.hostnames) {
    for (const hostname of entry.hostnames) {
      HOSTNAME_TO_KEY[hostname] = key
      ALL_KNOWN_HOSTNAMES.add(hostname)
    }
  }
  // Auto-derive common hostnames from the key itself
  ALL_KNOWN_HOSTNAMES.add(`${key}.com`)
  ALL_KNOWN_HOSTNAMES.add(`www.${key}.com`)
}

// ── Referrer resolution ──

/** Common subdomains to skip when deriving the main label (e.g. l.instagram.com → instagram). */
const REFERRER_SUBDOMAIN_SKIP = new Set([
  'www', 'm', 'l', 'app', 'mobile', 'search', 'mail', 'drive', 'maps', 'docs',
  'sub', 'api', 'static', 'cdn', 'blog', 'shop', 'support', 'help', 'link',
])

const REFERRER_NO_FAVICON = new Set(['direct', 'shared link', 'unknown', ''])

/**
 * Derives the main label from a hostname (e.g. "l.instagram.com" → "instagram", "google.com" → "google").
 */
function getReferrerLabel(hostname: string): string {
  const withoutWww = hostname.startsWith('www.') ? hostname.slice(4) : hostname
  const parts = withoutWww.split('.')
  if (parts.length >= 2 && REFERRER_SUBDOMAIN_SKIP.has(parts[0])) {
    return parts[1]
  }
  return parts[0] ?? withoutWww
}

// A host never contains whitespace. Chrome's URL parser does not reject one:
// it percent-encodes it, so `new URL('https://Product Hunt').hostname` is
// "product%20hunt" (Firefox and Safari throw). The Referrers card printed that
// as "Product%20hunt" (PUL-23). Every host parse below checks this first.
const HAS_WHITESPACE = /\s/

function getReferrerHostname(referrer: string): string | null {
  if (!referrer || typeof referrer !== 'string') return null
  const trimmed = referrer.trim()
  if (REFERRER_NO_FAVICON.has(trimmed.toLowerCase())) return null
  if (HAS_WHITESPACE.test(trimmed)) return null
  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`)
    return url.hostname.toLowerCase()
  } catch {
    return null
  }
}

/**
 * PULSE-197 — "is this referrer a real, openable website" for the Referrers
 * row's own open-the-site link. NOT `getReferrerHostname` reused unmodified:
 * that function's only existing caller (`getReferrerFavicon`) bails out on a
 * bare, undotted value *before* ever constructing a URL, so reusing it here
 * would have shipped a dead `https://chatgpt/` link for the raw label
 * "ChatGPT" (`new URL('https://ChatGPT')` parses without error — nothing
 * stops a URL constructor from accepting a one-label host with no TLD).
 *
 * The rule:
 *   1. One of the special non-URL values (direct/shared link/unknown/'') → no link.
 *   2. A DOTTED raw value → trust it as a real hostname (same URL-parse
 *      `getReferrerHostname` does, but gated on the dot FIRST — the exact
 *      gate `getReferrerFavicon` applies before it ever reaches a bare brand
 *      label).
 *   3. A bare (undotted) value that exactly matches a REGISTRY brand or alias
 *      (e.g. "ChatGPT", "fb") → that brand's own address (`domain`), else its
 *      first declared hostname (`hostnames[0]`), else no link: a brand with
 *      no address of its own (Shopify Email) is not guessed one.
 *   4. A bare value that matches NO registry entry → no link — a referrer
 *      label with nowhere real to send a click (an in-app name the tracker
 *      recorded, not a brand this registry knows).
 *
 * `https://${hostname}/` is always the SITE's home, not the specific
 * referring URL — a merged row can represent several referring URLs on one
 * domain, and opening the home domain is the legible, always-safe choice.
 */
export function getOpenHostname(referrer: string | null | undefined): string | null {
  if (!referrer || typeof referrer !== 'string') return null
  const trimmed = referrer.trim()
  const lower = trimmed.toLowerCase()
  if (REFERRER_NO_FAVICON.has(lower)) return null
  if (lower.includes('.') && !HAS_WHITESPACE.test(trimmed)) {
    try {
      // A real scheme check, not startsWith('http'): a schemeless hostname such as
      // httpbin.org or http2.pro starts with those letters too and must still link.
      const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`)
      if (url.hostname.includes('.')) return url.hostname.toLowerCase()
    } catch {
      // Not a parseable URL even with a dot — fall through to the
      // bare-registry check below. (A value with whitespace never gets here:
      // Chrome would percent-encode it into a fake host, so it goes straight
      // to the registry, where a spaced alias such as "product hunt" lives.)
    }
  }
  const key = REFERRER_REGISTRY[lower] ? lower : ALIAS_TO_KEY[lower]
  const entry = key ? REFERRER_REGISTRY[key] : null
  if (!entry) return null
  // The platform's own address first (PUL-23). `hostnames` lists the hosts a
  // referrer can ARRIVE from, which include shorteners and redirectors:
  // hostnames[0] sent "X" to t.co, "WhatsApp" to l.wl.co and "Claude" to
  // anthropic.com.
  if (entry.domain) return entry.domain
  if (entry.hostnames && entry.hostnames.length) return entry.hostnames[0]
  // No address of its own (Shopify Email: an email campaign). Never a guessed
  // `${key}.com`, which would link "Shopify Email" to shopifyemail.com (PUL-24).
  return null
}

/** The referring site's home URL, or null when `getOpenHostname` finds none. */
export function getOpenUrl(referrer: string | null | undefined): string | null {
  const hostname = getOpenHostname(referrer)
  return hostname ? `https://${hostname}/` : null
}

/**
 * Resolves a raw referrer string to a registry entry.
 * Returns null if no known brand matches (unknown domain → use favicon service).
 */
function resolveReferrer(referrer: string): ReferrerEntry | null {
  if (!referrer || typeof referrer !== 'string') return null
  const lower = referrer.trim().toLowerCase()

  // 1. Exact registry key match (e.g. "Direct", "Reddit", "Google")
  if (REFERRER_REGISTRY[lower]) return REFERRER_REGISTRY[lower]

  // 2. Alias match (e.g. "ig" → instagram, "fb" → facebook)
  const aliasKey = ALIAS_TO_KEY[lower]
  if (aliasKey) return REFERRER_REGISTRY[aliasKey]

  // 3. Hostname-based matching
  const hostname = getReferrerHostname(referrer)
  if (!hostname) return null

  // 3a. Exact hostname match (e.g. "t.co" → x, "t.me" → telegram)
  const hostnameKey = HOSTNAME_TO_KEY[hostname]
  if (hostnameKey) return REFERRER_REGISTRY[hostnameKey]

  // 3b. Label-based lookup (e.g. "old.reddit.com" → label "reddit" → registry hit)
  const label = getReferrerLabel(hostname)
  if (REFERRER_REGISTRY[label]) return REFERRER_REGISTRY[label]

  // 3c. Check alias from label (e.g. hostname "ig.something.com" → label "ig" → alias → instagram)
  const labelAliasKey = ALIAS_TO_KEY[label]
  if (labelAliasKey) return REFERRER_REGISTRY[labelAliasKey]

  return null
}

// ── Public API (same signatures as before) ──

/** True when the value resolves to a registry brand (any spelling the registry knows). */
export function isKnownReferrerBrand(referrer: string | null | undefined): boolean {
  return typeof referrer === 'string' && resolveReferrer(referrer) !== null
}

export function getReferrerIcon(referrerName: string): ReactNode {
  if (!referrerName) return <Globe className="w-5 h-5 text-neutral-400" />
  const entry = resolveReferrer(referrerName)
  if (entry) return entry.icon()
  return <Globe className="w-5 h-5 text-neutral-400" />
}

function capitalizeLabel(label: string): string {
  if (!label) return label
  return label.charAt(0).toUpperCase() + label.slice(1).toLowerCase()
}

export function getReferrerDisplayName(referrer: string): string {
  if (!referrer || typeof referrer !== 'string') return referrer || ''
  const trimmed = referrer.trim()
  if (trimmed === '') return ''
  const entry = resolveReferrer(trimmed)
  if (entry) return entry.display
  // Unknown referrer — derive display name from hostname
  const hostname = getReferrerHostname(trimmed)
  if (!hostname) return trimmed
  return capitalizeLabel(getReferrerLabel(hostname))
}

// A value is a host when it is dot-separated labels of [a-z0-9_-], with an
// optional :port, or a single label WITH a port (localhost:3000, a LAN machine
// on :8000; PUL-24): no spaces, no scheme. A single label without a port is
// still a name ("Newsletter"). Deliberately stricter than
// getReferrerHostname above (which URL-parses ANYTHING, so a bare brand
// word like "ChatGPT" comes back as a one-label "hostname"): referrer-domain
// mode (PULSE-171) must tell "this raw value IS the address" apart from
// "this is a brand name", and a permissive check would show a fabricated
// address for a host-less row.
const HOST_LIKE = /^(?:[a-z0-9_-]+(?:\.[a-z0-9_-]+)+(?::\d+)?|[a-z0-9_-]+:\d+)$/i

/**
 * The lowercased host, or null when `referrer` doesn't look like one. Never
 * derives or guesses a host — a bare brand word, a value with a scheme, or
 * one with a space all return null rather than a fabricated address (the
 * Engineering Principles rule against sentinel/fabricated values).
 */
export function getReferrerAddress(referrer: string | null | undefined): string | null {
  if (!referrer || typeof referrer !== 'string') return null
  const trimmed = referrer.trim()
  if (!HOST_LIKE.test(trimmed)) return null
  return trimmed.toLowerCase()
}

/**
 * The address a referrer row shows and groups by in referrer-domain mode
 * (PULSE-171): the stored host when the value IS one (getReferrerAddress), else
 * the known platform's own address (a brand-only value such as "Reddit", stored
 * when ingest fell back to utm_source or the in-app user agent, belongs to
 * reddit.com), else null and the row keeps its name (Direct, Shared Link, an
 * unknown name). A curated address for a known platform, never one derived from
 * an arbitrary word.
 */
export function getReferrerCanonicalAddress(referrer: string | null | undefined): string | null {
  const address = getReferrerAddress(referrer)
  if (address) return address
  if (!referrer || typeof referrer !== 'string') return null
  return resolveReferrer(referrer)?.domain ?? null
}

export function getReferrerFavicon(referrer: string): string | null {
  if (!referrer || typeof referrer !== 'string') return null
  const normalized = referrer.trim().toLowerCase()
  if (REFERRER_NO_FAVICON.has(normalized)) return null
  // Known brand → its curated registry icon, so no favicon. A known brand with
  // NO curated artwork (`favicon: true`) draws its own domain's favicon instead,
  // whatever spelling the row carries (PUL-23): "Yahoo" and "yahoo.com" alike.
  const entry = resolveReferrer(referrer)
  if (entry) return entry.favicon && entry.domain ? `${FAVICON_SERVICE_URL}?domain=${entry.domain}&sz=32` : null
  if (!normalized.includes('.') || HAS_WHITESPACE.test(normalized)) return null
  try {
    const url = new URL(referrer.startsWith('http') ? referrer : `https://${referrer}`)
    return `${FAVICON_SERVICE_URL}?domain=${url.hostname.toLowerCase()}&sz=32`
  } catch {
    return null
  }
}

// ─── Filter value icons ───────────────────────────────────────────────────────

/** Country flag for an ISO code; special aggregate codes fall back to a globe. */
export function getCountryFlagIcon(code: string): ReactNode {
  if (!code || code === 'Unknown' || !hasFlag(code)) return <Globe className="text-neutral-400" />
  return <CountryFlag code={code} className="h-4 w-4 rounded-none" />
}

/**
 * Icon for a filter value, drawn as the dashboard's blocks draw the same value (flags as in Locations, brand icons
 * as in Technology, favicons and channel marks as in Sources) so the Filter menu, a filter's pill and the blocks
 * read as one product (16-11-2026, every kind checked against its block):
 *   - a referrer's favicon falls back to the house's artwork or the globe when it fails or is the proxy's 16 px
 *     "no icon" (FaviconOr), never the browser's broken-image mark;
 *   - a city and a region draw their COUNTRY's flag, which only the caller knows (`country`, from the suggestion
 *     read or the page's own lists). Without one (the funnel breakdown's rows carry none) they keep the kind's mark:
 *     the globe means "belongs to no country", which a city never does;
 *   - a language draws its tag's region, else its likely region; a timezone its zone's country; else the globe.
 */
export function getFilterValueIcon(dimension: string, value: string, country?: string): ReactNode {
  switch (dimension) {
    case 'country':
      return getCountryFlagIcon(value)
    case 'browser':
      return getBrowserIcon(value)
    case 'os':
      return getOSIcon(value)
    case 'device':
      return getDeviceIcon(value)
    case 'referrer': {
      const favicon = getReferrerFavicon(value)
      if (favicon) return <FaviconOr key={favicon} url={favicon} fallback={getReferrerIcon(value)} />
      return getReferrerIcon(value)
    }
    case 'channel':
      return getChannelIcon(value)
    case 'page':
      return <FileText className="text-neutral-500" />
    case 'keyword':
      return <MagnifyingGlass className="text-neutral-500" />
    case 'region':
      return country ? getCountryFlagIcon(country) : <MapPin className="text-neutral-500" />
    case 'city':
      return country ? getCountryFlagIcon(country) : <Buildings className="text-neutral-500" />
    case 'language':
      return getCountryFlagIcon(languageFlagCode(value))
    case 'timezone':
      return getCountryFlagIcon(getTimezoneCountry(value))
    case 'screen_resolution':
      return <FrameCorners className="text-neutral-500" />
    case 'event_name':
    case EVENT_KIND:
      return <CursorClick className="text-neutral-500" />
    case 'utm_source':
    case 'utm_medium':
    case 'utm_campaign':
    case 'utm_term':
    case 'utm_content':
      return <Tag className="text-neutral-500" />
    default: {
      // The event filter's property kinds (R45): a link draws its destination's favicon, as the Outbound tab's rows
      // and the Events block's link values do; any other value, the event's mark.
      if (dimension === OUTBOUND_KIND || eventPropertyOf(dimension)) {
        const host = outboundHost(value)
        if (!host) return dimension === OUTBOUND_KIND ? <Globe className="text-neutral-500" /> : <CursorClick className="text-neutral-500" />
        // The referrer's own path, on the link's host: the house's artwork for a site it knows, else the favicon.
        const favicon = getReferrerFavicon(host)
        if (favicon) return <FaviconOr key={favicon} url={favicon} fallback={getReferrerIcon(host)} />
        return getReferrerIcon(host)
      }
      return <Globe className="text-neutral-500" />
    }
  }
}

/** An outbound link's host as the Outbound tab reads it (lib/dashboard/outbound.ts), or null for no web address. */
function outboundHost(value: string): string | null {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return url.hostname.replace(/^www\./, '').toLowerCase() || null
  } catch {
    return null
  }
}

/**
 * The group key for one merge bucket. Off (the default) this is exactly
 * getReferrerDisplayName — today's grouping, unchanged.
 *
 * In referrer-domain mode (PULSE-171) domain mode is an exact refinement of
 * name mode: every name-mode group splits only by the distinct real hosts in
 * it. A host-like referrer groups by its lowercased host (reddit.com and
 * old.reddit.com stay separate rows). A value with no host of its own — a
 * brand name ingest stored when it fell back to utm_source or the in-app user
 * agent ("Reddit", "Uneed") — joins the most-visited host row in the SAME list
 * whose name-mode label is its own (so "Uneed" joins uneed.best, as it does in
 * name mode); failing that, a known platform's own address (registry
 * `domain`); failing that, its display name (Direct, Shared Link, a name with
 * no host anywhere).
 */
function referrerGroupKey(referrer: string, showDomains: boolean, hostForName?: Map<string, string>): string {
  if (!showDomains) return getReferrerDisplayName(referrer)
  const address = getReferrerAddress(referrer)
  if (address) return address
  const viaList = hostForName?.get(getReferrerDisplayName(referrer))
  if (viaList) return viaList
  return getReferrerCanonicalAddress(referrer) ?? getReferrerDisplayName(referrer)
}

/**
 * For domain mode: each name-mode label → the host, among this list's
 * host-like rows carrying that label, with the most visitors (ties: the most
 * pageviews, then the host's spelling, so the choice is stable).
 */
function hostByDisplayName(items: Array<{ referrer: string; pageviews: number; visitors?: number }>): Map<string, string> {
  const best = new Map<string, { host: string; visitors: number; pageviews: number }>()
  for (const ref of items) {
    const host = getReferrerAddress(ref.referrer)
    if (!host) continue
    const name = getReferrerDisplayName(ref.referrer)
    const visitors = ref.visitors ?? 0
    const cur = best.get(name)
    if (!cur || visitors > cur.visitors || (visitors === cur.visitors && (ref.pageviews > cur.pageviews || (ref.pageviews === cur.pageviews && host < cur.host)))) {
      best.set(name, { host, visitors, pageviews: ref.pageviews })
    }
  }
  return new Map(Array.from(best, ([name, b]) => [name, b.host]))
}

export function mergeReferrersByDisplayName(
  items: Array<{ referrer: string; pageviews: number; visitors?: number; bounce_rate?: number | null; avg_duration?: number | null }>,
  showDomains: boolean = false
): Array<{ referrer: string; pageviews: number; visitors: number; bounce_rate: number | null; avg_duration: number | null; allReferrers: string[]; address: string | null }> {
  type Acc = {
    referrer: string; pageviews: number; visitors: number; maxSingle: number; allReferrers: Set<string>
    // Merged rates are visitors-weighted means of the non-null components —
    // the union's true rate when sessions don't straddle merged variants
    // (m./www. of one site rarely share a session). A component with no rate
    // contributes no weight rather than dragging the mean toward zero.
    bounceWeighted: number; bounceBase: number; durationWeighted: number; durationBase: number
  }
  const byDisplayName = new Map<string, Acc>()
  const hostForName = showDomains ? hostByDisplayName(items) : undefined
  for (const ref of items) {
    const name = referrerGroupKey(ref.referrer, showDomains, hostForName)
    const visitors = ref.visitors ?? 0
    let acc = byDisplayName.get(name)
    if (!acc) {
      acc = { referrer: ref.referrer, pageviews: 0, visitors: 0, maxSingle: -1, allReferrers: new Set(), bounceWeighted: 0, bounceBase: 0, durationWeighted: 0, durationBase: 0 }
      byDisplayName.set(name, acc)
    }
    acc.pageviews += ref.pageviews
    acc.visitors += visitors
    acc.allReferrers.add(ref.referrer)
    if (ref.pageviews > acc.maxSingle) {
      acc.maxSingle = ref.pageviews
      acc.referrer = ref.referrer
    }
    if (ref.bounce_rate != null && visitors > 0) {
      acc.bounceWeighted += ref.bounce_rate * visitors
      acc.bounceBase += visitors
    }
    if (ref.avg_duration != null && visitors > 0) {
      acc.durationWeighted += ref.avg_duration * visitors
      acc.durationBase += visitors
    }
  }
  return Array.from(byDisplayName.entries())
    .map(([key, a]) => ({
      referrer: a.referrer,
      pageviews: a.pageviews,
      visitors: a.visitors,
      bounce_rate: a.bounceBase > 0 ? a.bounceWeighted / a.bounceBase : null,
      avg_duration: a.durationBase > 0 ? a.durationWeighted / a.durationBase : null,
      allReferrers: Array.from(a.allReferrers),
      // The address this row groups by in domain mode — what its label must
      // show, whichever member had the most pageviews. Null in name mode and
      // for rows grouped by a name (Direct, Shared Link, an unknown name).
      address: showDomains && HOST_LIKE.test(key) ? key : null,
    }))
    .sort((a, b) => b.visitors - a.visitors || b.pageviews - a.pageviews)
}
