/**
 * A site's bare host, as it travels between this page and Pulse.
 *
 * The page hands the chosen site to Pulse on the way back (`site=<host>` on the callback URL) and takes one from
 * Pulse on the way in (`/signup?…&site=<host>`, the link of the "finish at a computer" mail). Both are text in a URL,
 * which anybody can write, so only a value that is exactly a host is ever used, and a value that is not is dropped,
 * never repaired.
 *
 * 🔴 THE SAME RULE AS `isSiteHost` IN `@ciphera-net/pulse-oauth` (kickoff.ts), which Pulse applies when it reads the
 * parameter. This repo does not install that package, so the rule is written out here; `site-host.test.ts` holds the
 * package's own accept and refuse lists. A change to one side without the other makes the two ends disagree about
 * what a site is: change both.
 *
 * Dot-separated labels of lowercase letters, digits and hyphens, at least two of them, the last one starting with a
 * letter. So `example.com`, `shop.example.co.uk` and `xn--mnchen-3ya.de` are site hosts. A scheme, a port, a path, a
 * user, a space, an upper-case letter, an IP address or a single label (`localhost`) is not.
 */
import { siteFaviconUrl } from '@/lib/utils/favicon'

const SITE_HOST = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/

export function isSiteHost(value: unknown): value is string {
  return typeof value === 'string' && SITE_HOST.test(value)
}

/**
 * Where a site's icon is asked for: this app's own favicon address (lib/utils/favicon.ts), by host. It answers with an
 * image, or with nothing at all for a host it cannot resolve, and the part that draws it falls back to a globe. Null for anything that is not a
 * site host, so no other text is ever put into an image address.
 */
export function siteIconUrl(host: string): string | null {
  return isSiteHost(host) ? siteFaviconUrl(host, 64) : null
}
