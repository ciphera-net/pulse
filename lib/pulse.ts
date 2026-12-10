export type SignupFrom = 'start-plan' | 'signup' | 'invite' | 'header' | 'wordpress'

type PulseEventMap = {
  // welcome_workspace_selected was removed with the old welcome wizard's
  // workspace picker — /setup auto-routes past org creation instead, so the
  // moment it described no longer exists.
  welcome_step_view: { step: string; step_name: string }
  welcome_workspace_created: { had_pending_checkout: string }
  welcome_site_added: { added_site: string }
  welcome_site_skipped: Record<string, never>
  welcome_install_skipped: Record<string, never>
  welcome_completed: { added_site: string }
  // A brand-new account got its first workspace (lib/welcomeAnalytics.ts): a
  // sign-up, whichever button led to it.
  signed_up: Record<string, never>
  // Fired at the OAuth-redirect chokepoints (lib/api/oauth.ts) so every
  // marketing CTA is counted once, right before the cross-domain hop to
  // id.ciphera.net. The script sends via sendBeacon/keepalive, so the event
  // survives the navigation.
  // `from` names the page the sign-up started on: a fixed word (SignupFrom), never a URL or a query.
  signup_flow_started: { from?: SignupFrom }
  login_flow_started: Record<string, never>
  site_created_from_dashboard: Record<string, never>
  site_created_script_copied: Record<string, never>
  // A screen saw a new site's first event arrive (lib/welcomeAnalytics.ts).
  site_first_data: Record<string, never>
  // A checkout came back from Mollie and the screen saw the subscription active
  // (lib/welcomeAnalytics.ts): the end of sign-up ('setup') or a plan change
  // from a free or granted plan ('switch').
  plan_purchased: { from: 'setup' | 'switch' }
  // The billing steps around it (lib/welcomeAnalytics.ts): a paid plan picked, the checkout request accepted (an offer's
  // included), an in-place plan change confirmed by the server, a plan cancelled or resumed, a payment method changed.
  // Only these enums travel, never an amount, a plan, an interval or an id.
  plan_picked: { from: 'setup' | 'switch' }
  checkout_started: { from: 'setup' | 'switch' | 'offer' }
  plan_changed: { direction: 'upgrade' | 'downgrade' }
  plan_cancelled: Record<string, never>
  plan_resumed: Record<string, never>
  payment_method_changed: Record<string, never>
  onboarding_chip_opened: { completed_count: string }
  onboarding_item_clicked: { item: string }
  onboarding_dismissed: { completed_count: string }
  outbound_link: { url: string; page_path: string }
  file_download: { url: string; page_path: string }
}

type PulseProps = Record<string, string>

declare global {
  interface Window {
    pulse?: {
      track: (name: string, props?: Record<string, string>, revenue?: number) => void
      cleanPath: () => string
    }
  }
}

export function track<K extends keyof PulseEventMap>(
  event: K,
  ...args: PulseEventMap[K] extends Record<string, never> ? [] : [props: PulseEventMap[K]]
): void
export function track(event: string, props?: PulseProps, revenue?: number): void
export function track(event: string, props?: PulseProps, revenue?: number): void {
  if (typeof window === 'undefined' || !window.pulse) return
  window.pulse.track(event, props, revenue)
}
