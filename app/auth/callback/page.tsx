'use client'

import { useEffect, useState, Suspense, useRef, useCallback } from 'react'
import { reportClientEvent } from '@/lib/utils/clientEvents'
import { useSearchParams } from 'next/navigation'
import { useAuth } from '@/lib/auth/context'
import apiRequest from '@/lib/api/client'
import { exchangeAuthCode, getSessionAction } from '@/app/actions/auth'
import { setAccessToken, APP_URL } from '@/lib/api/client'
import { AuthErrorState, LoadingOverlay, type AuthErrorType } from '@ciphera-net/facet'
import { safeRedirectUrl } from '@/lib/utils/safe-redirect'
import { claimPendingAuth, forgetAllPendingAuth } from '@/lib/api/oauth-store'
import { initiateOAuthFlow } from '@/lib/api/oauth'
import { cdnUrl } from '@/lib/cdn'
import { ensureDefaultOrganization, shouldProvisionWorkspace } from '@/lib/api/organization'
import { activateTeam } from '@/lib/auth/switchOrganization'
import { getMe, teamRole } from '@/lib/api/me'
import { resolveLandingTarget } from '@/lib/auth/landing-target'
import { logger } from '@/lib/utils/logger'
import { claimReturnTarget, peekReturnTarget } from '@/lib/auth/return-target'
import { isInviteCode } from '@ciphera-net/pulse-oauth'
import { collectVaultKeyFromBridge } from '@/lib/auth/vault-bridge'
import { trackSignedUp } from '@/lib/welcomeAnalytics'
import {
  SETUP_INSTALL_PATH,
  SETUP_SITE_PATH,
  addChosenSite,
  chosenSiteFrom,
  rememberSiteHandoff,
} from '@/lib/setup/chosen-site'

/**
 * The invitation a sign-up came from: the sign-up page sends it back as `invite=<code>`. Anybody can put text
 * there, so only a real code counts (the package's rule), and what it makes is a path on this origin.
 * A stored return target is claimed before this is read, so an explicit one still wins.
 */
function invitePath(value: string | null): string | null {
  return isInviteCode(value) ? `/join/${value}` : null
}

function AuthCallbackContent() {
  const searchParams = useSearchParams()
  const { login } = useAuth()
  // * A typed error, not a message string. The surface picks its copy and its
  // * controls from the type; nothing downstream inspects message text.
  const [error, setError] = useState<AuthErrorType | null>(null)
  const [restarting, setRestarting] = useState(false)
  const processedRef = useRef(false)
  // * The verifier claimed for this callback. Held so a retry can re-run the
  // * exchange without re-claiming an entry that has already been consumed.
  const verifierRef = useRef<string | null>(null)
  // * The redirect_uri this attempt actually sent at authorize. Held for the same
  // * reason, and never recomputed — see runCodeExchange.
  const redirectUriRef = useRef<string | null>(null)
  // * The team this callback provisioned or found, for the one follow-up that
  // * needs its id after the landing has been resolved (the chosen site, below).
  const provisionedOrgRef = useRef<string | null>(null)

  // * Where a completed sign-in lands. Extracted so the rescue path below cannot
  // * drift from the success path — both honour a stored return, then ?returnTo.
  // *
  // * 🔴 `fallback` IS THE DESTINATION THIS PAGE RESOLVED, not a default it hopes
  // * is right. Until 08-09-2026 there was none: a fresh signup fell through to
  // * `'/'`, the edge redirected that to `/sites`, and the empty-fleet
  // * placeholder RENDERED before the onboarding wall — a client effect, one
  // * render later — pushed the person into the wizard. They were shown "you
  // * have no sites" by a page already on its way somewhere else.
  // *
  // * A stored return still wins, and still wins over the resolved target: it is
  // * an explicit request (an invite, a deep link) and this page does not know
  // * better. The resolved value only replaces the guess.
  const landInApp = useCallback((fallback?: string | null) => {
    const target = fallback || '/'
    // 🔴 A STORED TARGET EXPIRES (audit §4n). It still outranks the resolved
    // destination — an invite or a deep link is an explicit request — but the
    // slot used to have no lifetime, so a target written days ago by an
    // unrelated visit hijacked the next sign-in, once, and then vanished on
    // read. claimReturnTarget() drops anything older than ten minutes.
    const storedReturn = claimReturnTarget()
    if (storedReturn) {
      window.location.assign(safeRedirectUrl(storedReturn, target))
      return
    }
    const invited = invitePath(searchParams.get('invite'))
    if (invited) {
      window.location.assign(safeRedirectUrl(invited, target))
      return
    }
    window.location.assign(safeRedirectUrl(searchParams.get('returnTo'), target))
  }, [searchParams])

  // * Provision the default workspace, unless this sign-in is on its way to an
  // * invite. Reads the same stored return target landInApp() will consume, and
  // * deliberately does not consume it.
  // *
  // * Answers with the destination the caller should land on, or null when there
  // * is nothing better to say than the old default — a /join arrival, or a
  // * failure the org wall will pick up on the next route.
  const provisionWorkspaceUnlessJoining = useCallback(async (): Promise<string | null> => {
    // * PEEK, never claim: landInApp() still needs this value, and a read that
    // * spent it here would send every invited person to the default landing
    // * instead of their invite. Storage unreadable is treated as "no invite
    // * pending" rather than skipping provisioning for everybody whose browser
    // * blocks storage — peekReturnTarget() answers null for both.
    const storedReturn = peekReturnTarget()
    const target = storedReturn ?? invitePath(searchParams.get('invite')) ?? searchParams.get('returnTo')
    if (!shouldProvisionWorkspace(target)) return null
    try {
      const ensured = await ensureDefaultOrganization()
      // * A sign-up, counted the moment the workspace exists and before the
      // * site is added below (lib/welcomeAnalytics.ts has the rules). Only
      // * the call that made this account's first workspace answers created.
      if (ensured.created) trackSignedUp()
      provisionedOrgRef.current = ensured.organization.id
      // 🔴 AND SWITCH INTO IT BEFORE LANDING. Landing without this makes the
      // destination page discover the new team late and repair it itself — a
      // new fetch, router.refresh() — which is a second render the person
      // sees as a flicker on their very first screen (reported by the owner,
      // 08-09-2026: "it flicker a lot"). Setting it here happens behind the
      // redirect that is already running.
      await activateTeam(ensured.organization.id)
      // * 🔑 THE ROLE COMES FROM PULSE'S OWN /me NOW (Phase 2, PULSE-89) —
      // * activateTeam's bridge carries no role any more, and the token's
      // * claim is not read here either. A brand-new workspace never needs
      // * asking: `createdWorkspace` short-circuits below and its creator is
      // * certainly its owner. An EXISTING workspace does — resolved here
      // * rather than left to the destination route, or the person would see
      // * this page's own flicker-avoidance defeated by a second guess.
      let role: string | undefined
      if (!ensured.created) {
        try {
          const me = await getMe()
          role = teamRole(me, ensured.organization.id) ?? undefined
        } catch (e) {
          logger.error("Could not resolve this workspace's role from /me", e)
        }
      }
      return await resolveLandingTarget({
        orgId: ensured.organization.id,
        role,
        createdWorkspace: ensured.created,
      })
    } catch (e) {
      // * Not fatal, and not silent. The org wall calls this again on the
      // * destination route, and the manual form is still the last resort.
      logger.error('Could not provision a default workspace', e)
      return null
    }
  }, [searchParams])

  // * The site the person named on the sign-up page, before they had an account.
  // * It comes back on this URL as `site=<host>` (lib/setup/chosen-site.ts has
  // * the rules). A team on its way to "add your first site" gets it added here,
  // * so the first screen is the install step and nobody is asked for an address
  // * they typed two minutes ago.
  // *
  // * 🔴 ONLY FOR A LANDING THIS PAGE RESOLVED AS THE ADD-A-SITE STEP. That one
  // * condition is what keeps the parameter harmless everywhere else: a team that
  // * has sites, a member, a /join arrival and an unresolved landing all pass
  // * through untouched, whatever the URL says.
  // *
  // * 🔴 ONLY AFTER A COMPLETED EXCHANGE (the one caller is runCodeExchange's
  // * success branch). The rescue path for an already-signed-in visitor never
  // * adds a site: nothing has proved that this visit started in this browser.
  // *
  // * A sign-in must never fail because this did. Not added: the setup step
  // * opens with the address filled in and the reason under it.
  const landingWithChosenSite = useCallback(async (landing: string | null): Promise<string | null> => {
    if (landing !== SETUP_SITE_PATH) return landing
    const domain = chosenSiteFrom(searchParams.get('site'))
    if (!domain) return landing
    try {
      const outcome = await addChosenSite(domain, provisionedOrgRef.current)
      if (outcome.added) return SETUP_INSTALL_PATH
      rememberSiteHandoff(domain, outcome.message)
    } catch (e) {
      logger.error('Could not add the site chosen at sign-up', e)
    }
    return landing
  }, [searchParams])

  // * A callback that cannot complete its own handshake is NOT automatically a
  // * failed sign-in. ID sets its cookies on .ciphera.net before redirecting
  // * here, so the person can already be authenticated while this page has
  // * nothing to exchange — measured 04-09-2026, when a Safari profile lost the
  // * pending attempt from localStorage and a genuinely signed-in new user was
  // * shown "This sign-in link has expired" with no working way forward.
  // *
  // * 🔴 This asks the SERVER whether a session exists; it never infers one, and
  // * it never exchanges an unvalidated code. State validation is untouched: a
  // * missing pending attempt still refuses the exchange. The only thing that
  // * changes is what an ALREADY-authenticated person is shown afterwards.
  const continueIfAlreadySignedIn = useCallback(async (): Promise<boolean> => {
    let session: Awaited<ReturnType<typeof getSessionAction>> = null
    try {
      session = await getSessionAction()
    } catch {
      // * Stale build or unreachable action — no session proven, fall through
      // * to the error surface rather than guessing.
      return false
    }
    if (!session) return false
    forgetAllPendingAuth()
    // * The rescue path lands somebody who is ALREADY signed in, so it resolves
    // * from the session it just proved rather than provisioning anything. It
    // * gets the same destination for the same reason: the flash it would
    // * otherwise cause is identical, and a rescued fresh signup is exactly the
    // * case this path exists for.
    // *
    // * 🔑 Role comes from Pulse's /me (Phase 2, PULSE-89) — session carries
    // * only the org_id preference now, never a role claim.
    let role: string | undefined
    if (session.org_id) {
      try {
        const me = await getMe()
        role = teamRole(me, session.org_id) ?? undefined
      } catch (e) {
        logger.error("Could not resolve this session's role from /me", e)
      }
    }
    const target = await resolveLandingTarget({ orgId: session.org_id, role })
    landInApp(target)
    return true
  }, [landInApp])

  const runCodeExchange = useCallback(
    async (codeVerifier: string | null, redirectUri: string) => {
      const code = searchParams.get('code')
      if (!code) return
      let result: Awaited<ReturnType<typeof exchangeAuthCode>>
      try {
        result = await exchangeAuthCode(code, codeVerifier, redirectUri)
      } catch {
        // * Stale build or network error — retryable via a full navigation.
        setError('network')
        return
      }
      if (result.success && result.user) {
        // * The Bearer for everything that follows, /auth/user/me included (S3).
        setAccessToken(result.access_token)
        try {
          const fullProfile = await apiRequest<{ id: string; email: string; display_name?: string; totp_enabled: boolean; org_id?: string; role?: string }>('/auth/user/me')
          // * role is deliberately absent here (Phase 2, PULSE-89): neither
          // * the exchange nor id-backend's /auth/user/me decides it any
          // * more, and this state is about to be thrown away anyway —
          // * landInApp() below is a FULL navigation, so the destination
          // * route's own AuthProvider resolves org_id/role fresh from
          // * Pulse's /me rather than inheriting a guess from here.
          login({
            ...fullProfile,
            org_id: result.user.org_id ?? fullProfile.org_id,
          })
        } catch {
          login(result.user)
        }
        // * Signed in — every other attempt still on this device is abandoned.
        forgetAllPendingAuth()

        // 🔑 COLLECT THE VAULT KEY WHILE THE HAND-OFF IS STILL GOOD.
        //
        // The nonce the exchange returned is single-use and lives for seconds,
        // so this is the only moment it can be spent. Doing it here — rather
        // than lazily, the first time Settings wants a name — is the whole
        // point: the person should never meet a password prompt on a browser
        // where they have just signed in.
        //
        // ⚠️ AWAITED, WITH A SHORT BUDGET, AND FAILURE IS NOT AN ERROR. Not
        // awaiting would start an iframe round trip and then navigate away
        // mid-flight, which is the reliable way to make this never work. The
        // budget (3s, inside lib/auth/vault-bridge.ts) is what keeps a bridge
        // that will never answer from turning a login into a spinner — and
        // every failure lands on the password prompt this replaced, which is
        // exactly today's behaviour.
        //
        // 🔴 ABSENT IS THE NORMAL CASE until an origin is allowlisted on
        // id-backend. No nonce, no frame, no delay.
        if (result.vault_handoff) {
          const userId = result.user.id
          try {
            await collectVaultKeyFromBridge(result.vault_handoff, userId)
          } catch (e) {
            // Belt and braces: the binding already swallows its own failures.
            // A sign-in must never fail because a convenience did.
            logger.warn('Could not collect the vault key at sign-in', e)
          }
        }
        // * Give a brand-new account its workspace before it lands, so nobody
        // * meets a "name your organisation" form before seeing the product.
        // * Awaited on purpose: the org wall runs on the destination route and
        // * would bounce an org-less arrival into the wizard in the meantime.
        // *
        // * 🔴 NOT on the /join path. Someone accepting an invite is about to
        // * belong to somebody else's workspace and must not be handed a stray
        // * one of their own; the server cannot know an invite is pending.
        // * Failure is not fatal — the org wall retries on the next route, and
        // * the manual form is still there behind it.
        const provisioned = await provisionWorkspaceUnlessJoining()
        const landing = await landingWithChosenSite(provisioned)
        // * Use full-page navigation (not router.push) so the access_token cookie set
        // * by exchangeAuthCode is guaranteed committed before AuthProvider re-initializes
        // * on the destination route. Eliminates the post-login SWR race where useSites()
        // * fires before cookies are observable and caches an empty/401 result for 30s.
        landInApp(landing)
      } else {
        // * Every failed exchange gets a screen and a trace. Until 05-09-2026 the
        // * 'server' branch instead sent the browser to `/` — the marketing homepage —
        // * on the theory that the exchange had succeeded and only the response was
        // * lost, so the dashboard would work anyway. That was true before S3, when
        // * the apex cookies carried the session regardless. Since S3 the exchange
        // * response IS the session: nothing was written, `/` is public, and the
        // * person saw a homepage, apparently signed out, with no word and no log.
        // *
        // * It was also the DEFAULT outcome, not an edge case: id-backend answers
        // * 400 for every OAuth-protocol failure and the action mapped everything
        // * but 401/403 to 'server'. The modal case — a spent code — now reads as
        // * `stale_attempt`, which is what it is (app/actions/auth.ts).
        // *
        // * 🔴 The raw upstream code goes to telemetry, not the mapped type: a
        // * misconfigured redirect_uri and a spent code render identically, and this
        // * detail is the only thing that tells them apart afterwards.
        reportClientEvent('oauth_exchange_failed', result.upstream ?? result.error)
        setError(result.error as AuthErrorType)
      }
    },
    [searchParams, login, landInApp, provisionWorkspaceUnlessJoining, landingWithChosenSite]
  )

  useEffect(() => {
    if (processedRef.current) return

    const code = searchParams.get('code')
    if (!code) {
      // * No code param (stale link, prefetch, or a direct visit) — without an
      // * error the loading overlay would spin forever.
      // * 🔑 Logged distinctly from the missing-attempt case below. Both used to
      // * render the same `stale_attempt` copy with nothing to tell them apart,
      // * which cost a whole investigation on 04-09-2026: "ID never sent a code"
      // * and "this device lost its pending attempt" have different causes, live
      // * in different codebases, and looked identical from the outside.
      // * reportClientEvent, not logger: the browser logger is silenced in production.
      reportClientEvent('oauth_callback_no_code')
      processedRef.current = true
      void continueIfAlreadySignedIn().then((rescued) => {
        if (!rescued) setError('stale_attempt')
      })
      return
    }

    const state = searchParams.get('state')
    let codeVerifier: string | null = null
    // * 🔴 THE redirect_uri IS RESOLVED, NOT RECOMPUTED. id-backend compares the
    // * exchange's value against the one recorded at authorize with Go's `!=` —
    // * no normalisation of any kind — and answers 400 `invalid_grant` on any
    // * difference, which renders here as "This sign-in link has expired". Until
    // * 05-09-2026 this page derived its own value from window.location.origin
    // * while lib/api/oauth.ts had sent a build-time APP_URL, so the two agreed
    // * only by coincidence of the two constants matching. Each branch below
    // * names where its value comes from; none of them guesses.
    let redirectUri: string

    if (state) {
      // * Full OAuth flow (app-initiated). The entry is looked up by the state the
      // * authorization server echoed back, so a concurrent attempt started in
      // * another tab resolves against its own entry instead of clobbering this one.
      const pending = claimPendingAuth(state)
      if (!pending) {
        // * Unknown, forged, expired or already-claimed state. The exchange is
        // * refused here and always — an unvalidated code is never exchanged.
        reportClientEvent('oauth_callback_no_pending_attempt')
        processedRef.current = true
        // * But refusing the exchange is not the same as telling somebody their
        // * sign-in failed. If ID already authenticated them (its cookies are on
        // * .ciphera.net and arrive before this page runs), send them into the
        // * app instead of to a dead end whose only working escape is a link
        // * labelled "Back to the homepage".
        void continueIfAlreadySignedIn().then((rescued) => {
          if (!rescued) setError('stale_attempt')
        })
        return
      }
      codeVerifier = pending.verifier
      // * Case 1 — this attempt stored what it sent. The single source.
      // * Case 2 — an attempt started before this shipped has no stored value.
      // * The code that created it sent APP_URL, so APP_URL is what id-backend
      // * recorded; this is the recovered original, not a guess. The window is
      // * bounded by PENDING_MAX_AGE_MS, so it stops mattering ten minutes
      // * after deploy and this branch can go with the next cleanup.
      redirectUri = pending.redirectUri ?? `${APP_URL.replace(/\/$/, '')}/auth/callback`
    } else {
      // * Case 3 — session flow (from the ID auth hub): the redirect carries a
      // * code but no state, no PKCE verifier, and there is no pending entry to
      // * read, because this app never started the attempt. id-backend recorded
      // * the redirect_uri the hub sent, which is this origin's callback — the
      // * value this page has always sent on this path, and the reason the path
      // * works today. Pending attempts are left alone: another tab may still be
      // * mid-flow and owns its own entry.
      redirectUri = `${window.location.origin}/auth/callback`
    }

    verifierRef.current = codeVerifier
    redirectUriRef.current = redirectUri
    processedRef.current = true
    runCodeExchange(codeVerifier, redirectUri)
  }, [searchParams, runCodeExchange, continueIfAlreadySignedIn])

  const handleRetry = useCallback(() => {
    setError(null)
    // * Re-run the exchange with the verifier AND the redirect_uri already
    // * resolved for this callback. Recomputing either here would reintroduce
    // * exactly the divergence this change removes.
    runCodeExchange(verifierRef.current, redirectUriRef.current ?? '')
  }, [runCodeExchange])

  // * The recovery action that actually repairs a broken sign-in: drop the
  // * abandoned attempts and start a fresh, fully-formed authorization request.
  // * Linking at a bare ID login URL would omit client_id, redirect_uri, state
  // * and the PKCE challenge, landing the person somewhere that cannot sign in.
  const handleRestart = useCallback(() => {
    setRestarting(true)
    forgetAllPendingAuth()
    initiateOAuthFlow()
  }, [])

  if (error) {
    return (
      <AuthErrorState
        type={error}
        primaryAction={{ label: 'Start sign-in again', onClick: handleRestart }}
        secondaryAction={{ label: 'Back to the homepage', onClick: () => window.location.assign('/') }}
        // * Retry re-sends the SAME code. That can only succeed when the request
        // * never reached id-backend — `network`. For everything else the code is
        // * spent or the app is misconfigured, and the honest control is the
        // * primary one: start again, which mints a fresh code through the
        // * pass-through in about a second.
        onRetry={error === 'network' ? handleRetry : undefined}
        busy={restarting}
      />
    )
  }

  // * Use standard Pulse loading screen to make transition to Home seamless
  return <LoadingOverlay logoSrc={cdnUrl('/pulse_icon_no_margins.png')} title="Pulse" portal={false} />
}

export default function AuthCallback() {
  return (
    <Suspense fallback={<LoadingOverlay logoSrc={cdnUrl('/pulse_icon_no_margins.png')} title="Pulse" portal={false} />}>
      <AuthCallbackContent />
    </Suspense>
  )
}
