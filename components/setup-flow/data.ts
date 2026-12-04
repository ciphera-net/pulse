// What the setup flow hands a person and their assistant for one site: the script the app writes for the site's
// platform (with the site's own key, R44 and R46), the prompt an AI assistant is opened with (R43), and the assistants
// that take a prompt in their link. The onboarding flow's lab drew these from canned values
// (Pulse/docs/data/02-12-2026-onboarding-flow-lab/lab/data.ts); here they come from the site itself.
import { integrationDocsUrl, type Integration } from '@/lib/integrations'
import { CSP_DIRECTIVES, trackingScript } from '@/lib/tracking-script'

/** The site the flow is about: the parts of it the screens and the prompt name. */
export interface FlowSite {
  id: string
  domain: string
  name: string
  /** The site's key (16 characters of 0-9a-f), or null when this page has not loaded one: the tag then goes without. */
  siteKey: string | null
}

/** The script as the app writes it for a platform: its own wiring where the registry has one, the tag elsewhere. */
export const scriptFor = (site: FlowSite, platform: Integration): string => trackingScript(site.domain, platform, site.siteKey)

/** The universal tag, for every platform without wiring of its own. */
export const tagFor = (site: FlowSite): string => trackingScript(site.domain, undefined, site.siteKey)

/**
 * What an assistant is handed: the site, the file, the lines, and what to report back. Nobody reads it on the page
 * (owner, 03-12-2026: "they don't need to see the whole prompt. just the steps"): it travels in the link that opens
 * the assistant, or on the clipboard. It has to work in a chat window, which cannot touch the project, and in a coding
 * assistant, which can, so it says what to do in either case.
 *
 * The script in it is the app's own text for the platform, the site's key included, so a tag an assistant adds is the
 * tag the dashboard shows.
 */
export function assistantPrompt(site: FlowSite, platform: Integration | null): string {
  const snippet = platform?.snippet
  const guide = platform ? integrationDocsUrl(platform) : null
  let how: string[]
  if (platform?.installMethod === 'plugin' && snippet?.cta) {
    how = [`1. ${snippet.note}`, '', snippet.cta.url]
  } else if (platform && snippet?.code) {
    how = [`1. In ${snippet.label}, add the script as this example shows:`, '', scriptFor(site, platform)]
  } else {
    how = [`1. Add this tag inside the <head> of every page${snippet?.label ? ` (${snippet.label})` : ''}:`, '', tagFor(site)]
    if (snippet?.note) how.push('', snippet.note)
  }
  return [
    'Help me add Pulse Analytics to my website.',
    '',
    `Site: ${site.domain}`,
    ...(platform ? [`Built with: ${platform.name}`] : []),
    '',
    'If you can edit my project, make the change and tell me which file you changed. If you cannot, walk me through it one step at a time.',
    '',
    ...how,
    '',
    '2. If the site sends a Content Security Policy, add these two directives to it:',
    '',
    CSP_DIRECTIVES,
    ...(guide ? ['', `The guide is at ${guide}`] : []),
  ].join('\n')
}

/**
 * The assistants a person can open with the prompt already entered (R43: "Claude, ChatGPT, Cursor"). The marks are
 * the app's own copies on Pulse's CDN (the ones Settings, Developers draws), so the page contacts no vendor before the
 * click. Only assistants whose link is known to carry a prompt stand here: Cursor's is in its own documentation
 * (deeplinks) and fills the prompt without running it; Claude's `new?q=` is documented for its desktop app and is the
 * form its web app takes too; ChatGPT's `?q=` is the long-standing form. Every other tool is served by Copy prompt.
 *
 * 🔴 Each link is opened once, signed in, before the screen leaves beta (the flow plan, section 7.1).
 */
const MARKS = 'https://cdn.ciphera.net/pulse/connect'
export interface Assistant {
  id: 'claude' | 'chatgpt' | 'cursor'
  name: string
  mark: string
  open: (prompt: string) => string
}
export const ASSISTANTS: readonly Assistant[] = [
  { id: 'claude', name: 'Claude', mark: `${MARKS}/claude-v1.svg`, open: (p) => `https://claude.ai/new?q=${encodeURIComponent(p)}` },
  { id: 'chatgpt', name: 'ChatGPT', mark: `${MARKS}/chatgpt-v1.png`, open: (p) => `https://chatgpt.com/?q=${encodeURIComponent(p)}` },
  { id: 'cursor', name: 'Cursor', mark: `${MARKS}/cursor-v1.png`, open: (p) => `https://cursor.com/link/prompt?text=${encodeURIComponent(p)}` },
]
