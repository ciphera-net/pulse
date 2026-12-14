/**
 * Onboarding-funnel analytics: the /setup wizard steps, the two site-creation
 * events from the dashboard path, and the Getting Started chip. Each event is
 * emitted three ways: the site's own tracking script
 * when present, a window CustomEvent for listeners, and a capped
 * sessionStorage queue for debugging. All failure-silent — losing an
 * analytics event must never break onboarding.
 *
 * Note: window.pulse.track refuses automated browsers (navigator.webdriver
 * guard in the script), so these events can only be verified server-side or
 * by a human — never from Playwright.
 */

import { track } from '@/lib/pulse'

// Internal-only since 25-08-2026: both types had zero external consumers.
type WelcomeEventName =
  | 'welcome_step_view'
  | 'welcome_workspace_created'
  | 'welcome_site_added'
  | 'welcome_site_skipped'
  | 'welcome_install_skipped'
  | 'welcome_script_copied'
  | 'welcome_platform_picked'
  | 'welcome_install_continued'
  | 'welcome_setup_link_emailed'
  | 'welcome_heard_from_shown'
  | 'welcome_heard_from_answered'
  | 'welcome_heard_from_skipped'
  | 'welcome_completed'
  | 'site_created_from_dashboard'
  | 'site_created_script_copied'
  | 'signed_up'
  | 'site_first_data'
  | 'plan_purchased'
  | 'plan_picked'
  | 'checkout_started'
  | 'plan_changed'
  | 'plan_cancelled'
  | 'plan_resumed'
  | 'payment_method_changed'
  | 'onboarding_chip_opened'
  | 'onboarding_item_clicked'
  | 'onboarding_dismissed'

interface WelcomeEventPayload {
  event: WelcomeEventName
  step?: number
  /** The /setup segment the step number stands for — survives reordering. */
  step_name?: string
  /** For workspace_created: arrived from pricing with a plan pre-selected. */
  had_pending_checkout?: boolean
  /** For site_added / completed: whether user added a site in wizard */
  added_site?: boolean
  /** For onboarding_item_clicked: the checklist item's key. */
  item?: string
  /** For onboarding_dismissed / chip_opened: completed steps at that moment. */
  completed_count?: number
  /** For welcome_platform_picked: the integration's registry id (wordpress, nextjs, …). */
  platform?: string
  /** For welcome_install_continued: whether the install step had seen the site's first event. */
  installed?: boolean
  /** For plan_purchased: the screen that confirmed the payment, the end of sign-up or a plan change. */
  from?: 'setup' | 'switch' | 'offer'
  /** For plan_changed: which way an in-place plan change went. */
  direction?: 'upgrade' | 'downgrade'
}

const STORAGE_KEY = 'pulse_welcome_events'

function emit(event: WelcomeEventName, payload: Omit<WelcomeEventPayload, 'event'> = {}) {
  const full: WelcomeEventPayload = { event, ...payload }
  if (typeof window === 'undefined') return
  try {
    const props: Record<string, string> = {}
    if (payload.step !== undefined) props.step = String(payload.step)
    if (payload.step_name !== undefined) props.step_name = payload.step_name
    if (payload.had_pending_checkout !== undefined) props.had_pending_checkout = String(payload.had_pending_checkout)
    if (payload.added_site !== undefined) props.added_site = String(payload.added_site)
    if (payload.item !== undefined) props.item = payload.item
    if (payload.completed_count !== undefined) props.completed_count = String(payload.completed_count)
    if (payload.platform !== undefined) props.platform = payload.platform
    if (payload.installed !== undefined) props.installed = String(payload.installed)
    if (payload.from !== undefined) props.from = payload.from
    if (payload.direction !== undefined) props.direction = payload.direction
    track(event, Object.keys(props).length > 0 ? props : undefined)

    window.dispatchEvent(
      new CustomEvent('pulse_welcome', { detail: full })
    )
    if (process.env.NODE_ENV === 'development') {
      console.debug('[Pulse Welcome]', full)
    }
    const queue = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '[]')
    queue.push({ ...full, ts: Date.now() })
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(queue.slice(-50)))
  } catch {
    // ignore
  }
}

export function trackWelcomeStepView(step: number, stepName: string) {
  emit('welcome_step_view', { step, step_name: stepName })
}

export function trackWelcomeWorkspaceCreated(hadPendingCheckout: boolean) {
  emit('welcome_workspace_created', { had_pending_checkout: hadPendingCheckout })
}

export function trackWelcomeSiteAdded() {
  emit('welcome_site_added', { added_site: true })
}

export function trackWelcomeSiteSkipped() {
  emit('welcome_site_skipped')
}

// The install step's "Skip for now" used to route through the same
// handleContinue as the Continue button, so "skipped the script install" was
// indistinguishable from "installed and continued" — the exact cohort the
// activation funnel needs to see (a skipped install is the dead-account path).
export function trackWelcomeInstallSkipped() {
  emit('welcome_install_skipped')
}

// What people do on the install step. Until 02-12-2026 nothing on that screen was
// counted, so the funnel showed how many reached it and how many reached "done",
// and nothing in between: whether the script was copied, which platform was
// picked, and whether Continue was pressed with the site reporting or without
// (a third of the sites added in setup never sent a first event). Three events,
// each fired from the setup install page only; /sites/new keeps its own
// site_created_script_copied.
export function trackWelcomeScriptCopied() {
  emit('welcome_script_copied')
}

/** `platform` is the integration's registry id, never free text. */
export function trackWelcomePlatformPicked(platform: string) {
  emit('welcome_platform_picked', { platform })
}

/** `installed` says whether the step had seen the site's first event when Continue was pressed. */
export function trackWelcomeInstallContinued(installed: boolean) {
  emit('welcome_install_continued', { installed })
}

// The setup flow's first screen on a phone offers to email the person a link back to it, to finish on a computer.
// Counted once for every link the server took, the second one included, so the funnel can tell the phones that went
// on elsewhere from the ones that left. Fired from that screen only.
export function trackWelcomeSetupLinkEmailed() {
  emit('welcome_setup_link_emailed')
}

// "How did you hear about Pulse?", the one screen before the setup's first (components/setup-flow/HeardFrom.tsx): how
// many teams' owners saw it, answered it and skipped it. 🔴 THE ANSWER IS NEVER SENT, and neither are the words under
// Other: the answer stays in Pulse's database (R168, "no Dittofeed, Iris or event property"), and the counts are all
// the funnel needs. Fired from that screen only.
export function trackWelcomeHeardFromShown() {
  emit('welcome_heard_from_shown')
}

export function trackWelcomeHeardFromAnswered() {
  emit('welcome_heard_from_answered')
}

export function trackWelcomeHeardFromSkipped() {
  emit('welcome_heard_from_skipped')
}

export function trackWelcomeCompleted(addedSite: boolean) {
  emit('welcome_completed', { added_site: addedSite })
}

export function trackSiteCreatedFromDashboard() {
  emit('site_created_from_dashboard')
}

export function trackSiteCreatedScriptCopied() {
  emit('site_created_script_copied')
}

// A brand-new account got its first workspace: a sign-up, whichever button led
// to it (signup_flow_started, the sign-up button's own event, misses everyone
// who came in through "Log in"). Sent by the three places that provision a
// workspace (the sign-in callback, the org wall's catch-all and /connect), and
// only when the server answered created: ensure-default is idempotent and
// serialised, so one call per account gets that answer, and a returning
// person, an invited one (/join never provisions) and a repeated call are
// never counted. The callback sends it before it adds the site named on the
// sign-up page (welcome_site_added), so the funnels on Pulse's own site can
// show signing up and adding a site as two steps. An account that deleted its
// only workspace and is given a new one counts again, which is rare. Nothing
// is sent with it. Once per page lifetime.
let signedUpSent = false

export function trackSignedUp() {
  if (signedUpSent) return
  signedUpSent = true
  emit('signed_up')
}

// A screen saw a new site's first event arrive. Following the welcome events
// earlier in the same visit, it lets the sign-up funnel on Pulse's own site
// count the sites that start sending data. Two callers: the setup screens'
// install state (InstallStateBlock, when it first shows the site active) and
// noteInstallStatus below, for every other screen. Once per site per page
// lifetime: several screens show the install state, and a client-side move
// from one to another must not count the same site twice. The site id only
// keys that memory; it is never sent.
const firstDataSites = new Set<string>()

export function trackSiteFirstData(siteId: string) {
  if (firstDataSites.has(siteId)) return
  firstDataSites.add(siteId)
  emit('site_first_data')
}

// Sites this page has seen with no event yet. Every answer to a site's install
// status reaches here through useInstallStatus (lib/swr/dashboard.ts), so the
// dashboard's install banner, Settings → General, the script setup block and
// the setup screens all count. A new site's first event often arrives minutes
// after the person has left the setup screens (they go to install the script,
// then come back to the dashboard), and counting on the setup screens alone
// missed most of those (measured 29-11-2026).
//
// Only a change counts: a site seen with no event, then with one. A site that
// already had data when this page first saw it is never counted, because
// nothing arrived while anybody watched. Keyed on first_event_at, the server's
// own record of the first event, not on the status word.
const sitesWaitingForFirstData = new Set<string>()

export function noteInstallStatus(
  siteId: string,
  status: { first_event_at: string | null } | undefined,
) {
  if (!status) return
  if (status.first_event_at === null) {
    sitesWaitingForFirstData.add(siteId)
    return
  }
  if (!sitesWaitingForFirstData.delete(siteId)) return
  trackSiteFirstData(siteId)
}

// A checkout came back from Mollie and the screen saw the subscription active:
// a new paying customer. Sent by the two screens that confirm a Mollie return,
// at the moment their payment state turns 'confirmed', which only an observed
// active subscription earns (ruled B1): app/setup/done at the end of sign-up
// ('setup') and app/switch on a plan change from a free or granted plan
// ('switch'). A plan change charged in place to a mandate on file never comes
// back from Mollie, so it is not counted as a purchase. Sent inside the visit,
// it joins the visit's source (a campaign, a page) as the sign-up events do,
// so Pulse's own site can count paying customers per source. Nothing about the
// payment is sent: no amount, no plan, no id. Once per screen per page
// lifetime: the return URL drops ?from=checkout once confirmed, so a reload
// never confirms again, and this keeps a second render from counting twice.
const planPurchases = new Set<'setup' | 'switch'>()

export function trackPlanPurchased(from: 'setup' | 'switch') {
  if (planPurchases.has(from)) return
  planPurchases.add(from)
  emit('plan_purchased', { from })
}

// The billing steps before and after the payment, counted so a redesign has a "before" number. Each is fired once per
// action by the screen that does it. Only the enums below travel: never an amount, a price, a plan, an interval, a
// tier, an id or anything about a person.

/** A paid plan was picked and the person moved on to the review step. */
export function trackPlanPicked(from: 'setup' | 'switch') {
  emit('plan_picked', { from })
}

/** The checkout request succeeded and the browser is about to leave for the payment page. */
export function trackCheckoutStarted(from: 'setup' | 'switch' | 'offer') {
  emit('checkout_started', { from })
}

/** The server confirmed an in-place plan change (applied or pending). */
export function trackPlanChanged(direction: 'upgrade' | 'downgrade') {
  emit('plan_changed', { direction })
}

export function trackPlanCancelled() {
  emit('plan_cancelled')
}

export function trackPlanResumed() {
  emit('plan_resumed')
}

export function trackPaymentMethodChanged() {
  emit('payment_method_changed')
}

export function trackOnboardingChipOpened(completedCount: number) {
  emit('onboarding_chip_opened', { completed_count: completedCount })
}

export function trackOnboardingItemClicked(item: string) {
  emit('onboarding_item_clicked', { item })
}

export function trackOnboardingDismissed(completedCount: number) {
  emit('onboarding_dismissed', { completed_count: completedCount })
}
