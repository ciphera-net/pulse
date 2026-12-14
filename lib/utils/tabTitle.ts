import { PULSE_TITLE } from '@/components/PulseWordmark'

/**
 * A page's tab title, as the pages that name their site set it once the site has loaded: what the page shows, then the
 * product's name, "Pulse" in Cloud ("Pages · example.com | Pulse") and "Pulse Community Edition" in that edition, the
 * name its root layout's title template ends every other tab with (community/lib/root-metadata.ts). The name is the
 * edition's PULSE_TITLE (components/PulseWordmark.tsx, from lib/edition.ts), so no page asks which edition it is in.
 */
export function tabTitle(page: string): string {
  return `${page} | ${PULSE_TITLE}`
}
