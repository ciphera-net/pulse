// Why a change of a site's address was not made, in one sentence (the verdicts of lib/api/site-address.ts). One set of
// words for both places that change an address: the setup screen's "use that address" panel
// (components/setup-flow/routes.tsx) and the Address row in Settings, General
// (components/settings/pages/general/AddressRow.tsx). Kept apart from both, so Settings reads them without loading the
// setup screens.
import type { SiteAddressAttachment, SiteAddressChange } from '@/lib/api/site-address'

const ATTACHMENT_NAMES: Record<SiteAddressAttachment, string> = {
  search_console: 'Search Console',
  bing: 'Bing Webmaster Tools',
  cdn: 'Bunny CDN',
  import: 'A data import',
}

/** The answer `locked` in one sentence, for a lock the page learned from the server without its date. */
export const LOCKED_LINE = 'The first visit is in, so the address is locked now.'

/**
 * What is connected to the site's address, as one sentence around the word "Integrations" (where it is disconnected):
 * `before` + "Integrations" + `after`. The Settings row draws that word as a link, `refusalLine` as text.
 */
export function attachedLine(attached: readonly SiteAddressAttachment[], domain: string): { before: string; after: string } {
  const names = attached.map((a) => ATTACHMENT_NAMES[a])
  const many = names.length > 1
  const list = many ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]
  return { before: `${list} ${many ? 'are' : 'is'} connected to ${domain}. Disconnect ${many ? 'them' : 'it'} in `, after: ', then change the address.' }
}

/**
 * Why a change of address was not made, in one sentence. The three the Settings row draws (lab/address.tsx: yours,
 * taken, the day's limit, and Search Console for a connection) are its words; the others are mine, for the copy round.
 */
export function refusalLine(answer: Exclude<SiteAddressChange, { change: 'ok' }>, domain: string, typed: string): string {
  switch (answer.change) {
    case 'yours':
      return `${answer.host} is already one of your sites.`
    case 'taken':
      return `${answer.host} is already on Pulse in another team.`
    case 'limited':
      return "This site's address was changed 10 times today. You can change it again tomorrow."
    case 'attached': {
      const { before, after } = attachedLine(answer.attached, domain)
      return `${before}Integrations${after}`
    }
    case 'locked':
      return LOCKED_LINE
    case 'same':
      return `${answer.host} is already this site's address.`
    case 'pending_deletion':
      return `${answer.host} belongs to a deleted site that is still in the bin.`
    case 'invalid':
      return `${typed} can't be a site's address.`
  }
}
