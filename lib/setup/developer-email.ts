import { trackingScript } from '@/lib/tracking-script'
import { INTEGRATIONS_URL } from '@/lib/setup/integrations-guide'

/**
 * The message behind the install step's "Email to developer" (options round 29-11-2026, option A). The person's own
 * email app opens with it written and they send it themselves: Pulse sends nothing and never sees the developer's
 * address. That is why this is a mailto link and not a form where Pulse emails an address somebody types, which would
 * let any account make Pulse's mail servers write to anyone (team invites are links you send for the same reason).
 *
 * The universal tag, never the platform's own wiring: a developer knows where a script tag goes, and the guides page
 * covers the platforms that install by plugin. Lines end in CRLF, as RFC 6068 asks of a mailto body.
 */

/** The beta flag (Unleash) that shows the option: on for the Ciphera team and every team with beta features on. */
export const SEND_TO_DEVELOPER_FLAG = 'send-to-developer'

/** Every platform's guide, on Pulse's own site (lib/setup/integrations-guide.ts; none in the Community Edition). */
export { INTEGRATIONS_URL }

export function developerEmail(domain: string, siteKey?: string | null): { subject: string; body: string } {
  // * The same hostname cut as the tag's (lib/tracking-script.ts), so the words and the tag name one site.
  const site = domain.replace(/[^a-zA-Z0-9.-]/g, '')
  return {
    subject: `Please add the Pulse script to ${site}`,
    body: [
      'Hi,',
      '',
      `I've signed up for Pulse Analytics for ${site}. Could you add its script to the head of every page?`,
      '',
      // * With the site's key when the page has it: the developer pastes the same tag the dashboard shows.
      trackingScript(domain, undefined, siteKey),
      '',
      INTEGRATIONS_URL
        ? `There is a guide for each platform at ${INTEGRATIONS_URL}. Once it's in, I'll see the visits in Pulse.`
        : "Once it's in, I'll see the visits in Pulse.",
      '',
      'Thanks',
    ].join('\r\n'),
  }
}

/** The link itself: no recipient, so the person types their developer's address in their own email app. */
export function developerEmailHref(domain: string, siteKey?: string | null): string {
  const { subject, body } = developerEmail(domain, siteKey)
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}
