import { DEFAULT_GEO_DATA_LEVEL, type Site } from '@/lib/api/sites'
import { formatRetentionMonths } from '@/lib/plans'
import { IDENTITY_COPY } from '@/lib/visitors/identityWindow'
import { env } from '@/lib/env'

// Zod-validated URL, guaranteed to be a `string`. The schema for
// NEXT_PUBLIC_APP_URL is `z.string().url()` — if the var is missing
// or malformed, the app fails to boot, which is what we want (a
// broken privacy-snippet helper would be a worse failure mode).
const DOCS_URL = `${env.NEXT_PUBLIC_APP_URL}/faq`

/**
 * Generates a privacy-policy snippet for the site's use of Pulse.
 * The text is derived from the site's data collection and filtering settings
 * and is intended to be copied into the site owner's Privacy Policy page.
 * This is for transparency (GDPR Art. 13/14); it is not a cookie banner.
 *
 * @param site - The site with current saved settings
 * @returns Plain-text snippet, two paragraphs
 */
export function generatePrivacySnippet(site: Site): string {
  const paths = site.collect_page_paths ?? true
  const referrers = site.collect_referrers ?? true
  const device = site.collect_device_info ?? true
  const geo = site.collect_geo_data || DEFAULT_GEO_DATA_LEVEL
  const screen = site.collect_screen_resolution ?? true
  const audience = site.collect_audience_data ?? true
  const filterBots = site.filter_bots ?? true
  const retentionMonths = site.data_retention_months ?? 6

  const parts: string[] = []
  if (paths) parts.push('which pages are viewed')
  if (referrers) parts.push('where visitors come from (referrer)')
  if (device) parts.push('device type, browser, and operating system')
  if (geo === 'full') parts.push('country, region, and city')
  else if (geo === 'country') parts.push('country')
  if (screen) parts.push('screen resolution')
  if (audience) parts.push('browser language and timezone')

  // Customers paste this into their own privacy policy, so it states only what holds for every site: no claim of
  // anonymity, of no consent being needed, or of nothing being stored in the browser.
  // Every site leaves out browsers that send Do Not Track since 05-12-2026, with no switch, so the DNT sentence holds
  // for every site (until then it followed the site's respect_dnt, PULSE-164). Global Privacy Control has no sentence:
  // Pulse counts those browsers, and the signal opts out of selling or sharing data, which Pulse does not do.
  const p1 =
    'We use Pulse to understand how visitors use our site. Pulse does not use cookies. We respect Do Not Track (DNT) browser settings.'

  let p2 = parts.length > 0 ? `We collect: ${parts.join(', ')}. ` : 'We collect only that a page was viewed. '
  if (filterBots) {
    p2 += 'Known bots and referrer spam are excluded from our analytics. '
  }
  if (retentionMonths > 0) {
    p2 += `Raw event data is automatically deleted after ${formatRetentionMonths(retentionMonths)}. `
  }
  // How a visitor is counted. One fixed sentence for every site: the identifier lasts one day at
  // most and its key is deleted shortly after the day ends. Customers paste this into their own
  // policy, so it names the inputs (IP address, user-agent string).
  p2 += `${IDENTITY_COPY.policySentence} `
  p2 += `We do not use this data to identify individuals. For more information, see Pulse's documentation: ${DOCS_URL}`

  return `${p1}\n\n${p2}`
}
