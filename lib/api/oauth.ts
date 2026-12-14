import { ID_URL } from './client'
import { track, type SignupFrom } from '@/lib/pulse'
import type { PlanQuery } from '@/lib/auth/plan-destination'
import {
  initiateOAuthFlow as kickoffLogin,
  initiateSignupFlow as kickoffSignup,
} from '@ciphera-net/pulse-oauth'

/**
 * The PKCE sign-in kickoff lives in @ciphera-net/pulse-oauth (PULSE-158, design
 * §13 E3): the marketing app starts sign-ins on this same origin, and the
 * dashboard's /auth/callback reads what either app stored, so the kickoff and the
 * `oauth_pending:<state>` contract have ONE source. The package's golden test
 * pins its URLs and storage writes to this module's former implementation,
 * byte for byte.
 *
 * This module keeps the dashboard's call signatures — `initiateOAuthFlow(redirectPath?)`
 * — and supplies what the package takes as options: the ID origin and Pulse's
 * own analytics event. `redirect_uri` is still computed from
 * `window.location.origin` at the start of each attempt and stored with it; the
 * reasoning (an origin mismatch must fail at authorize, not at the exchange) is in
 * the package's kickoff.ts.
 */
export { generateOAuthParams } from '@ciphera-net/pulse-oauth'
export type { OAuthParams } from '@ciphera-net/pulse-oauth'

export async function initiateOAuthFlow(redirectPath = '/auth/callback') {
  return kickoffLogin({ idUrl: ID_URL, redirectPath, onStart: track })
}

/**
 * `site` is a site the visitor named before signing up (a bare host). The
 * package adds it to the sign-up URL when it is one and leaves it out when it
 * is anything else, so a caller may pass a URL parameter here as it found it.
 * `from` names the page the sign-up started on (a fixed word, see SignupFrom) and goes along with
 * `signup_flow_started`. `invite` is a team invite code: the sign-up page then skips its website question and
 * hands the code back, and the package leaves out anything that is not a code.
 * `plan` is a paid plan chosen on the pricing page, as parsePlanQuery validated it: the
 * sign-up URL then carries `plan`, `interval` and `limit`, so the sign-up page names the
 * plan (the package checks their shape and leaves out all three otherwise).
 */
export async function initiateSignupFlow(
  redirectPath = '/auth/callback',
  options: { site?: string; invite?: string; from?: SignupFrom; plan?: PlanQuery } = {},
) {
  const { from } = options
  return kickoffSignup({
    idUrl: ID_URL,
    redirectPath,
    // Typed here, not only by the package: the Community Edition builds this file against a stand-in whose kickoff
    // takes `unknown`, where an untyped parameter is an implicit any.
    onStart: (event: 'login_flow_started' | 'signup_flow_started') => (from ? track(event, { from }) : track(event)),
    site: options.site,
    invite: options.invite,
    plan: options.plan,
  })
}
