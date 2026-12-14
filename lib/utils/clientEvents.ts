/**
 * Client-side auth/session event reporting.
 *
 * Rides the SAME plumbing as the error boundaries (`/api/client-errors` →
 * `console.warn("[client-error]", …)` in the Next.js server process → pod
 * stdout → Loki via Alloy), so an event is countable with a Loki query like:
 *
 *   {namespace="apps", pod=~"pulse-frontend.*"} |= `session_lost_on_live_tab`
 *
 * These exist because the 25-08 half-state incident could not be measured:
 * no event, metric, or log recorded "the auth context flipped to logged-out on
 * a live tab" or "marketing chrome rendered over an app route" — the incident
 * had to be reconstructed from a customer's screenshot. Never again.
 * Audit: Infra/Auth/docs/audits/25-08-2026-lost-rotation-reuse-revocation-and-half-state-chrome.md §3, §5.5
 *
 * `sendBeacon` first (survives page teardown, never blocks), fetch fallback.
 * Fire-and-forget by design — telemetry must never affect the session it is
 * observing.
 */
export type ClientEventName =
  | 'session_lost_on_live_tab'
  | 'session_recovered_on_live_tab'
  | 'marketing_fallthrough_on_app_route'
  | 'session_takeover_rendered'
  /** A sign-out id-backend did not confirm (S3: Pulse's own revocation). Detail = status or 'unreachable'. */
  | 'logout_unconfirmed'
  /**
   * The authorization-code exchange failed. Detail = id-backend's own `error` code
   * (`invalid_grant`, `invalid_client`, …) or `http_<status>` when the body carried none.
   * 🔴 The raw code, not our mapped type: a misconfigured redirect_uri and a spent code
   * both render as "expired" on screen, and only this detail tells them apart.
   */
  | 'oauth_exchange_failed'
  /** The callback arrived with no `code` parameter — ID never sent one, or a prefetch/direct visit. */
  | 'oauth_callback_no_code'
  /** The callback's `state` matched no pending attempt on this device. */
  | 'oauth_callback_no_pending_attempt'
  /**
   * A credential ceremony offered a ticket and no vault-proof key was registered with it (team names design §17.5).
   * Detail = the step and why: `create:error`, `create:timeout`, `post:<status>` (0: no connection), `post:timeout`,
   * `post:error`. Nothing is shown; the next ceremony tries again.
   */
  | 'vault_proof_register_failed'
  /**
   * The setup's "How did you hear about Pulse?" write was not taken (components/setup-flow/heard-from.ts). Detail = the
   * status (`409`: the team's first answer stands; `0`: no connection) or `error`. Never the answer. The setup goes on
   * either way.
   */
  | 'heard_from_not_saved'
  /**
   * The dashboard's first answers were late, so its waiting face showed the plate (components/dashboard/DashboardConnecting.tsx).
   * Detail = `waiting` (3 s), `stalled` (40 s), or `ended:<seconds>s` when the face went, counted from the page's start.
   */
  | 'dashboard_start_slow'

export function reportClientEvent(name: ClientEventName, detail?: string): void {
  if (typeof window === 'undefined') return
  try {
    const payload = JSON.stringify({
      message: detail ? `${name}:${detail}` : name,
      url: window.location.pathname,
      timestamp: new Date().toISOString(),
    })
    if (navigator.sendBeacon) {
      navigator.sendBeacon('/api/client-errors', new Blob([payload], { type: 'application/json' }))
    } else {
      void fetch('/api/client-errors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => {})
    }
  } catch {
    // * Telemetry must never throw into the auth path it observes.
  }
}
