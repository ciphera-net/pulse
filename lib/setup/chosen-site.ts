import { isSiteHost } from '@ciphera-net/pulse-oauth'
import { createSite, detectFramework, type Site } from '@/lib/api/sites'
import { siteCreateError } from '@/lib/api/siteErrors'
import { markOnboardingComplete } from '@/lib/auth/landing-target'
import { trackWelcomeSiteAdded } from '@/lib/welcomeAnalytics'
import { browserTimeZone } from '@/lib/utils/timezones'

/**
 * The site a person named BEFORE they had an account.
 *
 * The Pulse sign-up page asks for the site first and hands it back on the
 * callback URL as `site=<host>`. The callback adds it to the new team, so
 * the first screen of the product is the install step, not a form asking
 * for an address the person has just typed.
 *
 * 🔴 THE PARAMETER IS TEXT ANYBODY CAN WRITE. Three rules follow from that:
 *   - Only a bare host is ever read (`isSiteHost`, the same rule the kickoff
 *     package applies on the way out). Anything else is ignored, never
 *     repaired.
 *   - It is acted on in ONE place: the callback, after a code and a state
 *     that this browser started have been exchanged. No other route adds a
 *     site because a URL said so.
 *   - When adding fails, nothing about the failure travels in a URL. The
 *     reason goes to the setup step through `sessionStorage` (this tab, this
 *     origin), where the person finds their address filled in and can try
 *     again themselves.
 */

/** Where the callback sends a team that has no site yet. */
export const SETUP_SITE_PATH = '/setup/site'
/** Where it sends one whose first site has just been added. */
export const SETUP_INSTALL_PATH = '/setup/install'

/** The `site=` value when it is a site's bare host, else null. */
export function chosenSiteFrom(value: string | null | undefined): string | null {
  return isSiteHost(value) ? value : null
}

/**
 * How long the callback waits for platform detection before it lands.
 *
 * Detection reads the site and stores what it found on the site's row, which
 * is what lets the install step open with the right platform already picked.
 * The callback leaves with a full navigation, so a request still running at
 * that moment is cancelled and its result is lost. Most sites answer well
 * inside this budget; one that does not costs the preselection, as a site
 * that cannot be read does today, and never the sign-in.
 */
export const DETECTION_BUDGET_MS = 2000

function settleWithin(work: Promise<unknown>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms)
    const done = () => {
      clearTimeout(timer)
      resolve()
    }
    work.then(done, done)
  })
}

export type ChosenSiteOutcome =
  | { added: true; site: Site }
  /** `message` is the line the setup step shows: the server's own reason, or a plain "try again". */
  | { added: false; message: string }

/**
 * Add the chosen site to the team in the session, exactly as the setup step
 * does when its form is submitted: the same call with the device's timezone,
 * the funnel event, the onboarding flag, platform detection.
 *
 * Two things differ, both because the caller is about to leave the page for
 * good. The flag write is awaited (the setup step may let it finish behind a
 * client-side route change; here an unfinished request would be cancelled),
 * and detection is given `DETECTION_BUDGET_MS` instead of running on.
 *
 * Never throws: a site that could not be added is an outcome, not an error.
 */
export async function addChosenSite(domain: string, orgId: string | null): Promise<ChosenSiteOutcome> {
  let site: Site
  try {
    // Always send a timezone: the backend's fallback for an omitted field is UTC.
    site = await createSite({ name: domain, domain, timezone: browserTimeZone() })
  } catch (err) {
    return { added: false, message: siteCreateError(err).message }
  }
  trackWelcomeSiteAdded()
  await Promise.all([
    // Swallows its own failures: the wall can also derive completion from the site list.
    orgId ? markOnboardingComplete(orgId) : Promise.resolve(),
    settleWithin(detectFramework(domain), DETECTION_BUDGET_MS),
  ])
  return { added: true, site }
}

// ── What the setup step is told when the callback could not add the site ──────────────────────────

const HANDOFF_KEY = 'pulse_setup_site_handoff'
/** As long as the other things a sign-in leaves behind for its landing page (the return target). */
export const HANDOFF_TTL_MS = 10 * 60 * 1000
/** A reason is one or two sentences. Anything longer is not one of ours. */
const MESSAGE_MAX = 400

export interface SiteHandoff {
  domain: string
  message: string
}

/** Leave the address and the reason for the setup step. Storage that cannot be written costs the prefill only. */
export function rememberSiteHandoff(domain: string, message: string, now: number = Date.now()): void {
  try {
    sessionStorage.setItem(HANDOFF_KEY, JSON.stringify({ domain, message, at: now }))
  } catch {
    // Private mode or a full store: the setup step shows its empty form, as it always has.
  }
}

/**
 * Read it ONCE. The record is removed whether or not it is still good, so a
 * later visit to the setup step never shows a reason from an earlier sign-in.
 */
export function claimSiteHandoff(now: number = Date.now()): SiteHandoff | null {
  let raw: string | null
  try {
    raw = sessionStorage.getItem(HANDOFF_KEY)
    sessionStorage.removeItem(HANDOFF_KEY)
  } catch {
    return null
  }
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as { domain?: unknown; message?: unknown; at?: unknown } | null
    if (!value || !isSiteHost(value.domain)) return null
    if (typeof value.message !== 'string' || !value.message || value.message.length > MESSAGE_MAX) return null
    if (typeof value.at !== 'number') return null
    const age = now - value.at
    if (age < 0 || age > HANDOFF_TTL_MS) return null
    return { domain: value.domain, message: value.message }
  } catch {
    return null
  }
}
